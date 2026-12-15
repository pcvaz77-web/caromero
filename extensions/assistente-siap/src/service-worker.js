importScripts("exam-config.js", "exam-worker.js");
const AI_ENDPOINT = "https://ppkndfwmqdmomkjoemre.supabase.co/functions/v1/generate-siap-ai-draft";
const EMAIL_CODE_ENDPOINT = "https://ppkndfwmqdmomkjoemre.supabase.co/functions/v1/siap-exam-email-code";
const COORDINATOR_REVIEW_ENDPOINT = "https://ppkndfwmqdmomkjoemre.supabase.co/functions/v1/review-siap-coordinator";
const SUPABASE_ANON_KEY = "sb_publishable_i9jmKG8G71dlwz_K-Eg3sA_StMOS1Jn";
const ACTIVITY_SETTING_URL = "https://ppkndfwmqdmomkjoemre.supabase.co/rest/v1/platform_settings?select=show_activity_site&id=eq.true";
const SIAP_ANNOUNCEMENT_URL = "https://ppkndfwmqdmomkjoemre.supabase.co/rest/v1/siap_assistant_announcement?select=title,message_body,media_type,media_url,link_label,link_url,theme_key,theme_color,theme_text_color,theme_image_url,notice_color,notice_text_color,notice_button_color,updated_at&active=eq.true&limit=1";
const SIAP_ANNOUNCEMENT_LEGACY_URL = "https://ppkndfwmqdmomkjoemre.supabase.co/rest/v1/siap_assistant_announcement?select=title,message_body,media_type,media_url,updated_at&active=eq.true&limit=1";
const SIAP_HEADER_CAMPAIGN_URL = "https://ppkndfwmqdmomkjoemre.supabase.co/rest/v1/rpc/get_siap_header_campaign";
let accountGeneration = 0;
let pendingRevocationPromise = null;
const aiRequests = new Map();
const EXTENSION_VERSION = chrome.runtime.getManifest().version;

async function callAssistantApi(session, payload, signal, requestId, endpoint = AI_ENDPOINT) {
  const accessToken = typeof session === "string" ? session : session?.accessToken;
  const deviceToken = typeof session === "object" ? session?.deviceToken : "";
  const response = await fetch(endpoint, {
    method:"POST",
    headers:{
      "Authorization":`Bearer ${accessToken || SUPABASE_ANON_KEY}`,
      ...(deviceToken ? { "X-Assistant-Session":deviceToken } : {}),
      "apikey":SUPABASE_ANON_KEY,
      "Content-Type":"application/json"
    },
    body:JSON.stringify(requestId && payload && typeof payload === "object" ? { ...payload, requestId } : payload),
    ...(signal ? { signal } : {})
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function readActivitySiteVisibility() {
  const response = await fetch(ACTIVITY_SETTING_URL, {
    headers:{ "apikey":SUPABASE_ANON_KEY }, cache:"no-store"
  });
  if (!response.ok) return false;
  const rows = await response.json();
  return Array.isArray(rows) && rows[0]?.show_activity_site === true;
}

async function readConnectedSession() {
  // Revogações pendentes nunca podem bloquear a leitura da sessão nem a geração de IA.
  void retryPendingRevocation();
  if ((await chrome.storage.local.get("assistantSignedOut")).assistantSignedOut) return null;
  const { carometroAiDeviceSession } = await chrome.storage.local.get("carometroAiDeviceSession");
  const deviceExpiresAt = Number(carometroAiDeviceSession?.expiresAt || 0);
  if (typeof carometroAiDeviceSession?.deviceToken === "string" && deviceExpiresAt > Date.now() + 30000) return carometroAiDeviceSession;
  const { carometroAiSession } = await chrome.storage.session.get("carometroAiSession");
  const expiresAt = Number(carometroAiSession?.expiresAt || 0);
  return typeof carometroAiSession?.accessToken === "string" && expiresAt > Date.now() + 30000
    ? carometroAiSession
    : null;
}

async function retryPendingRevocation() {
  if (pendingRevocationPromise) return pendingRevocationPromise;
  pendingRevocationPromise = (async () => {
    try {
      const { pendingAssistantRevocation } = await chrome.storage.local.get("pendingAssistantRevocation");
      if (typeof pendingAssistantRevocation !== "string" || !pendingAssistantRevocation) return;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const { response } = await callAssistantApi({deviceToken:pendingAssistantRevocation}, {action:"revoke_device_session"}, controller.signal);
        if (response.ok || response.status === 401) await chrome.storage.local.remove("pendingAssistantRevocation");
      } catch { /* Retentar quando o navegador voltar a consultar a sessão. */ }
      finally { clearTimeout(timeout); }
    } catch { /* O armazenamento indisponível também não pode impedir o uso normal da extensão. */ }
  })().finally(() => { pendingRevocationPromise = null; });
  return pendingRevocationPromise;
}

async function renewLocalDeviceSession(session, data) {
  if (!session?.deviceToken || (await chrome.storage.local.get("assistantSignedOut")).assistantSignedOut) return;
  const expiresAt = Date.parse(data?.deviceExpiresAt || "");
  if (Number.isFinite(expiresAt)) await chrome.storage.local.set({ carometroAiDeviceSession:{ ...session, deviceToken:session.deviceToken, expiresAt } });
}

async function clearExamAccountState() {
  const stored=await chrome.storage.session.get(null);
  const keys=Object.keys(stored).filter(key=>key.startsWith('siapExamTab:'));
  if(keys.length) await chrome.storage.session.remove(keys);
}
async function broadcastLicense(license) {
  const tabs = await chrome.tabs.query({ url:"https://siap.educacao.go.gov.br/*" });
  await Promise.allSettled(tabs.filter(tab => tab.id).map(tab => chrome.tabs.sendMessage(tab.id, {
    type:"ASSISTENTE_SIAP_LICENSE_UPDATED", license
  })));
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'ASSISTENTE_SIAP_GET_ANNOUNCEMENT') {
    fetch(SIAP_ANNOUNCEMENT_URL, {
      headers:{ apikey:SUPABASE_ANON_KEY },
      cache:'no-store', signal:AbortSignal.timeout(12000)
    }).then(async response => {
      if (response.status === 400) response = await fetch(SIAP_ANNOUNCEMENT_LEGACY_URL, {
        headers:{ apikey:SUPABASE_ANON_KEY }, cache:'no-store', signal:AbortSignal.timeout(12000)
      });
      if (!response.ok) return respond({ok:false});
      const rows = await response.json();
      respond({ok:true,announcement:Array.isArray(rows) ? rows[0] || null : null});
    }).catch(() => respond({ok:false}));
    return true;
  }
  if (message?.type === 'ASSISTENTE_SIAP_GET_HEADER_CAMPAIGN') {
    fetch(SIAP_HEADER_CAMPAIGN_URL,{
      method:'POST',headers:{apikey:SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}',
      cache:'no-store',signal:AbortSignal.timeout(12000)
    }).then(async response => respond(response.ok ? {ok:true,campaign:await response.json()} : {ok:false}))
      .catch(() => respond({ok:false}));
    return true;
  }
  if (message?.type === 'SIAP_CEPI_ROOM_GET') {
    let url;
    try { url=new URL(sender.tab?.url||''); } catch {}
    if(url?.origin!=='https://siap.educacao.go.gov.br'||url.pathname!=='/LancamentoNotasModeloEdicao.aspx'){respond({ok:false});return;}
    chrome.storage.session.get('carometroCepiExamRoom').then(({carometroCepiExamRoom:room})=>respond({ok:true,room:Number(room?.expires)>Date.now()?room:null})).catch(()=>respond({ok:false}));
    return true;
  }
  if (message?.type === 'CAROMETRO_CEPI_EXAM_INTERNAL') {
    let origin='';
    try { origin=new URL(sender.tab?.url || '').origin; } catch {}
    if (origin !== 'https://sistemacarometro.com.br') { respond({ok:false,error:'Origem inválida.'}); return; }
    (async()=>{
      const action=String(message.action||'');
      if (!['create','heartbeat','status','key','roster','close','pause'].includes(action)) throw new Error('Operação inválida.');
      const room=String(message.room||''), token=String(message.token||'');
      if (action!=='create' && (!/^[0-9a-f-]{36}$/i.test(room)||!/^[0-9a-f]{64}$/i.test(token))) throw new Error('Sessão inválida.');
      const accessToken=String(message.accessToken||'');
      if (['create','heartbeat'].includes(action) && (!accessToken || accessToken.length>5000)) throw new Error('Entre novamente no Carômetro.');
      const body=message.body && typeof message.body==='object' ? message.body : {};
      if (JSON.stringify(body).length>80000) throw new Error('Dados da correção muito grandes.');
      const path=action==='create'?'/api/create':`/api/${room}/${action}`;
      const response=await fetch(SiapExamConfig.origin+path,{method:'POST',headers:{'Content-Type':'application/json','X-Exam-Token':token,...(['create','heartbeat'].includes(action)?{Authorization:`Bearer ${accessToken}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
      const data=await response.json().catch(()=>({}));
      if(response.ok&&data.ok&&action==='create'&&data.id&&data.desktop){
        if(body.cepiMeta)await chrome.storage.session.set({carometroCepiExamRoom:{id:data.id,desktop:data.desktop,expires:data.expires,meta:body.cepiMeta}});
        else await chrome.storage.session.remove('carometroCepiExamRoom');
      }
      if(response.ok&&data.ok&&action==='heartbeat'&&body.cepiMeta){
        const stored=await chrome.storage.session.get('carometroCepiExamRoom');
        if(stored.carometroCepiExamRoom?.id===room){await chrome.storage.session.set({carometroCepiExamRoom:{...stored.carometroCepiExamRoom,meta:body.cepiMeta}});data.cepiMetaUpdated=true;}
      }
      if(response.ok&&action==='close'){const stored=await chrome.storage.session.get('carometroCepiExamRoom');if(stored.carometroCepiExamRoom?.id===room)await chrome.storage.session.remove('carometroCepiExamRoom');}
      respond(response.ok ? data : {ok:false,error:data.error||'Correção indisponível.',status:response.status});
    })().catch(error=>respond({ok:false,error:error.message||'Correção indisponível.'}));
    return true;
  }
  if (message?.type === 'ASSISTENTE_SIAP_EMAIL_CODE_REQUEST') {
    const email=typeof message.email==='string'?message.email.trim().toLowerCase():'';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) {respond({ok:false,code:'invalid_email'});return;}
    callAssistantApi({},{action:'request_email_code',email},undefined,undefined,EMAIL_CODE_ENDPOINT)
      .then(({response,data})=>respond(response.ok&&data?.ok?{ok:true}:{ok:false,code:data?.code||'code_request_failed'}))
      .catch(()=>respond({ok:false,code:'code_request_failed'}));
    return true;
  }
  if (message?.type === 'ASSISTENTE_SIAP_EMAIL_CODE_VERIFY') {
    const email=typeof message.email==='string'?message.email.trim().toLowerCase():'';
    const code=typeof message.code==='string'?message.code.trim():'';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || !/^\d{6}$/.test(code)) {respond({ok:false,code:'invalid_code'});return;}
    const generation=++accountGeneration;
    (async()=>{
      const {response,data}=await callAssistantApi({},{action:'verify_email_code',email,code},undefined,undefined,EMAIL_CODE_ENDPOINT);
      if(generation!==accountGeneration) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
      if(!response.ok||!data?.ok) return respond({ok:false,code:data?.code||'code_check_failed'});
      const expiresAt=Date.parse(data.expiresAt||'');
      if(typeof data.deviceToken!=='string'||!Number.isFinite(expiresAt)) return respond({ok:false,code:'DEVICE_SESSION_INVALID'});
      await chrome.storage.session.remove('carometroAiSession');
      await clearExamAccountState();
      await chrome.storage.local.set({assistantSignedOut:false,carometroAiDeviceSession:{deviceToken:data.deviceToken,expiresAt,accountEmail:email}});
      await broadcastLicense(data.license);
      respond({ok:true,license:data.license});
    })().catch(()=>respond({ok:false,code:'code_check_failed'}));
    return true;
  }
  if (message?.type === 'ASSISTENTE_SIAP_EMAIL_SIGN_IN') {
    const email=typeof message.email==='string'?message.email.trim().toLowerCase():'';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) {respond({ok:false,code:'invalid_email'});return;}
    const generation=++accountGeneration;
    (async()=>{
      const {response,data}=await callAssistantApi({},{action:'email_device_session',email});
      if(generation!==accountGeneration) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
      if(!response.ok||!data?.ok) return respond({ok:false,code:data?.code||'LICENSE_CONNECTION_FAILED'});
      const expiresAt=Date.parse(data.expiresAt||'');
      if(typeof data.deviceToken!=='string'||!Number.isFinite(expiresAt)) return respond({ok:false,code:'DEVICE_SESSION_INVALID'});
      await chrome.storage.session.remove('carometroAiSession');
      await clearExamAccountState();
      await chrome.storage.local.set({assistantSignedOut:false,carometroAiDeviceSession:{deviceToken:data.deviceToken,expiresAt,accountEmail:email}});
      await broadcastLicense(data.license);
      respond({ok:true,license:data.license});
    })().catch(()=>respond({ok:false,code:'LICENSE_CONNECTION_FAILED'}));
    return true;
  }
  if (message?.type === 'ASSISTENTE_SIAP_SIGN_OUT') {
    (async () => {
      accountGeneration += 1;
      const { carometroAiDeviceSession } = await chrome.storage.local.get('carometroAiDeviceSession');
      await chrome.storage.local.set({assistantSignedOut:true,...(carometroAiDeviceSession?.deviceToken ? {pendingAssistantRevocation:carometroAiDeviceSession.deviceToken} : {})});
      await chrome.storage.local.remove('carometroAiDeviceSession');
      await chrome.storage.session.remove('carometroAiSession');
      await broadcastLicense(null);
      await retryPendingRevocation();
      respond({ok:true});
    })().catch(() => respond({ok:false}));
    return true;
  }
  if (message?.type === "CAROMETRO_SIAP_CONNECT_INTERNAL") {
    let origin = "";
    try { origin = new URL(sender.tab?.url || sender.url || "").origin; } catch { origin = ""; }
    const accessToken = typeof message.accessToken === "string" ? message.accessToken.trim() : "";
    const expiresAt = Number(message.expiresAt || 0);
    if (origin !== "https://sistemacarometro.com.br" || !accessToken || expiresAt <= Date.now() + 30000) {
      respond({ ok:false, code:"INVALID_SESSION" });
      return;
    }
    Promise.resolve().then(async () => {
    if ((await chrome.storage.local.get('assistantSignedOut')).assistantSignedOut && message.explicit !== true) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
    if (message.explicit !== true && (await readConnectedSession())?.deviceToken) return respond({ok:true,temporary:true,alreadyConnected:true,extensionVersion:EXTENSION_VERSION});
      try {
        const generation = accountGeneration;
        const { response, data } = await callAssistantApi(accessToken, { action:"create_device_session" });
        if (generation !== accountGeneration) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
        if (!response.ok || data?.ok !== true) {
          if (data?.code === "persistent_session_not_allowed" && data?.license?.mode === "external" && data.license.active === true) {
            if (message.explicit !== true && (await readConnectedSession())?.deviceToken) return respond({ok:true,expiresAt,temporary:true,license:data.license,extensionVersion:EXTENSION_VERSION});
            await chrome.storage.local.remove('carometroAiDeviceSession');
            await chrome.storage.session.set({carometroAiSession:{accessToken,expiresAt}});
            await chrome.storage.local.set({assistantSignedOut:false});
            await broadcastLicense(data.license);
            respond({ ok:true, expiresAt, temporary:true, license:data.license, extensionVersion:EXTENSION_VERSION });
            return;
          }
          respond({ ok:false, code:data?.code || "LICENSE_REQUEST_FAILED" });
          return;
        }
        const deviceExpiresAt = Date.parse(data.expiresAt || "");
        if (typeof data.deviceToken !== "string" || !Number.isFinite(deviceExpiresAt)) return respond({ ok:false, code:"DEVICE_SESSION_INVALID" });
        await chrome.storage.local.set({ carometroAiDeviceSession:{ deviceToken:data.deviceToken, expiresAt:deviceExpiresAt, accountEmail:data.license?.accountEmail } });
        await chrome.storage.session.set({carometroAiSession:{accessToken,expiresAt}});
        await chrome.storage.local.set({assistantSignedOut:false});
        await broadcastLicense(data.license || null);
        respond({ ok:true, expiresAt:deviceExpiresAt, license:data.license || null, extensionVersion:EXTENSION_VERSION });
      } catch {
        respond({ ok:false, code:"LICENSE_CONNECTION_FAILED" });
      }
    });
    return true;
  }

  if (message?.type === "ASSISTENTE_SIAP_AI_STATUS") {
    readConnectedSession().then((session) => respond({ ok:true, connected:!!session, extensionVersion:EXTENSION_VERSION }));
    return true;
  }

  if (message?.type === "ASSISTENTE_SIAP_ACTIVITY_SITE_STATUS") {
    const generation = accountGeneration;
    readConnectedSession().then(async (session) => {
      if (!session || generation !== accountGeneration) return respond({ visible:false });
      try {
        const visible = await readActivitySiteVisibility();
        respond({ visible:visible && generation === accountGeneration });
      } catch { respond({ visible:false }); }
    }).catch(() => respond({ visible:false }));
    return true;
  }

  if (message?.type === "ASSISTENTE_SIAP_LICENSE_STATUS") {
    const generation = accountGeneration;
    readConnectedSession().then(async (session) => {
      if (!session) return respond({ ok:false, code:"ASSISTANT_SESSION_REQUIRED" });
      try {
        const { response, data } = await callAssistantApi(session, { action:"license_status" });
        if (generation !== accountGeneration) return respond({ok:false,code:'ASSISTANT_SESSION_REQUIRED'});
        if (response.status === 401 && session.deviceToken) await chrome.storage.local.remove("carometroAiDeviceSession");
        if (response.ok) await renewLocalDeviceSession(session, data);
        respond(response.ok && data?.ok === true
          ? { ok:true, license:data.license || null, extensionVersion:EXTENSION_VERSION }
          : { ok:false, code:data?.code || "LICENSE_REQUEST_FAILED", license:data?.license || null });
      } catch {
        respond({ ok:false, code:"LICENSE_CONNECTION_FAILED" });
      }
    });
    return true;
  }

  if (message?.type === "ASSISTENTE_SIAP_CONSUME_FEATURE") {
    readConnectedSession().then(async (session) => {
      if (!session) return respond({ ok:false, code:"ASSISTANT_SESSION_REQUIRED", message:"A sessão do Assistente SIAP não está disponível neste navegador. As prévias foram preservadas; reative o acesso à extensão e tente novamente." });
      const feature = String(message.feature || "");
      if (!["planning", "content", "attendance", "pei"].includes(feature)) return respond({ ok:false, code:"INVALID_FEATURE" });
      try {
        const { response, data } = await callAssistantApi(session, { action:"consume_feature", feature });
        if (response.status === 401 && session.deviceToken) await chrome.storage.local.remove("carometroAiDeviceSession");
        if (response.ok) await renewLocalDeviceSession(session, data);
        const license = data?.license || null;
        if (license) await broadcastLicense(license);
        if (!response.ok || data?.ok !== true) {
          respond({ ok:false, code:data?.code || "FEATURE_ACCESS_FAILED", license, message:data?.code === "free_limit_reached" ? "O limite gratuito desta função terminou. Assine para continuar." : "Não foi possível validar o uso desta função." });
          return;
        }
        respond({ ok:true, license, usage:data?.usage || { allowed:true, unlimited:true } });
      } catch {
        respond({ ok:false, code:"FEATURE_ACCESS_CONNECTION_FAILED", message:"Não foi possível validar o acesso ao Assistente SIAP. Tente novamente." });
      }
    });
    return true;
  }

  if (message?.type === "ASSISTENTE_SIAP_AI_DRAFT_CANCEL") {
    const requestId = typeof message.requestId === "string" ? message.requestId.slice(0, 80) : "";
    const request = aiRequests.get(requestId);
    if (request) {
      request.cancelled = true;
      request.controller.abort();
    }
    respond({ok:true,cancelled:!!request});
    return;
  }

  if (["ASSISTENTE_SIAP_AI_DRAFT", "ASSISTENTE_SIAP_COORDINATOR_REVIEW"].includes(message?.type)) {
    const requestId = typeof message.requestId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(message.requestId)
      ? message.requestId : globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let replied = false;
    const reply = (result) => {
      if (replied) return;
      replied = true;
      try { respond({...result,requestId}); } catch { /* A aba pode ter sido fechada enquanto a solicitação terminava. */ }
    };
    const request = {controller:new AbortController(),cancelled:false};
    aiRequests.set(requestId,request);
    (async () => {
      let session;
      try { session = await readConnectedSession(); }
      catch {
        reply({ ok:false, code:"ASSISTANT_SESSION_READ_FAILED", message:"Não foi possível ler a sessão da extensão. Reabra o Assistente SIAP e tente gerar a prévia novamente." });
        return;
      }
      if (!session) {
        reply({ ok:false, code:"ASSISTANT_SESSION_REQUIRED", message:"A sessão do Assistente SIAP não está disponível neste navegador. As prévias foram preservadas; reative o acesso à extensão e tente novamente." });
        return;
      }
      let response, data;
      const timeout = setTimeout(() => request.controller.abort(), 57000);
      try {
        ({ response, data } = await callAssistantApi(session, message.payload || {}, request.controller.signal, requestId,
          message.type === "ASSISTENTE_SIAP_COORDINATOR_REVIEW" ? COORDINATOR_REVIEW_ENDPOINT : AI_ENDPOINT));
      } catch (error) {
        const cancelled = request.cancelled;
        reply({ ok:false, code:cancelled ? "AI_REQUEST_CANCELLED" : request.controller.signal.aborted ? "AI_REQUEST_TIMEOUT" : "AI_CONNECTION_FAILED",
          message:cancelled ? "A geração foi cancelada porque outra prévia do lote falhou." : request.controller.signal.aborted ? `A geração ultrapassou o limite do servidor. Tente novamente; nada foi salvo. Protocolo ${requestId}.` : `Não foi possível conectar ao servidor de IA. Tente novamente. Protocolo ${requestId}.` });
        return;
      } finally {
        clearTimeout(timeout);
      }
      if (response.status === 401 && session.deviceToken) {
        try { await chrome.storage.local.remove("carometroAiDeviceSession"); } catch {}
      }
      if (!response.ok || data?.ok !== true) {
        const messages = {
          free_limit_reached:"O limite gratuito desta função terminou. Assine para continuar.",
          coordinator_trial_required:"Inicie a conferência pelo painel da coordenação para verificar os usos disponíveis.",
          invalid_cre_filters:"No teste grátis da CRE, escolha um município, uma escola e um bimestre específicos.",
          usage_check_failed:"Não foi possível conferir os usos do teste grátis agora. Tente novamente; nenhum novo uso foi confirmado.",
          license_expired:"Seu acesso ao Assistente SIAP terminou. Assine para continuar utilizando o assistente.",
          guidance_not_followed:"O Assistente não conseguiu cumprir toda a orientação nesta tentativa. Nenhum campo foi preenchido nem houve consumo de uso. Você pode tentar gerar novamente sem alterar sua orientação.",
          upstream_timeout:"A IA demorou além do limite do servidor. Tente novamente; nada foi salvo.",
          rate_limit:"A IA está recebendo muitas solicitações. Aguarde alguns segundos e tente novamente.",
          quota_exhausted:"O saldo ou limite de uso da API de IA foi atingido. Avise o administrador do Assistente SIAP.",
          upstream_auth_failed:"A credencial configurada para a IA foi recusada. Avise o administrador do Assistente SIAP.",
          model_unavailable:"O modelo de IA configurado não está disponível. Avise o administrador do Assistente SIAP.",
          upstream_request_rejected:"A IA recusou o formato desta solicitação. Nenhum campo foi preenchido; informe o suporte com o protocolo.",
          upstream_unavailable:"O serviço de IA está temporariamente indisponível. Tente novamente em instantes.",
          invalid_model_output:"A IA não devolveu os quatro campos no formato esperado. Nenhum campo foi preenchido; tente novamente.",
          request_cancelled:"A geração foi cancelada porque outra prévia do lote falhou.",
        };
        const messageText = messages[data?.code] || "Não foi possível gerar o texto com IA agora.";
        reply({ ok:false, code:data?.code || "AI_REQUEST_FAILED", license:data?.license || null, message:`${messageText} Protocolo ${data?.requestId || requestId}.` });
        return;
      }
      if (response.ok) {
        try { await renewLocalDeviceSession(session, data); } catch {}
      }
      if (data?.license) {
        try { await broadcastLicense(data.license); } catch {}
      }
      reply({ ok:true, fields:Array.isArray(data.fields) ? data.fields : [], reviews:Array.isArray(data.reviews) ? data.reviews : [], license:data.license || null, usage:data.usage || null, durationMs:data.durationMs || null });
    })().catch(() => reply({ ok:false, code:"AI_CONNECTION_FAILED", message:"Ocorreu um erro inesperado na extensão. Tente gerar a prévia novamente." }))
      .finally(() => { if (aiRequests.get(requestId) === request) aiRequests.delete(requestId); });
    return true;
  }

  if (message?.type === "GET_TAB_STATUS") {
    chrome.tabs.query({ active:true, currentWindow:true }).then(async ([tab]) => {
      if (!tab?.id || !String(tab.url || "").startsWith("https://siap.educacao.go.gov.br/")) {
        respond({ ok:false, supported:false });
        return;
      }
      try {
        const status = await chrome.tabs.sendMessage(tab.id, { type:"ASSISTENTE_SIAP_STATUS" });
        respond({ ok:true, supported:true, status });
      } catch {
        respond({ ok:false, supported:true });
      }
    });
    return true;
  }

  if (message?.type === "TOGGLE_PANEL") {
    chrome.tabs.query({ active:true, currentWindow:true }).then(async ([tab]) => {
      if (!tab?.id) return respond({ ok:false });
      try {
        await chrome.tabs.sendMessage(tab.id, { type:"ASSISTENTE_SIAP_TOGGLE" });
        respond({ ok:true });
      } catch {
        respond({ ok:false });
      }
    });
    return true;
  }
});

chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  let origin = "";
  try { origin = new URL(sender.url || "").origin; } catch { origin = ""; }
  if (origin !== "https://sistemacarometro.com.br" || message?.type !== "CAROMETRO_SIAP_CONNECT") {
    respond({ ok:false });
    return;
  }
  const accessToken = typeof message.accessToken === "string" ? message.accessToken.trim() : "";
  const expiresAt = Number(message.expiresAt || 0);
  if (!accessToken || expiresAt <= Date.now() + 30000) {
    respond({ ok:false, code:"INVALID_SESSION" });
    return;
  }
  Promise.resolve().then(async () => {
    if ((await chrome.storage.local.get('assistantSignedOut')).assistantSignedOut && message.explicit !== true) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
    if (message.explicit !== true && (await readConnectedSession())?.deviceToken) return respond({ok:true,temporary:true,alreadyConnected:true,extensionVersion:EXTENSION_VERSION});
    try {
      const generation = accountGeneration;
        const { response, data } = await callAssistantApi(accessToken, { action:"create_device_session" });
        if (generation !== accountGeneration) return respond({ok:false,code:'ASSISTANT_SIGNED_OUT'});
      if (!response.ok || data?.ok !== true) {
        if (data?.code === "persistent_session_not_allowed" && data?.license?.mode === "external" && data.license.active === true) {
          if (message.explicit !== true && (await readConnectedSession())?.deviceToken) return respond({ok:true,expiresAt,temporary:true,license:data.license,extensionVersion:EXTENSION_VERSION});
            await chrome.storage.local.remove('carometroAiDeviceSession');
            await chrome.storage.session.set({carometroAiSession:{accessToken,expiresAt}});
            await chrome.storage.local.set({assistantSignedOut:false});
            await broadcastLicense(data.license);
          respond({ ok:true, expiresAt, temporary:true, license:data.license, extensionVersion:EXTENSION_VERSION });
          return;
        }
        respond({ ok:false, code:data?.code || "LICENSE_REQUEST_FAILED" });
        return;
      }
      const deviceExpiresAt = Date.parse(data.expiresAt || "");
      if (typeof data.deviceToken !== "string" || !Number.isFinite(deviceExpiresAt)) return respond({ ok:false, code:"DEVICE_SESSION_INVALID" });
      await chrome.storage.local.set({ carometroAiDeviceSession:{ deviceToken:data.deviceToken, expiresAt:deviceExpiresAt, accountEmail:data.license?.accountEmail } });
      await chrome.storage.session.set({carometroAiSession:{accessToken,expiresAt}});
        await chrome.storage.local.set({assistantSignedOut:false});
        await broadcastLicense(data.license || null);
      respond({ ok:true, expiresAt:deviceExpiresAt, license:data.license || null, extensionVersion:EXTENSION_VERSION });
    } catch {
      respond({ ok:false, code:"LICENSE_CONNECTION_FAILED" });
    }
  });
  return true;
});
