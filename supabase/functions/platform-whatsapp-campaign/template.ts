export type Template = {name:string,language:string,category:string,status:string,components:any[]}
export type Campaign = {id:string,message_body:string,video_url:string|null,cover_url:string|null,
  target_roles:string[],target_school_id:string|null,status:string}

export const bodyText = (template:Template) => String(template.components.find(c=>c.type==='BODY')?.text ?? '')
const defaultCover = 'https://sistemacarometro.com.br/carometro-icon-512.png'
const defaultDestination = 'https://sistemacarometro.com.br/index.html'
const approvedPrefix = 'https://sistemacarometro.com.br/'
const flexibleBodyTemplates = new Set(['carometro_novidades','carometro_novidades_livres','carometro_comunicados','carometro_lembretes'])
const anyLinkInBodyTemplates = new Set(['carometro_novidades_livres','carometro_comunicados','carometro_lembretes'])

export function messageFor(template:Template,campaign:Campaign) {
  const link=campaign.video_url
  const external = flexibleBodyTemplates.has(template.name) && link &&
    (anyLinkInBodyTemplates.has(template.name) || !link.startsWith(approvedPrefix))
  const message = external && link && !campaign.message_body.includes(link)
    ? `${campaign.message_body}\n\nLink: ${link}` : campaign.message_body
  if (message.length>500) throw new Error('message_too_long_for_whatsapp')
  return message
}

export function supported(template:Template) {
  const body = bodyText(template)
  if (!body.includes('{{1}}') || /\{\{(?!1\}\})\d+\}\}/.test(body)) return false
  const headers = template.components.filter(c=>c.type==='HEADER')
  if (headers.some(c=>c.format!=='IMAGE')) return false
  const buttons = template.components.find(c=>c.type==='BUTTONS')?.buttons ?? []
  if (buttons.some((b:any)=>b.type==='URL' && /\{\{/.test(b.url ?? '') && !/\{\{1\}\}$/.test(b.url ?? ''))) return false
  return true
}

export function componentsFor(template:Template,campaign:Campaign,buttonLinks:Record<string,string>={}) {
  if (!supported(template)) throw new Error('template_not_compatible')
  const message=messageFor(template,campaign)
  const components:any[] = []
  const header = template.components.find(c=>c.type==='HEADER')
  if (!header && campaign.cover_url) throw new Error('template_has_no_image_header')
  if (header) {
    const cover = campaign.cover_url || (flexibleBodyTemplates.has(template.name) ? defaultCover : '')
    if (!/^https:\/\//.test(cover)) throw new Error('image_required')
    components.push({type:'header',parameters:[{type:'image',image:{link:cover}}]})
  }
  components.push({type:'body',parameters:[{type:'text',text:message}]})
  const buttons = template.components.find(c=>c.type==='BUTTONS')?.buttons ?? []
  const dynamicIndexes=buttons.map((b:any,index:number)=>b.type==='URL' && /\{\{1\}\}$/.test(b.url ?? '')?index:-1).filter((index:number)=>index>=0)
  for (const index of dynamicIndexes) {
    const prefix = String(buttons[index].url).slice(0,-5)
    const campaignLink=index===dynamicIndexes[0] && campaign.video_url?.startsWith(prefix)
      ? campaign.video_url : null
    const destination = buttonLinks[String(index)] || campaignLink ||
      (template.name==='carometro_novidades' && prefix==='https://sistemacarometro.com.br/'
        ? defaultDestination : null)
    if (!destination?.startsWith(prefix) || destination.length <= prefix.length || !prefix.startsWith('https://'))
      throw new Error('link_does_not_match_template')
    components.push({type:'button',sub_type:'url',index:String(index),parameters:[
      {type:'text',text:destination.slice(prefix.length)}
    ]})
  }
  for (const [index,button] of buttons.entries()) if (button.type==='QUICK_REPLY') {
    components.push({type:'button',sub_type:'quick_reply',index:String(index),parameters:[{
      type:'payload',payload:/atend|equipe|suporte/i.test(String(button.text||''))?'carometro_attendant':'carometro_menu'
    }]})
  }
  if (!dynamicIndexes.length && campaign.video_url && !flexibleBodyTemplates.has(template.name) &&
    !buttons.some((b:any)=>b.type==='URL' && b.url===campaign.video_url)) {
    throw new Error('template_has_no_matching_link')
  }
  return components
}
