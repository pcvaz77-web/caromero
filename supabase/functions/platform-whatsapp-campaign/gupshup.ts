import type {Campaign,Template} from './template.ts'
import {componentsFor,supported} from './template.ts'

export type GupshupTemplate = Template & {id:string}

const object = (value:any) => {
  if (value && typeof value==='object') return value
  if (typeof value!=='string') return {}
  try { return JSON.parse(value) } catch { return {} }
}

export function readGupshupTemplate(item:any):GupshupTemplate|null {
  if (item?.status!=='APPROVED' ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(String(item.id||''))) return null
  const meta=object(item.containerMeta)
  const buttons=meta.buttons
  const template:GupshupTemplate={
    id:item.id,name:String(item.elementName||item.name||''),
    language:String(item.languageCode||''),category:String(item.category||''),status:item.status,
    components:[
      ...(['IMAGE'].includes(String(item.templateType||'').toUpperCase())?[{type:'HEADER',format:'IMAGE'}]:[]),
      {type:'BODY',text:String(item.data||meta.data||'')},
      ...(Array.isArray(buttons)&&buttons.length?[{type:'BUTTONS',buttons}]:[])
    ]
  }
  return template.name && template.language && supported(template)?template:null
}

export function gupshupMessage(template:GupshupTemplate,campaign:Campaign,
  destination:string,source:string,appName:string,buttonLinks:Record<string,string>={}) {
  const components=componentsFor(template,campaign,buttonLinks)
  const params:string[]=[]
  for (const component of components) {
    if (component.type==='body') params.push(...component.parameters.map((p:any)=>String(p.text)))
    if (component.type==='button' && component.sub_type==='url')
      params.push(String(component.parameters[0].text))
  }
  const form=new URLSearchParams({channel:'whatsapp',source,
    destination:destination.replace('+',''),'src.name':appName,
    template:JSON.stringify({id:template.id,params})})
  const header=components.find(c=>c.type==='header')
  if (header) form.set('message',JSON.stringify({type:'image',image:{link:header.parameters[0].image.link}}))
  const replies=components.filter(c=>c.type==='button' && c.sub_type==='quick_reply')
    .map(c=>({index:Number(c.index),text:c.parameters[0].payload}))
  if (replies.length) form.set('postbackTexts',JSON.stringify(replies))
  return form
}
