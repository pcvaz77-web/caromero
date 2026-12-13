import type {Campaign} from './template.ts'

export const sessionWindowMs = 23 * 60 * 60 * 1000

export function recentSessionRecipients<T extends {phone:string}>(recipients:T[],
  events:{sender_e164:string,created_at:string}[],now:number) {
  const recent=new Set(events.filter(event=>{
    const when=Date.parse(event.created_at)
    return Number.isFinite(when) && when<=now && when>now-sessionWindowMs
  }).map(event=>event.sender_e164))
  return recipients.filter(recipient=>recent.has(recipient.phone))
}

export function sessionContent(campaign:Campaign) {
  const link=campaign.video_url?.trim() || ''
  if (link && !/^https:\/\/\S+$/.test(link)) throw new Error('invalid_link')
  const body=campaign.message_body.trim()
  const text=link && !body.includes(link) ? `${body}\n\nLink: ${link}` : body
  if (text.length<10 || text.length>(campaign.cover_url?1000:3000))
    throw new Error('session_message_length')
  if (campaign.cover_url && !/^https:\/\//.test(campaign.cover_url))
    throw new Error('image_required')
  return {text,cover:campaign.cover_url || null}
}

export function sessionMessage(campaign:Campaign,to:string) {
  const {text,cover}=sessionContent(campaign)
  return cover
    ? {messaging_product:'whatsapp',to,type:'image',image:{link:cover,caption:text}}
    : {messaging_product:'whatsapp',to,type:'text',text:{body:text}}
}

export function gupshupSessionMessage(campaign:Campaign,destination:string,source:string,appName:string) {
  const {text,cover}=sessionContent(campaign)
  const message=cover
    ? {type:'image',originalUrl:cover,previewUrl:cover,caption:text}
    : {type:'text',text}
  return new URLSearchParams({channel:'whatsapp',source,
    destination:destination.replace('+',''),'src.name':appName,message:JSON.stringify(message)})
}
