import {createClient} from 'https://esm.sh/@supabase/supabase-js@2'

const WELCOME_CAMPAIGN_ID='00000000-0000-4000-8000-000000000001'
const origins=()=>(Deno.env.get('ALLOWED_ORIGINS')??'').split(',').map(s=>s.trim()).filter(Boolean)
const respond=(request:Request,body:Record<string,unknown>,status=200)=>Response.json(body,{status,headers:{
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  ...(origins().includes(request.headers.get('Origin')??'')?{'Access-Control-Allow-Origin':request.headers.get('Origin')!,'Vary':'Origin'}:{}),
  'Cache-Control':'no-store'
}})

Deno.serve(async request=>{
  if (!origins().includes(request.headers.get('Origin')??'')) return respond(request,{ok:false,code:'origin_forbidden'},403)
  if (request.method==='OPTIONS') return respond(request,{ok:true})
  if (request.method!=='POST') return respond(request,{ok:false,code:'method_not_allowed'},405)
  const url=Deno.env.get('SUPABASE_URL')??'',anon=Deno.env.get('SUPABASE_ANON_KEY')??'',service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if (!url||!anon||!service) return respond(request,{ok:false,code:'not_configured'},503)
  const caller=createClient(url,anon,{global:{headers:{Authorization:request.headers.get('Authorization')??''}}})
  const {data:{user},error:authError}=await caller.auth.getUser()
  if (authError||!user) return respond(request,{ok:false,code:'authentication_required'},401)
  // Um vínculo escolar ativo e uma conta recém-criada são exigidos no servidor.
  if (Date.now()-Date.parse(user.created_at)>24*60*60*1000) return respond(request,{ok:true,code:'not_new_account'})
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}})
  const [settings,member,access,pref]=await Promise.all([
    admin.from('platform_whatsapp_bot_settings').select('welcome_enabled').eq('id',true).single(),
    admin.from('school_members').select('user_id').eq('user_id',user.id).eq('status','active').limit(1).maybeSingle(),
    admin.from('platform_account_access').select('status').eq('user_id',user.id).maybeSingle(),
    admin.from('platform_communication_preferences').select('whatsapp_e164,whatsapp_updates').eq('user_id',user.id).maybeSingle()
  ])
  if (settings.error) return respond(request,{ok:false,code:'welcome_settings_unavailable'},503)
  if (!settings.data.welcome_enabled) return respond(request,{ok:true,code:'disabled_by_owner'})
  if (member.error||access.error||pref.error) return respond(request,{ok:false,code:'eligibility_unavailable'},503)
  const phone=pref.data?.whatsapp_e164
  if (!member.data||access.data?.status!=='active'||!pref.data?.whatsapp_updates||
      !/^\+[1-9]\d{7,14}$/.test(phone??'')) return respond(request,{ok:true,code:'not_eligible'})
  const templateName=Deno.env.get('GUPSHUP_WELCOME_TEMPLATE_NAME')||'carometro_boas_vindas'
  const key=Deno.env.get('GUPSHUP_API_KEY')??'',appId=Deno.env.get('GUPSHUP_APP_ID')??''
  const source=(Deno.env.get('GUPSHUP_SOURCE_NUMBER')??'').replace(/\D/g,'')
  const appName=Deno.env.get('GUPSHUP_APP_NAME')??''
  if (Deno.env.get('WHATSAPP_API_PROVIDER')!=='gupshup'||!key||!appId||!source||!appName)
    return respond(request,{ok:false,code:'provider_not_configured'},503)
  const templateResponse=await fetch(`https://api.gupshup.io/wa/app/${encodeURIComponent(appId)}/template?templateStatus=APPROVED&pageSize=100`,
    {headers:{apikey:key}}).catch(()=>null)
  const templateResult=await templateResponse?.json().catch(()=>null)
  if (!templateResponse?.ok||!Array.isArray(templateResult?.templates)) return respond(request,{ok:false,code:'templates_unavailable'},503)
  const template=templateResult.templates.find((item:any)=>item.elementName===templateName&&item.status==='APPROVED')
  if (!template) return respond(request,{ok:false,code:'welcome_template_not_approved'},503)
  let meta:any={}
  try { meta=JSON.parse(template.containerMeta||'{}') } catch { /* O modelo será recusado abaixo. */ }
  const buttons=Array.isArray(meta.buttons)?meta.buttons:[]
  const replyIndex=buttons.findIndex((item:any)=>item.type==='QUICK_REPLY' &&
    String(item.text||item.title||'').trim().toLocaleLowerCase('pt-BR')==='ver opções')
  const bodyText=String(template.data||meta.data||'')
  if (replyIndex<0||template.templateType!=='TEXT'||
      !bodyText.includes('*SEJA BEM-VINDO AO SISTEMA CARÔMETRO!*')||
      /\{\{\d+\}\}/.test(bodyText))
    return respond(request,{ok:false,code:'welcome_template_incompatible'},503)
  const campaign={id:WELCOME_CAMPAIGN_ID,title:'Boas-vindas automáticas',email_subject:'Boas-vindas ao Carômetro',
    message_body:'Mensagem automática enviada após a criação da conta.',status:'draft',target_roles:['school_admin','coordinator','teacher','secretary']}
  const {error:campaignError}=await admin.from('platform_communication_campaigns').upsert(campaign,{onConflict:'id',ignoreDuplicates:true})
  if (campaignError) return respond(request,{ok:false,code:'welcome_reservation_failed'},503)
  const {data:slot,error:slotError}=await admin.from('platform_communication_deliveries')
    .insert({campaign_id:WELCOME_CAMPAIGN_ID,user_id:user.id,channel:'whatsapp',status:'queued'}).select('id').single()
  if (slotError?.code==='23505') return respond(request,{ok:true,code:'already_processed'})
  if (slotError||!slot) return respond(request,{ok:false,code:'welcome_reservation_failed'},503)
  const form=new URLSearchParams({channel:'whatsapp',source,destination:phone.slice(1),'src.name':appName,
    template:JSON.stringify({id:template.id,params:[]}),
    postbackTexts:JSON.stringify([{index:replyIndex,text:'carometro_service'}])})
  try {
    const sent=await fetch('https://api.gupshup.io/wa/api/v1/template/msg',{method:'POST',
      headers:{apikey:key,'Content-Type':'application/x-www-form-urlencoded'},body:form})
    const result=await sent.json().catch(()=>null)
    if (!sent.ok||!result?.messageId||!['submitted','success'].includes(result?.status)) {
      await admin.from('platform_communication_deliveries').update({status:'failed',error_code:`provider_http_${sent.status}`}).eq('id',slot.id)
      return respond(request,{ok:false,code:'welcome_send_failed'},502)
    }
    await admin.from('platform_communication_deliveries').update({status:'submitted',
      provider_message_id:String(result.messageId)}).eq('id',slot.id)
    return respond(request,{ok:true,code:'submitted'})
  } catch {
    // Resposta incerta: o provedor pode ter aceitado. Nunca reenviar automaticamente.
    await admin.from('platform_communication_deliveries').update({status:'failed',error_code:'provider_response_unknown'}).eq('id',slot.id)
    return respond(request,{ok:false,code:'provider_response_unknown'},502)
  }
})
