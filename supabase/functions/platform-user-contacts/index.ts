import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const origins = () => (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map(value => value.trim())
const headers = (request:Request) => {
  const origin = request.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    ...(origins().includes(origin) ? {'Access-Control-Allow-Origin':origin,'Vary':'Origin'} : {}),
    'Cache-Control':'no-store'
  }
}
const reply = (request:Request, body:Record<string,unknown>, status=200) =>
  Response.json(body,{status,headers:headers(request)})

Deno.serve(async request => {
  const origin = request.headers.get('Origin') ?? ''
  if (!origins().includes(origin)) return reply(request,{ok:false,code:'origin_forbidden'},403)
  if (request.method==='OPTIONS') return new Response('ok',{headers:headers(request)})
  if (request.method!=='POST') return reply(request,{ok:false,code:'method_not_allowed'},405)
  if (Number(request.headers.get('content-length')||0)>1024) return reply(request,{ok:false,code:'payload_too_large'},413)
  const url=Deno.env.get('SUPABASE_URL')??'',anon=Deno.env.get('SUPABASE_ANON_KEY')??'',service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if (!url||!anon||!service) return reply(request,{ok:false,code:'not_configured'},503)
  const caller=createClient(url,anon,{global:{headers:{Authorization:request.headers.get('Authorization')??''}}})
  const [{data:{user}},{data:owner,error:ownerError}]=await Promise.all([caller.auth.getUser(),caller.rpc('is_platform_owner')])
  if (!user||ownerError||owner!==true) return reply(request,{ok:false,code:'owner_required'},403)
  const body=await request.json().catch(()=>null)
  if (body?.action!=='set_phone'||typeof body.userId!=='string'||!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(body.userId)||
      typeof body.phone!=='string'||(body.phone!==''&&!/^\+[1-9]\d{7,14}$/.test(body.phone)))
    return reply(request,{ok:false,code:'invalid_request'},400)
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}})
  const sources=['school_members','siap_assistant_access_grants','siap_assistant_licenses',
    'siap_assistant_manual_trials','siap_assistant_payment_subscriptions']
  const matches=await Promise.all(sources.map(source=>admin.from(source).select('user_id')
    .eq('user_id',body.userId).limit(1).maybeSingle()))
  if (matches.some(result=>result.error)) return reply(request,{ok:false,code:'user_lookup_failed'},500)
  if (!matches.some(result=>result.data)) return reply(request,{ok:false,code:'user_not_found'},404)
  const {data:current,error:readError}=await admin.from('platform_communication_preferences')
    .select('whatsapp_e164,whatsapp_updates').eq('user_id',body.userId).maybeSingle()
  if (readError) return reply(request,{ok:false,code:'contact_read_failed'},500)
  const phone=body.phone||null
  const changesPhone=current?.whatsapp_e164!==phone
  const updates=current?.whatsapp_updates===true&&!changesPhone
  const query=admin.from('platform_communication_preferences')
  const {error:saveError}=current
    ? await query.update({whatsapp_e164:phone,whatsapp_updates:updates}).eq('user_id',body.userId)
    : await query.insert({user_id:body.userId,whatsapp_e164:phone,whatsapp_updates:false})
  if (saveError) return reply(request,{ok:false,code:'contact_save_failed'},500)
  return reply(request,{ok:true,phone,whatsappUpdates:updates})
})
