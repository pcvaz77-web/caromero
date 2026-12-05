document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const nav = document.querySelector('.side .nav');
  const app = document.getElementById('app');
  if (!nav || !app || document.getElementById('regularExamNav')) return;

  const button = document.createElement('button');
  button.id = 'regularExamNav';
  button.type = 'button';
  button.className = 'hidden';
  button.textContent = 'Correção de provas';
  nav.insertBefore(button, document.getElementById('cepiNav') || document.getElementById('permissionsNav'));

  const modal = document.createElement('div');
  modal.id = 'regularExamModal';
  modal.className = 'modal-bg hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'regularExamTitle');
  modal.innerHTML = `<section class="modal regular-exam-dialog">
    <div class="modal-head"><div><span class="regular-exam-kicker">CARÔMETRO</span><h3 id="regularExamTitle">Correção de provas</h3><p class="meta">Provas regulares da escola</p></div><button class="close" type="button" aria-label="Fechar correção de provas" data-regular-exam-close>×</button></div>
    <div class="form regular-exam-body">
      <p>O corretor de provas está incluído no Carômetro. Use a mesma extensão para ler os cartões pelo celular e conferir os resultados antes de lançá-los.</p>
      <ol class="regular-exam-steps">
        <li><strong>Abra a avaliação no SIAP.</strong> Escolha a turma e a disciplina para que a extensão leia a lista de alunos e a quantidade de questões.</li>
        <li><strong>Conecte o celular.</strong> No painel “Correção de Provas” da extensão, gere o QR Code, leia o gabarito oficial e fotografe os cartões dos alunos.</li>
        <li><strong>Confira e lance.</strong> Revise nomes e respostas, envie os resultados e clique em Salvar no próprio SIAP.</li>
      </ol>
      <div class="regular-exam-actions"><button id="regularExamConnect" class="btn primary" type="button">Verificar e conectar extensão</button><button class="btn secondary" type="button" data-regular-exam-close>Fechar</button></div>
      <p id="regularExamStatus" class="regular-exam-status" role="status">Abra a avaliação na guia do SIAP que você já utiliza.</p>
      <p class="meta">As provas de bloco e os cartões do CEPI são corrigidos em Meu CEPI.</p>
    </div>
  </section>`;
  document.body.appendChild(modal);

  const install = document.createElement('a');
  install.id = 'regularExamInstall';
  install.className = 'btn secondary';
  install.href = window.CAROMETRO_RUNTIME_CONFIG?.siapAssistantStoreUrl || 'https://chromewebstore.google.com/detail/fgpjjlikinpcjpmmjehbgbfonnbfibnc';
  install.target = '_blank';
  install.rel = 'noopener noreferrer';
  install.textContent = 'Instalar extensão';
  install.hidden = true;
  modal.querySelector('.regular-exam-actions').prepend(install);

  const style = document.createElement('style');
  style.textContent = `#regularExamNav{border:1px solid #5876ae;background:#263c64;color:#fff}#regularExamNav:hover,#regularExamNav:focus{background:#38527e}.regular-exam-dialog{width:min(760px,100%)}.regular-exam-kicker{font-size:11px;font-weight:850;letter-spacing:.12em;color:var(--blue)}.regular-exam-body>p:first-child{margin-top:0;line-height:1.55}.regular-exam-steps{display:grid;gap:10px;padding:0;list-style:none;counter-reset:exam}.regular-exam-steps li{counter-increment:exam;position:relative;padding:14px 14px 14px 54px;border:1px solid #dbe4f3;border-radius:11px;background:#f8faff;line-height:1.5}.regular-exam-steps li::before{content:counter(exam);position:absolute;left:14px;top:14px;width:27px;height:27px;border-radius:9px;background:#e3ecff;color:#315dbb;display:grid;place-items:center;font-weight:850}.regular-exam-actions{display:flex;gap:9px;flex-wrap:wrap;margin:20px 0 12px}#regularExamInstall[hidden]{display:none}.regular-exam-status{padding:12px 14px;border-radius:10px;background:#f2f5fb;color:#344054;font-size:13px;line-height:1.5}.regular-exam-status[data-state=ok]{background:#eaf8f1;color:#08784b}.regular-exam-status[data-state=error]{background:#fff0ed;color:#a3251b}`;
  document.head.appendChild(style);

  const status = modal.querySelector('#regularExamStatus');
  const connect = modal.querySelector('#regularExamConnect');
  const close = () => { modal.classList.add('hidden'); button.focus(); };
  modal.querySelectorAll('[data-regular-exam-close]').forEach(item => { item.onclick = close; });
  modal.onclick = event => { if (event.target === modal) close(); };
  let allowedSchoolId = null;
  let accessRequest = 0;
  const refreshAccess = async () => {
    const schoolId = window.getActiveSchoolId?.();
    const request = ++accessRequest;
    if (allowedSchoolId !== schoolId) button.classList.add('hidden');
    if (!schoolId || app.classList.contains('hidden') || window.getActiveSchoolRole?.() === 'secretary') {
      allowedSchoolId = null;
      modal.classList.add('hidden');
      return false;
    }
    const { data, error } = await db.rpc('get_regular_exam_school_access', { p_school_id:schoolId });
    if (request !== accessRequest || schoolId !== window.getActiveSchoolId?.()) return false;
    allowedSchoolId = !error && data === true ? schoolId : null;
    button.classList.toggle('hidden', !allowedSchoolId);
    if (!allowedSchoolId) modal.classList.add('hidden');
    return Boolean(allowedSchoolId);
  };
  button.onclick = async () => {
    if (!await refreshAccess()) return;
    modal.classList.remove('hidden');
    connect.focus();
    connect.click();
  };
  connect.onclick = async () => {
    connect.disabled = true;
    let extensionResponded = false;
    install.hidden = true;
    status.dataset.state = '';
    status.textContent = 'Conectando a extensão à sua conta do Carômetro…';
    try {
      const result = await window.connectCarometroCorrectionExtension?.();
      extensionResponded = Boolean(result?.ok || result?.license || result?.extensionVersion);
      if (!result?.ok && !result?.license) throw new Error('A extensão não respondeu. Confira se está instalada e atualizada neste navegador.');
      if (result.license?.examAccess?.active !== true) {
        install.hidden = true;
        const reason = result.license?.examAccess?.status;
        throw new Error(reason === 'school_suspended_payment'
          ? 'A extensão respondeu, mas o serviço não autorizou o uso desse recurso por falta de pagamento da escola.'
          : reason === 'school_disabled'
            ? 'A extensão já está instalada e funcionando. A correção de provas está temporariamente desativada para esta escola.'
            : 'A extensão respondeu, mas não confirmou o acesso à correção para esta conta. Confira a conta conectada.');
      }
      install.hidden = true;
      status.dataset.state = 'ok';
      status.textContent = 'Extensão conectada à sua conta. Abra a avaliação na guia do SIAP e use “Correção de Provas” no painel da extensão.';
    } catch (error) {
      install.hidden = extensionResponded;
      status.dataset.state = 'error';
      status.textContent = error.message || 'Não foi possível conectar a extensão.';
    } finally {
      connect.disabled = false;
    }
  };
  new MutationObserver(() => { void refreshAccess(); }).observe(app, { attributes:true, attributeFilter:['class'] });
  document.addEventListener('carometro:school-context-ready', refreshAccess);
  document.addEventListener('carometro:permission-refresh', refreshAccess);
  document.addEventListener('carometro:regular-exam-settings-changed', refreshAccess);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshAccess(); });
  setInterval(() => { if (!document.hidden && !app.classList.contains('hidden')) void refreshAccess(); }, 15000);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.classList.contains('hidden')) close(); });

  const escapeHtml = value => { const element = document.createElement('span'); element.textContent = String(value ?? ''); return element.innerHTML; };
  const installOwnerPage = platformModal => {
    if (platformModal.querySelector('[data-platform-page="regular-exam"]')) return;
    const navigation = platformModal.querySelector('.platform-nav');
    const reference = navigation?.querySelector('[data-platform-page="cepi"]') || navigation?.querySelector('[data-platform-page="plans"]');
    if (!navigation || !reference) return;
    const ownerButton = document.createElement('button');
    ownerButton.type = 'button';
    ownerButton.dataset.platformPage = 'regular-exam';
    ownerButton.innerHTML = '<span class="platform-nav-icon">▣</span>Correção de provas';
    navigation.insertBefore(ownerButton, reference);
    const page = document.createElement('section');
    page.className = 'platform-page';
    page.dataset.platformSection = 'regular-exam';
    page.innerHTML = '<div class="platform-page-heading"><div><h3>Correção de provas</h3><p>Escolha quais escolas podem usar a correção incluída no Carômetro.</p></div></div><section class="platform-panel"><div class="platform-panel-head"><div><h4>Acesso por escola</h4><p>Antes de desligar, selecione o motivo. Falta de pagamento será informada aos usuários. Desligar oculta o botão e interrompe novas correções da escola; licenças individuais são independentes.</p></div></div><div id="platformRegularExamSchools" class="platform-panel-body"></div></section>';
    platformModal.querySelector('.platform-content')?.appendChild(page);
    ownerButton.onclick = async () => {
      platformModal.querySelectorAll('[data-platform-section]').forEach(section => section.classList.toggle('active', section === page));
      platformModal.querySelectorAll('[data-platform-page]').forEach(item => item.classList.toggle('active', item === ownerButton));
      document.getElementById('platformPageTitle').textContent = 'Correção de provas';
      document.getElementById('platformPageSubtitle').textContent = 'Liberação da correção por escola.';
      platformModal.querySelector('.platform-workspace')?.classList.remove('menu-open');
      await loadOwnerSettings();
    };
  };
  async function loadOwnerSettings() {
    const target = document.getElementById('platformRegularExamSchools');
    if (!target) return;
    target.innerHTML = '<div class="meta">Carregando escolas...</div>';
    const { data, error } = await db.rpc('platform_list_regular_exam_settings');
    if (error) { target.innerHTML = '<div class="error">Não foi possível carregar as configurações da correção de provas.</div>'; return; }
    const schools = (data || []).filter(item => item.school_status !== 'archived');
    target.innerHTML = schools.length ? `<div class="cepi-owner-list">${schools.map(item => `<div class="cepi-owner-row regular-exam-owner-row"><span><b>${escapeHtml(item.school_name)}</b><small>${item.exam_enabled ? 'Correção liberada' : item.disabled_reason === 'payment' ? 'Suspensa por falta de pagamento' : 'Correção não liberada'}</small></span><label class="platform-switch regular-exam-toggle"><input type="checkbox" data-regular-exam-school="${escapeHtml(item.school_id)}" ${item.exam_enabled ? 'checked' : ''} aria-label="Liberar correção de provas para ${escapeHtml(item.school_name)}"><span></span></label><label class="regular-exam-reason">Motivo ao desligar <select data-regular-exam-reason="${escapeHtml(item.school_id)}" data-saved-reason="${escapeHtml(item.disabled_reason || '')}"><option value="" ${!item.exam_enabled && !item.disabled_reason ? 'selected' : ''}>Selecione o motivo</option><option value="payment" ${item.exam_enabled || item.disabled_reason === 'payment' ? 'selected' : ''}>Falta de pagamento</option><option value="other" ${item.disabled_reason === 'other' ? 'selected' : ''}>Outro motivo</option></select></label></div>`).join('')}</div>` : '<div class="empty">Nenhuma escola ativa cadastrada.</div>';
    target.querySelectorAll('[data-regular-exam-school]').forEach(input => input.onchange = async () => {
      const reason = target.querySelector(`[data-regular-exam-reason="${input.dataset.regularExamSchool}"]`).value;
      if (!input.checked && !reason) { input.checked = true; toast('Selecione o motivo antes de desligar a correção.'); return; }
      input.disabled = true;
      const { error:saveError } = await db.rpc('platform_set_regular_exam_access', { p_school_id:input.dataset.regularExamSchool, p_enabled:input.checked, p_reason:input.checked ? null : reason });
      input.disabled = false;
      if (saveError) { input.checked = !input.checked; toast(saveError.message); return; }
      input.closest('.cepi-owner-row').querySelector('small').textContent = input.checked ? 'Correção liberada' : reason === 'payment' ? 'Suspensa por falta de pagamento' : 'Correção não liberada';
      target.querySelector(`[data-regular-exam-reason="${input.dataset.regularExamSchool}"]`).dataset.savedReason = input.checked ? '' : reason;
      toast(input.checked ? 'Correção de provas liberada para a escola.' : 'Correção de provas desativada para a escola.');
      document.dispatchEvent(new CustomEvent('carometro:regular-exam-settings-changed'));
    });
    target.querySelectorAll('[data-regular-exam-reason]').forEach(select => select.onchange = async () => {
      const input = target.querySelector(`[data-regular-exam-school="${select.dataset.regularExamReason}"]`);
      if (input.checked || !select.value) return;
      select.disabled = true;
      const { error:saveError } = await db.rpc('platform_set_regular_exam_access', { p_school_id:select.dataset.regularExamReason, p_enabled:false, p_reason:select.value });
      select.disabled = false;
      if (saveError) { select.value = select.dataset.savedReason; toast(saveError.message); return; }
      select.dataset.savedReason = select.value;
      select.closest('.cepi-owner-row').querySelector('small').textContent = select.value === 'payment' ? 'Suspensa por falta de pagamento' : 'Correção não liberada';
      toast('Motivo da suspensão atualizado para a escola.');
    });
  }
  const ownerObserver = new MutationObserver(() => {
    const platformModal = document.getElementById('platformDashboardModal');
    if (platformModal) installOwnerPage(platformModal);
  });
  ownerObserver.observe(document.body, { childList:true, subtree:false });
  const existingPlatformModal = document.getElementById('platformDashboardModal');
  if (existingPlatformModal) installOwnerPage(existingPlatformModal);
  void refreshAccess();
});
