// Campanhas do proprietário. Todo envio exige clique explícito após a prévia.
(() => {
  const roleLabels = {
    school_admin:'Administradores', coordinator:'Coordenação',
    teacher:'Professores', secretary:'Secretaria'
  };
  const safe = value => {
    const div = document.createElement('div');
    div.textContent = value == null ? '' : String(value);
    return div.innerHTML;
  };
  let selectedId = null;
  let previewedFingerprint = null;
  let initialized = false;
  let requestedSchool = null;
  let schoolChoices = [];

  function root() { return document.getElementById('platformCampaignRoot'); }
  function chooseSchool(schoolId, notify=true) {
    const input = document.getElementById('platformCampaignSchool');
    const choice = schoolChoices.find(school => school.id === schoolId);
    const selected = choice?.id || '';
    const changed = input.value !== selected;
    input.value = selected;
    document.getElementById('platformCampaignSchoolName').textContent = choice?.name || 'Todas as escolas';
    document.getElementById('platformCampaignSchoolCount').textContent = choice
      ? `${choice.users.size} usuário(s) ativo(s) nesta escola`
      : 'Escolha uma escola ou envie para todas';
    document.querySelectorAll('#platformCampaignSchoolOptions [data-school-id]').forEach(button => {
      button.classList.toggle('selected',button.dataset.schoolId === selected);
    });
    document.getElementById('platformCampaignSchoolPicker').open = false;
    if (changed) input.dispatchEvent(new Event('input',{bubbles:true}));
    if (notify) document.dispatchEvent(new CustomEvent('platform:campaign-school-selected',{detail:{schoolId:selected}}));
  }
  function youtubeThumbnail(value) {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      let id = '';
      if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.slice(1).split('/')[0];
      if (['youtube.com','www.youtube.com','m.youtube.com'].includes(host)) {
        id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
      }
      return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '';
    } catch { return ''; }
  }
  function syncYoutubeCover() {
    const form = document.getElementById('platformCampaignForm');
    const cover = form.elements.cover_url;
    const thumbnail = youtubeThumbnail(form.elements.video_url.value.trim());
    if (cover.dataset.autoThumbnail === 'true') cover.value = thumbnail;
    else if (!cover.value && thumbnail) { cover.value = thumbnail; cover.dataset.autoThumbnail = 'true'; }
    const hint = document.getElementById('platformCampaignThumbnailHint');
    hint.textContent = thumbnail ? 'Capa do YouTube detectada. Ela aparece na prévia e pode ser substituída por outra imagem.' : '';
  }
  function fields() {
    const form = document.getElementById('platformCampaignForm');
    const roles = [...form.querySelectorAll('[name="campaignRole"]:checked')].map(input => input.value);
    return {
      title:form.elements.title.value.trim(),
      email_subject:form.elements.email_subject.value.trim() || form.elements.title.value.trim(),
      message_body:form.elements.message_body.value.trim(),
      // Coluna legada da primeira migration; aceita qualquer link HTTPS da comunicação.
      video_url:form.elements.video_url.value.trim() || null,
      cover_url:form.elements.cover_url.value.trim() || null,
      target_roles:roles,
      target_school_id:form.elements.target_school_id.value || null
    };
  }
  const fingerprint = item => JSON.stringify(item);
  function feedback(message, danger=false) {
    const node = document.getElementById('platformCampaignFeedback');
    node.textContent = message;
    node.classList.toggle('error', danger);
  }
  function showPreview(data) {
    const box = document.getElementById('platformCampaignPreview');
    box.innerHTML = `<div><strong>${safe(data?.emailEligible ?? 0)}</strong><span>e-mails disponíveis</span></div>
      <div><strong>${safe(data?.whatsappEligible ?? 0)}</strong><span>WhatsApps disponíveis</span></div>
      <div><strong>${safe(data?.excluded ?? 0)}</strong><span>fora do público</span></div>`;
  }
  function renderMessagePreview() {
    const item = fields();
    const box = document.getElementById('platformCampaignMessagePreview');
    if (!box) return;
    box.innerHTML = `<div class="platform-message-brand">CARÔMETRO</div>
      ${item.cover_url ? `<img src="${safe(item.cover_url)}" alt="Capa da campanha" loading="lazy">` : ''}
      <div class="platform-message-content"><small>${safe(item.email_subject || 'Assunto do e-mail')}</small>
      <h4>${safe(item.title || 'Título da novidade')}</h4>
      <p>${safe(item.message_body || 'Sua mensagem aparecerá aqui.').replace(/\n/g,'<br>')}</p>
      ${item.video_url ? `<a href="${safe(item.video_url)}" target="_blank" rel="noopener">Abrir link</a>` : ''}</div>`;
  }
  async function loadCampaigns() {
    const list = document.getElementById('platformCampaignList');
    const { data, error } = await db.from('platform_communication_campaigns')
      .select('id,title,status,created_at,submitted_at,provider_campaign_id')
      .neq('id','00000000-0000-4000-8000-000000000001')
      .order('created_at',{ascending:false}).limit(30);
    if (error) { list.innerHTML = '<p class="error">Não foi possível carregar as campanhas.</p>'; return; }
    list.innerHTML = data?.length ? data.map(item => `<article class="platform-campaign-row">
      <div><strong>${safe(item.title)}</strong><small>${safe(new Date(item.created_at).toLocaleDateString('pt-BR'))} · ${safe(item.status)}</small></div>
      <button class="btn secondary" type="button" data-campaign-open="${safe(item.id)}">Ver campanha</button>
    </article>`).join('') : '<p class="meta">Nenhuma campanha criada ainda.</p>';
    list.querySelectorAll('[data-campaign-open]').forEach(button => button.onclick = () => openCampaign(button.dataset.campaignOpen));
  }
  async function loadDeliverySummary(id) {
    const box = document.getElementById('platformCampaignDeliverySummary');
    const {data,error} = await db.from('platform_communication_deliveries')
      .select('channel,status').eq('campaign_id',id).limit(1000);
    if (error) { box.textContent = 'Histórico de entregas indisponível.'; return; }
    const counts = {submitted:0,failed:0,skipped:0,queued:0,delivered:0};
    const wa = {submitted:0,failed:0,skipped:0,queued:0,delivered:0};
    for (const row of data || []) if (row.status in counts) {
      if (row.channel === 'email') counts[row.status]++;
      if (row.channel === 'whatsapp') wa[row.status]++;
    }
    box.textContent = `E-mail: ${counts.submitted} aceitos pelo provedor, ${counts.failed} falhas. WhatsApp API: ${wa.submitted} aceitos pela Gupshup, ${wa.delivered} entregues, ${wa.failed} falhas, ${wa.skipped} ignorados. Os estados de entrega dependem do webhook; abrir uma conversa manual não comprova envio.`;
  }
  async function openCampaign(id, preserveFeedback=false) {
    const { data, error } = await db.from('platform_communication_campaigns')
      .select('*').eq('id',id).single();
    if (error || !data) { feedback('Não foi possível abrir a campanha.',true); return; }
    selectedId = data.id;
    root().dataset.campaignId = data.id;
    previewedFingerprint = null;
    const form = document.getElementById('platformCampaignForm');
    for (const field of ['title','email_subject','message_body','video_url','cover_url']) {
      form.elements[field].value = data[field] || '';
    }
    form.elements.cover_url.dataset.autoThumbnail = youtubeThumbnail(data.video_url) === (data.cover_url || '') ? 'true' : 'false';
    syncYoutubeCover();
    form.elements.target_school_id.value = data.target_school_id || '';
    chooseSchool(data.target_school_id || '');
    form.querySelectorAll('[name="campaignRole"]').forEach(input => {
      input.checked = data.target_roles?.includes(input.value) || false;
    });
    const draft = data.status === 'draft';
    form.querySelectorAll('input,textarea,select').forEach(input => { input.disabled = !draft; });
    document.getElementById('platformCampaignSave').disabled = !draft;
    document.getElementById('platformCampaignSendEmail').disabled = !draft;
    document.getElementById('platformCampaignPreviewButton').disabled = !draft;
    if (!preserveFeedback) feedback(draft ? 'Rascunho carregado. Confira e faça a prévia antes de enviar.' : 'Esta campanha já foi submetida e não pode ser editada.');
    showPreview(null);
    renderMessagePreview();
    await loadDeliverySummary(id);
    document.dispatchEvent(new Event('platform:campaign-opened'));
    root()?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function saveDraft() {
    const item = fields();
    if (item.title.length < 3 || item.message_body.length < 10 || !item.target_roles.length) {
      feedback('Informe título, mensagem e ao menos um grupo.',true); return false;
    }
    if ((item.video_url && !item.video_url.startsWith('https://')) || (item.cover_url && !item.cover_url.startsWith('https://'))) {
      feedback('Os links de conteúdo e imagem precisam começar com https://.',true); return false;
    }
    const { data:{ user } } = await db.auth.getUser();
    if (!user) { feedback('Sua sessão expirou.',true); return false; }
    const query = selectedId
      ? db.from('platform_communication_campaigns').update(item).eq('id',selectedId)
      : db.from('platform_communication_campaigns').insert({...item,created_by:user.id});
    const { data, error } = await query.select('id').single();
    if (error || !data) { feedback('Não foi possível salvar o rascunho.',true); return false; }
    selectedId = data.id;
    root().dataset.campaignId = data.id;
    previewedFingerprint = null;
    feedback('Rascunho salvo.');
    await loadCampaigns();
    return true;
  }
  window.savePlatformCampaignDraft = saveDraft;
  async function requestPreview() {
    const item = fields();
    if (!item.target_roles.length) { feedback('Selecione ao menos um grupo.',true); return false; }
    const save = await saveDraft();
    if (!save) return false;
    const { data, error } = await db.functions.invoke('platform-campaign-dispatch',{
      body:{ action:'preview', campaignId:selectedId }
    });
    if (error || !data?.ok) { feedback('Não foi possível calcular o público. Nenhum envio foi feito.',true); return false; }
    showPreview(data);
    previewedFingerprint = fingerprint(fields());
    feedback(data.emailEligible
      ? `Público conferido: ${data.emailEligible} e-mail(s) disponível(is). Confira a contagem abaixo antes de enviar.`
      : 'Nenhum e-mail disponível nesta seleção. Confira a escola e os perfis escolhidos.', !data.emailEligible);
    return data;
  }
  async function sendEmail() {
    if (!selectedId || previewedFingerprint !== fingerprint(fields())) {
      const preview = await requestPreview();
      if (!preview) return;
    }
    const count = Number(document.querySelector('#platformCampaignPreview div strong')?.textContent || 0);
    if (!count) { feedback('Não há e-mails disponíveis nesta seleção. Confira a escola e os perfis.',true); return; }
    if (count > 100) { feedback('Este público supera o limite de 100 e-mails por campanha desta versão.',true); return; }
    if (!confirm(`Enviar esta mensagem por e-mail para até ${count} conta(s) da escola selecionada? Esta ação não pode ser desfeita.`)) return;
    const button = document.getElementById('platformCampaignSendEmail');
    button.disabled = true;
    const { data, error } = await db.functions.invoke('platform-campaign-dispatch',{
      body:{ action:'send_email', campaignId:selectedId }
    });
    if (error || !data?.ok) {
      feedback('O envio não foi confirmado. Consulte o histórico antes de tentar novamente.',true);
    } else {
      feedback(`Campanha processada: ${data.submitted || 0} submetidos, ${data.failed || 0} falhas.`);
    }
    await loadCampaigns();
    if (selectedId) await openCampaign(selectedId,true);
  }
  function newDraft() {
    selectedId = null;
    root().dataset.campaignId = '';
    previewedFingerprint = null;
    const form = document.getElementById('platformCampaignForm');
    form.reset();
    chooseSchool('');
    root().dataset.channel = 'email';
    form.elements.cover_url.dataset.autoThumbnail = 'false';
    syncYoutubeCover();
    form.querySelectorAll('input,textarea,select').forEach(input => { input.disabled = false; });
    ['platformCampaignSave','platformCampaignSendEmail','platformCampaignPreviewButton'].forEach(id => document.getElementById(id).disabled = false);
    showPreview(null);
    renderMessagePreview();
    document.getElementById('platformCampaignDeliverySummary').textContent = 'Abra uma campanha para ver o histórico.';
    feedback('Novo rascunho.');
  }
  function mount() {
    if (initialized || !root()) return;
    initialized = true;
    root().dataset.channel = 'email';
    root().innerHTML = `<div class="platform-communications-grid">
      <div id="platformCampaignComposeColumn">
      <section class="platform-panel platform-campaign-editor"><div class="platform-panel-head"><div><small class="platform-campaign-kicker">CONTATOS DE USUÁRIOS</small><h4>Enviar mensagens</h4><p>Prepare uma mensagem para os usuários da escola.</p></div><button id="platformCampaignNew" type="button" class="btn secondary">＋ Novo rascunho</button></div>
        <form id="platformCampaignForm" class="platform-campaign-form">
          <div class="platform-campaign-step"><span>01</span><div><strong>Destino e canal</strong><small>Escolha a escola e como a mensagem será enviada.</small></div></div>
          <div class="field platform-campaign-school-field"><label>Escola destinatária</label><input id="platformCampaignSchool" name="target_school_id" type="hidden"><details id="platformCampaignSchoolPicker" class="platform-campaign-school-picker"><summary><span class="platform-school-picker-icon" aria-hidden="true">⌂</span><span class="platform-school-picker-copy"><strong id="platformCampaignSchoolName">Todas as escolas</strong><small id="platformCampaignSchoolCount">Escolha uma escola ou envie para todas</small></span><span class="platform-school-picker-chevron" aria-hidden="true">⌄</span></summary><div id="platformCampaignSchoolOptions" class="platform-campaign-school-options"></div></details></div>
          <fieldset class="platform-campaign-channels"><legend>Enviar por</legend><div class="platform-campaign-channel-options">
            <label><input type="radio" name="campaignChannel" value="email" checked><span class="platform-channel-tile platform-channel-email"><span class="platform-channel-icon" aria-hidden="true">✉</span><span><strong>E-mail</strong><small>Mensagem na caixa de entrada</small></span></span></label>
            <label><input type="radio" name="campaignChannel" value="whatsapp"><span class="platform-channel-tile platform-channel-whatsapp"><span class="platform-channel-icon" aria-hidden="true">◉</span><span><strong>WhatsApp</strong><small>Modelo aprovado na Gupshup</small></span></span></label>
          </div></fieldset>
          <div class="platform-campaign-step"><span>02</span><div><strong>Escreva a mensagem</strong><small>O texto e a imagem aparecem na prévia antes do envio.</small></div></div>
          <div class="platform-campaign-content">
          <div class="field"><label for="platformCampaignTitle">Título da comunicação</label><input id="platformCampaignTitle" name="title" maxlength="120" required placeholder="Escreva o assunto da comunicação"></div>
          <div class="field platform-email-only"><label for="platformCampaignSubject">Assunto do e-mail (opcional)</label><input id="platformCampaignSubject" name="email_subject" maxlength="180" placeholder="Se vazio, será usado o título"></div>
          <div class="field"><label for="platformCampaignBody">Mensagem</label><textarea id="platformCampaignBody" name="message_body" rows="7" maxlength="3000" required placeholder="Escreva livremente o que deseja comunicar."></textarea></div>
          <div class="field"><label for="platformCampaignVideo">Link do YouTube ou outra página (opcional)</label><input id="platformCampaignVideo" name="video_url" type="url" placeholder="https://www.youtube.com/watch?v=..."><small id="platformCampaignThumbnailHint"></small></div>
          <div class="field"><label for="platformCampaignCover">Imagem de capa pública (opcional)</label><input id="platformCampaignCover" name="cover_url" type="url" placeholder="https://..."></div>
          </div>
          <fieldset class="platform-campaign-roles"><legend>Destinatários com conta ativa</legend>
            ${Object.entries(roleLabels).map(([key,label]) => `<label><input name="campaignRole" type="checkbox" value="${key}" checked> ${label}</label>`).join('')}
          </fieldset>
          <div class="platform-campaign-actions"><button id="platformCampaignSave" class="btn secondary" type="submit">Salvar rascunho</button><button id="platformCampaignPreviewButton" class="btn secondary platform-email-only" type="button">Ver público</button><button id="platformCampaignSendEmail" class="btn primary platform-email-only" type="button">Enviar por e-mail</button></div>
          <small class="platform-campaign-action-help platform-email-only">Salvar rascunho guarda a mensagem sem enviar. Ver público mostra a quantidade de destinatários. Enviar por e-mail salva e confere o público automaticamente antes da confirmação.</small>
          <p id="platformCampaignFeedback" class="meta" role="status">Crie uma campanha para começar.</p>
        </form>
      </section></div>
      <div><section class="platform-panel"><div class="platform-panel-head"><h4>Destinatários desta mensagem</h4></div><div id="platformCampaignPreview" class="platform-campaign-preview"></div><p class="meta" style="padding:0 18px 18px">Ver público atualiza a contagem antes do envio. O botão de enviar também faz essa conferência. Cada campanha aceita até 100 destinatários nesta versão.</p></section>
      <section class="platform-panel platform-email-only" style="margin-top:16px"><div class="platform-panel-head"><h4>Como ficará o e-mail</h4></div><div id="platformCampaignMessagePreview" class="platform-message-preview"></div></section>
      <section class="platform-panel" style="margin-top:16px"><div class="platform-panel-head"><h4>Histórico de envio</h4></div><p id="platformCampaignDeliverySummary" class="meta" style="padding:0 18px 18px">Abra uma campanha para ver o histórico.</p></section>
      <section class="platform-panel" style="margin-top:16px"><div class="platform-panel-head"><h4>Campanhas</h4></div><div id="platformCampaignList" class="platform-campaign-list"></div></section></div>
    </div>`;
    const css = document.createElement('style');
    css.textContent = '.platform-communications-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}.platform-campaign-form{padding:20px;display:grid;gap:12px}.platform-campaign-form .field{display:grid;gap:5px}.platform-campaign-form input:not([type=checkbox]):not([type=radio]):not([type=hidden]),.platform-campaign-form textarea,.platform-campaign-form select{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:9px;font:inherit}.platform-campaign-roles{display:flex;flex-wrap:wrap;gap:10px;padding:12px;border:1px solid #dbe3ef;border-radius:10px}.platform-campaign-roles legend{font-weight:750}.platform-campaign-roles label{display:flex;align-items:center;gap:5px}.platform-campaign-actions{display:flex;flex-wrap:wrap;gap:9px}.platform-campaign-preview{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:18px}.platform-campaign-preview div{padding:14px;background:#f3f6fb;border-radius:10px}.platform-campaign-preview strong{display:block;font-size:25px}.platform-campaign-preview span{font-size:12px}.platform-message-preview{margin:18px;background:#eef2f8;border-radius:12px;padding:16px}.platform-message-brand{background:#17233a;color:white;font-weight:800;padding:18px}.platform-message-preview img{display:block;width:100%;height:auto}.platform-message-content{background:white;padding:20px}.platform-message-content small{color:#64748b}.platform-message-content h4{font-size:22px;margin:12px 0}.platform-message-content p{line-height:1.55;white-space:normal}.platform-message-content a{display:inline-block;background:#4b43d9;color:white;text-decoration:none;border-radius:8px;padding:11px 16px}.platform-campaign-list{padding:10px 18px}.platform-campaign-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 0;border-top:1px solid #e4e9f0}.platform-campaign-row small{display:block;color:#667085;margin-top:3px}#platformCampaignRoot[data-channel="whatsapp"] .platform-email-only,#platformCampaignRoot[data-channel="email"] #platformMetaPanel{display:none!important}@media(max-width:530px){.platform-campaign-preview{grid-template-columns:1fr 1fr}}';
    document.head.appendChild(css);
    document.getElementById('platformCampaignForm').onsubmit = async event => { event.preventDefault(); await saveDraft(); };
    document.getElementById('platformCampaignNew').onclick = newDraft;
    document.getElementById('platformCampaignSchoolOptions').onclick = event => {
      const button = event.target.closest('[data-school-id]');
      if (!button || document.getElementById('platformCampaignSchool').disabled) return;
      chooseSchool(button.dataset.schoolId);
      document.querySelector('#platformCampaignSchoolPicker summary')?.focus();
    };
    document.querySelectorAll('[name="campaignChannel"]').forEach(input => input.onchange = event => { root().dataset.channel = event.target.value; });
    document.getElementById('platformCampaignVideo').addEventListener('input', syncYoutubeCover);
    document.getElementById('platformCampaignCover').addEventListener('input', event => { if (event.isTrusted) event.target.dataset.autoThumbnail = 'false'; });
    document.getElementById('platformCampaignForm').addEventListener('input', () => { previewedFingerprint = null; renderMessagePreview(); });
    document.getElementById('platformCampaignPreviewButton').onclick = requestPreview;
    document.getElementById('platformCampaignSendEmail').onclick = sendEmail;
    showPreview(null);
    renderMessagePreview();
  }
  window.openPlatformCommunications = async () => {
    mount();
    const selectedSchool = document.getElementById('platformCampaignSchool').value;
    const {data:members,error:schoolsError} = await db.rpc('platform_list_siap_school_users');
    if (!schoolsError) {
      const schoolsById = new Map();
      for (const member of members || []) {
        if (!member.school_id) continue;
        if (!schoolsById.has(member.school_id)) schoolsById.set(member.school_id, {
          id:member.school_id,name:member.school_name || 'Escola sem nome',users:new Set()
        });
        if (member.member_status === 'active' && member.user_id) schoolsById.get(member.school_id).users.add(member.user_id);
      }
      schoolChoices = [...schoolsById.values()]
        .sort((a,b) => a.name.localeCompare(b.name,'pt-BR') || b.users.size-a.users.size);
      document.getElementById('platformCampaignSchoolOptions').innerHTML =
        '<button type="button" data-school-id=""><span class="platform-school-option-icon">✦</span><span><strong>Todas as escolas</strong><small>Enviar para toda a plataforma</small></span></button>' +
        schoolChoices.map(school => `<button type="button" data-school-id="${safe(school.id)}"><span class="platform-school-option-icon">⌂</span><span><strong>${safe(school.name)}</strong><small>${school.users.size} usuário(s) ativo(s)</small></span></button>`).join('');
      chooseSchool(requestedSchool ?? selectedSchool);
      requestedSchool = null;
    } else feedback('Não foi possível carregar as escolas. Confira a conexão antes de enviar.',true);
    await loadCampaigns();
  };
  window.platformCampaignSelectSchool = schoolId => {
    const select = document.getElementById('platformCampaignSchool');
    if (!select) { requestedSchool = schoolId; return; }
    if (select.disabled) newDraft();
    if (!schoolChoices.some(school => school.id === schoolId)) { requestedSchool = schoolId; return; }
    chooseSchool(schoolId);
  };
})();
