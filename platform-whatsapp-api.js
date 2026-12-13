// Extensão da área de Comunicações para modelos aprovados do WhatsApp Business.
(() => {
  const originalOpen = window.openPlatformCommunications;
  if (typeof originalOpen !== 'function') return;
  let templates = [];
  let eligible = 0;
  const byId = id => document.getElementById(id);
  const safe = value => {
    const span = document.createElement('span');
    span.textContent = String(value ?? '');
    return span.innerHTML;
  };
  const attrSafe = value => safe(value).replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const form = () => byId('platformCampaignForm');
  const campaignId = () => byId('platformCampaignRoot')?.dataset.campaignId || '';
  const currentTemplate = () => {
    const value=byId('platformMetaTemplate')?.value;
    return value === '' || value == null ? null : templates[Number(value)] || null;
  };
  const fieldValue = name => form()?.elements[name]?.value?.trim() || '';
  const buttonLinks = () => Object.fromEntries([...document.querySelectorAll('[data-meta-button-url]')]
    .map(input=>[input.dataset.metaButtonUrl,input.value.trim()]).filter(([,value])=>value));
  const roles = () => [...form().querySelectorAll('[name="campaignRole"]:checked')].map(input=>input.value).sort();
  const fingerprint = () => JSON.stringify({campaignId:campaignId(),body:fieldValue('message_body'),
    link:fieldValue('video_url'),cover:fieldValue('cover_url'),roles:roles(),
    school:fieldValue('target_school_id'),
    template:byId('platformMetaTemplate')?.value,buttonLinks:buttonLinks()});
  function status(message,danger=false) {
    const node=byId('platformMetaStatus');
    node.textContent=message;
    node.style.color=danger?'#b42318':'';
  }
  async function failureReason(data,error) {
    let code=data?.code;
    if (!code && error?.context?.clone) {
      try { code=(await error.context.clone().json())?.code; } catch { /* resposta sem JSON */ }
    }
    return ({image_required:'Este modelo precisa de uma imagem.',
      link_does_not_match_template:'O link precisa abrir o domínio aprovado no botão deste modelo.',
      message_too_long_for_whatsapp:'Reduza a mensagem ou o link: juntos, eles podem ter até 500 caracteres.',
      campaign_already_sent_to_whatsapp:'Esta campanha já foi enviada pelo WhatsApp. Crie outra mensagem.',
      campaign_not_found:'Não encontrei este rascunho. Salve novamente.',
      meta_templates_unavailable:'Não foi possível consultar os modelos aprovados agora.'})[code] ||
      (code ? `Erro: ${code}.` : 'Confira a conexão e tente novamente.');
  }
  function invalidate() {
    eligible=0;
    byId('platformMetaAudience').textContent='O público será conferido ao enviar.';
  }
  function renderTemplate() {
    const template=currentTemplate();
    const box=byId('platformMetaTemplatePreview');
    if (!template) { box.textContent='Selecione um modelo aprovado para WhatsApp.'; return; }
    const existing=buttonLinks();
    const firstDynamic=(template.buttons||[]).findIndex(b=>b.type==='URL' && /\{\{1\}\}$/.test(b.url||''));
    const link=fieldValue('video_url');
    const approvedPrefix=firstDynamic>=0
      ?String(template.buttons[firstDynamic].url).slice(0,-5):'';
    const external=template.name==='carometro_novidades' && link && !link.startsWith(approvedPrefix);
    const message=external && !fieldValue('message_body').includes(link)
      ?`${fieldValue('message_body')}\n\nLink: ${link}`:fieldValue('message_body');
    const buttons=(template.buttons||[]).map((b,index)=>{
      const dynamic=b.type==='URL' && /\{\{1\}\}$/.test(b.url||'');
      const prefix=dynamic?String(b.url).slice(0,-5):'';
      const destination=existing[String(index)] ||
        (index===firstDynamic && link.startsWith(prefix)?link:'');
      return `<li><strong>${safe(b.text||b.type)}</strong> · ${safe(b.type)}
        ${dynamic?`<label style="display:block;margin-top:5px">Destino deste botão<br><input data-meta-button-url="${index}" type="url" value="${attrSafe(destination)}" placeholder="${attrSafe(String(b.url).replace('{{1}}','...'))}" style="width:100%;padding:8px"></label>`:
        b.type==='URL'?`<small style="display:block">${safe(b.url)}</small>`:''}</li>`;
    }).join('');
    box.innerHTML=`<strong>${safe(template.category)} · ${safe(template.language)}</strong>
      <p style="white-space:pre-wrap">${safe(template.body.replaceAll('{{1}}',message||'[sua mensagem]'))}</p>
      ${template.imageRequired?`<p>${template.name==='carometro_novidades'
        ? 'Sem imagem escolhida, usaremos o ícone do Carômetro.'
        : 'Este modelo exige uma imagem de capa HTTPS.'}</p>`:''}
      ${template.name==='carometro_novidades' && external
        ? '<p>O link externo aparecerá no texto. O botão “Ver novidade” abrirá a página inicial do Carômetro.</p>'
        : template.name==='carometro_novidades' && !link
          ? '<p>Sem link escolhido, o botão “Ver novidade” abrirá a página inicial do Carômetro.</p>' : ''}
      ${buttons?`<p>Botões aprovados:</p><ul>${buttons}</ul>`:'<p>Este modelo não possui botões.</p>'}`;
    box.querySelectorAll('[data-meta-button-url]').forEach(input=>input.addEventListener('input',invalidate));
  }
  async function loadTemplates() {
    const select=byId('platformMetaTemplate');
    select.innerHTML='<option value="">Carregando modelos...</option>';
    const {data,error}=await db.functions.invoke('platform-whatsapp-campaign',{body:{action:'templates'}});
    if (error || !data?.ok) {
      select.innerHTML='<option value="">API do WhatsApp não conectada</option>';
      status('A conexão com a API ou um modelo aprovado ainda está pendente. O envio automático está desativado.',true);
      return;
    }
    templates=data.templates||[];
    select.innerHTML='<option value="">Selecione um modelo aprovado</option>' + templates.map((t,i)=>
      `<option value="${i}">${safe(t.name)} · ${safe(t.language)} · ${safe(t.category)}</option>`).join('');
    if (templates.length) select.value=String(Math.max(0,templates.findIndex(t=>
      !t.imageRequired && !(t.buttons||[]).some(b=>b.type==='URL' && /\{\{1\}\}$/.test(b.url||'')))));
    status(templates.length?'Escreva a mensagem e clique em Enviar pelo WhatsApp. Link e imagem podem ficar vazios.':'Ainda não há modelos aprovados compatíveis.',!templates.length);
    renderTemplate();
  }
  async function savedCampaignMatchesForm() {
    const id=campaignId();
    if (!id) return false;
    const {data,error}=await db.from('platform_communication_campaigns')
      .select('message_body,video_url,cover_url,target_roles,target_school_id').eq('id',id).single();
    return !error && data?.message_body===fieldValue('message_body') &&
      (data?.video_url||'')===fieldValue('video_url') && (data?.cover_url||'')===fieldValue('cover_url') &&
      JSON.stringify([...(data?.target_roles||[])].sort())===JSON.stringify(roles()) &&
      (data?.target_school_id||'')===fieldValue('target_school_id');
  }
  async function preview() {
    const template=currentTemplate();
    if (!template) { status('Selecione um modelo aprovado.',true); return false; }
    if (form()?.elements.message_body.disabled) { status('Crie um novo rascunho para enviar.',true); return false; }
    if (fieldValue('message_body').length>500) { status('Reduza o texto do WhatsApp a até 500 caracteres.',true); return false; }
    if (!await savedCampaignMatchesForm()) {
      if (!await window.savePlatformCampaignDraft?.()) {
        status(byId('platformCampaignFeedback')?.textContent || 'Preencha título, mensagem e destinatários.',true);
        return false;
      }
    }
    const before=fingerprint();
    const {data,error}=await db.functions.invoke('platform-whatsapp-campaign',{
      body:{action:'preview',campaignId:campaignId(),templateName:template.name,language:template.language,buttonLinks:buttonLinks()}
    });
    if (error || !data?.ok) {
      status(`Não foi possível preparar o envio. ${await failureReason(data,error)} Nenhuma mensagem foi enviada.`,true);
      return false;
    }
    if (before!==fingerprint()) { invalidate(); status('A mensagem mudou durante a conferência. Clique em Enviar novamente.',true); return false; }
    eligible=Number(data.eligible||0);
    byId('platformMetaAudience').textContent=`${eligible} pessoa(s) aceitaram WhatsApp. Categoria: ${template.category}. Consulte a tarifa da Meta e possíveis tarifas do provedor antes de enviar.`;
    status('Prévia pronta. Confira o conteúdo, os botões, o público e a tarifa antes de enviar.');
    return true;
  }
  async function send() {
    const button=byId('platformMetaSend');
    if (button.disabled) return;
    button.disabled=true;
    try {
      const template=currentTemplate();
      if (!template) { status('Selecione um modelo aprovado.',true); return; }
      if (!await preview()) return;
      if (eligible<1 || eligible>100) { status('Nesta versão, envie para 1 a 100 pessoas por campanha.',true); return; }
      if (!confirm(`Enviar pelo WhatsApp o modelo ${template.name} (${template.category}) para até ${eligible} pessoa(s)? A Meta e o provedor podem cobrar. O envio não pode ser desfeito.`)) return;
      const {data,error}=await db.functions.invoke('platform-whatsapp-campaign',{
        body:{action:'send',campaignId:campaignId(),templateName:template.name,language:template.language,buttonLinks:buttonLinks()}
      });
      invalidate();
      if (error || !data?.ok) status(`Envio não confirmado. ${await failureReason(data,error)} Consulte o histórico antes de tentar novamente.`,true);
      else status(`${data.submitted||0} mensagem(ns) aceitas pela API; ${data.failed||0} falhas; ${data.skipped||0} ignoradas. Aceite não comprova entrega.`);
    } finally { button.disabled=false; }
  }
  async function uploadCover() {
    const input=byId('platformMetaCoverFile');
    const file=input.files?.[0];
    if (!file) { status('Escolha uma imagem de capa.',true); return; }
    const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
    const extension=extensions[file.type];
    if (!extension || file.size>5*1024*1024) { status('Use JPG, PNG ou WebP com até 5 MB.',true); return; }
    const {data:{user}}=await db.auth.getUser();
    if (!user) { status('Sua sessão expirou.',true); return; }
    const button=byId('platformMetaUploadCover');
    button.disabled=true;
    const path=`campaigns/${crypto.randomUUID()}.${extension}`;
    const {error}=await db.storage.from('communication-covers').upload(path,file,{
      contentType:file.type,upsert:false
    });
    if (error) { status('Não foi possível enviar a capa. A área de imagens precisa estar ativada.',true); button.disabled=false; return; }
    const {data}=db.storage.from('communication-covers').getPublicUrl(path);
    form().elements.cover_url.value=data.publicUrl;
    form().elements.cover_url.dataset.autoThumbnail='false';
    form().elements.cover_url.dispatchEvent(new Event('input',{bubbles:true}));
    input.value='';
    button.disabled=false;
    status('Capa carregada. Salve o rascunho para associá-la à campanha.');
  }
  function mount() {
    if (byId('platformMetaPanel')) return;
    const panel=document.createElement('section');
    panel.id='platformMetaPanel';
    panel.className='platform-panel';
    panel.style.marginTop='16px';
    panel.innerHTML=`<div class="platform-panel-head"><h4>Enviar pelo WhatsApp</h4></div>
      <div class="platform-campaign-form">
        <p>Escreva sua mensagem e clique em Enviar. O sistema salva e confere o público automaticamente. Links externos aparecem no texto; o botão abre apenas o endereço aprovado no modelo.</p>
        <div class="field"><label for="platformMetaTemplate">Modelo aprovado para WhatsApp</label><select id="platformMetaTemplate" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:9px"><option value="">Verificando conexão...</option></select></div>
        <div id="platformMetaTemplatePreview" class="platform-message-preview" style="white-space:normal"></div>
        <p id="platformMetaAudience">O público será conferido ao enviar.</p>
        <div class="platform-campaign-actions"><button id="platformMetaPreview" class="btn secondary" type="button">Ver público (opcional)</button><button id="platformMetaSend" class="btn primary" type="button">Enviar pelo WhatsApp</button></div>
        <a href="https://whatsappbusiness.com/pt-br/products/platform-pricing/" target="_blank" rel="noopener">Ver tarifas oficiais da Meta</a>
        <p id="platformMetaStatus" role="status">Aguardando conexão.</p>
      </div>`;
    byId('platformCampaignComposeColumn').appendChild(panel);
    const coverInput=form().elements.cover_url;
    const upload=document.createElement('div');
    upload.className='field';
    upload.innerHTML='<label for="platformMetaCoverFile">Ou envie uma capa do computador (JPG, PNG ou WebP, até 5 MB)</label><input id="platformMetaCoverFile" type="file" accept="image/jpeg,image/png,image/webp"><button id="platformMetaUploadCover" type="button" class="btn secondary">Carregar capa</button><small>Esta imagem ficará pública para aparecer no e-mail e no WhatsApp. Não use fotos ou dados de alunos.</small>';
    coverInput.closest('.field')?.after(upload);
    byId('platformMetaTemplate').onchange=()=>{invalidate();renderTemplate();};
    byId('platformMetaPreview').onclick=preview;
    byId('platformMetaSend').onclick=send;
    byId('platformMetaUploadCover').onclick=uploadCover;
    form().addEventListener('input',()=>{invalidate();renderTemplate();});
    const resetSelection=()=>{
      byId('platformMetaTemplatePreview')?.querySelectorAll('[data-meta-button-url]').forEach(input=>{input.value='';});
      invalidate();
      renderTemplate();
    };
    byId('platformCampaignNew').addEventListener('click',resetSelection);
    document.addEventListener('platform:campaign-opened',resetSelection);
    new MutationObserver(invalidate).observe(byId('platformCampaignRoot'),{
      attributes:true,attributeFilter:['data-campaign-id']
    });
    loadTemplates();
  }
  window.openPlatformCommunications=async (...args)=>{
    await originalOpen(...args);
    mount();
  };
})();
