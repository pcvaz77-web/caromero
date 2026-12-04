// #app só é revelado depois que escola/papel/permissões da conta atual
// estiverem completamente resolvidos (ver window.showApp abaixo). Isso evita
// que qualquer dado de uma conta anterior — ou um estado provisório — apareça
// mesmo que só por um instante durante o login/troca de conta.
function initializeCommercialLoginFix() {
  const authenticatedShowApp = window.showApp;
  if (typeof authenticatedShowApp !== 'function') return;
  const navigationStyle = document.createElement('style');
  navigationStyle.id = 'commercialNavigationStyle';
  navigationStyle.textContent = `
    .side .nav > button:not(.hidden) {
      width:100% !important;
      min-height:43px !important;
      margin:0 !important;
      padding:10px 12px !important;
      display:flex !important;
      align-items:center !important;
      justify-content:flex-start !important;
      border:0 !important;
      border-radius:8px !important;
      background:#2b3c5d !important;
      color:#fff !important;
      font-weight:700 !important;
      line-height:1.25 !important;
      text-align:left !important;
    }
    .side .nav > button:not(.hidden):hover,
    .side .nav > button:not(.hidden):focus {
      background:#38527e !important;
      color:#fff !important;
    }
    .side .nav > button.hidden { display:none !important; }
    /* Cortina de bootstrap: cobre a interface comum (fica acima dela) mas
       fica abaixo do seletor de escola (#schoolContextModal, z-index:200),
       que precisa continuar visível e utilizável durante a resolução. */
    #carometroBootShield { position:fixed; inset:0; z-index:150; background:var(--bg); color:var(--navy); display:grid; place-items:center; padding:24px; text-align:center; }
    #carometroBootShield .boot-main { width:min(100%,440px); }
    #carometroBootShield .boot-heading { font-size:20px; font-weight:850; margin:0 0 30px; }
    #carometroBootShield .boot-spinner { width:32px; height:32px; margin:0 auto 20px; border:3px solid #d6e1f0; border-top-color:#315da8; border-radius:50%; animation:carometroBootSpin .8s linear infinite; }
    #carometroBootShield .boot-status { font-weight:750; margin:0 0 8px; }
    #carometroBootShield .boot-muted { color:var(--muted); font-size:13px; line-height:1.5; margin:0; }
    #carometroBootShield .boot-retry { margin-top:20px; }
    @keyframes carometroBootSpin { to { transform:rotate(360deg); } }
  `;
  document.head.appendChild(navigationStyle);

  const bootShield = document.createElement('div');
  bootShield.id = 'carometroBootShield';
  bootShield.className = 'hidden';
  bootShield.innerHTML = `
    <main class="boot-main" aria-live="polite">
      <h1 class="boot-heading">✦ CARÔMETRO</h1>
      <div class="boot-spinner" aria-hidden="true"></div>
      <p class="boot-status">Carregando seu acesso...</p>
      <p class="boot-muted">Preparando alunos, turmas e informações iniciais.</p>
      <button type="button" class="btn secondary boot-retry hidden">Tentar novamente</button>
    </main>`;
  document.body.appendChild(bootShield);
  const bootStatus = bootShield.querySelector('.boot-status');
  const bootRetry = bootShield.querySelector('.boot-retry');
  const showBootShield = () => {
    bootStatus.textContent = 'Carregando seu acesso...';
    bootRetry.classList.add('hidden');
    bootShield.classList.remove('hidden');
  };
  const hideBootShield = () => bootShield.classList.add('hidden');
  window.showCarometroLoadingShell = showBootShield;
  window.hideCarometroLoadingShell = hideBootShield;

  let commercialMemberships = [];
  let commercialActiveMembership = null;

  function publishActiveSchool(item) {
    commercialActiveMembership = item || null;
    window.getActiveSchoolId = () => commercialActiveMembership?.school_id || null;
    window.getActiveSchoolRole = () => commercialActiveMembership?.role || null;
    window.getActiveSchoolMembership = () => commercialActiveMembership;

    let label = document.getElementById('activeSchoolGreeting');
    if (!label) {
      label = document.createElement('p');
      label.id = 'activeSchoolGreeting';
      label.style.cssText = 'margin:0 0 8px;color:#415273;font-size:14px;font-weight:750';
      const greeting = document.getElementById('welcomeGreeting');
      if (greeting) greeting.insertAdjacentElement('afterend', label);
      else document.querySelector('.top > div')?.prepend(label);
    }
    const requiresChoice = !item && commercialMemberships.length > 1;
    label.textContent = item
      ? `Escola ativa: ${item.schools?.name || 'Escola'}`
      : requiresChoice ? 'Escola ativa: selecione uma escola' : '';
    label.classList.toggle('hidden', !item && !requiresChoice);
  }

  // Única limpeza do estado comercial em memória: zera o vínculo/escola ativa
  // e a lista de vínculos, e publica contexto nulo. Chamada tanto quando não
  // há usuário autenticado (abaixo) quanto no logout (index.html), para que
  // nenhuma conta seguinte herde dado de uma sessão anterior.
  function clearCommercialLoginState() {
    commercialMemberships = [];
    publishActiveSchool(null);
    document.getElementById('schoolSwitchNav')?.classList.add('hidden');
    hideBootShield();
  }
  window.clearCommercialLoginState = clearCommercialLoginState;

  let endingSession = false;
  let sessionCheck = null;
  const invalidSessionError = error => error?.status === 401 ||
    ['user_not_found', 'session_not_found', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error?.code) ||
    error?.name === 'AuthSessionMissingError';

  function returnToLogin() {
    window.prepareCarometroSignOut?.();
    window.clearActiveSchoolContext?.();
    clearCommercialLoginState();
    user = null;
    students = [];
    classes = [];
    selectedClassId = null;
    selectedShift = null;
    detailStudentId = null;
    permission = { role:'viewer', can_add_students:false, can_edit_students:false };
    document.querySelectorAll('.modal-bg').forEach(item => item.classList.add('hidden'));
    document.getElementById('app')?.classList.add('hidden');
    document.getElementById('login')?.classList.remove('hidden');
  }

  window.endInvalidCarometroSession = async () => {
    if (endingSession) return;
    endingSession = true;
    returnToLogin();
    try {
      // Remove a sessão deste aparelho, sem revogar sessões de outras contas/escolas.
      await db.auth.signOut({ scope:'local' });
    } finally {
      returnToLogin();
      endingSession = false;
    }
  };

  window.verifyCarometroSession = () => {
    if (sessionCheck) return sessionCheck;
    sessionCheck = (async () => {
      if (endingSession) return false;
      const { data, error } = await db.auth.getUser();
      if (error && !invalidSessionError(error)) return false; // Offline/5xx não apagam a sessão.
      if (!data?.user || invalidSessionError(error)) {
        await window.endInvalidCarometroSession();
        return false;
      }
      return true;
    })().finally(() => { sessionCheck = null; });
    return sessionCheck;
  };

  const checkVisibleSession = () => {
    if (document.hidden || window.isCarometroPasswordRecovery?.() || document.getElementById('app')?.classList.contains('hidden')) return;
    void window.verifyCarometroSession().catch(() => {});
  };
  setInterval(checkVisibleSession, 10000);
  window.addEventListener('focus', checkVisibleSession);
  window.addEventListener('online', checkVisibleSession);
  document.addEventListener('visibilitychange', checkVisibleSession);
  db.auth.onAuthStateChange((event) => {
    if (event !== 'SIGNED_OUT') return;
    // Uma resposta SIGNED_OUT atrasada da sessão anterior não pode apagar
    // uma sessão nova que acabou de entrar. Confere o estado persistido fora
    // do callback (o SDK não deve ser chamado de forma assíncrona nele).
    setTimeout(() => {
      db.auth.getSession().then(({ data, error }) => {
        if (error || !data?.session?.user) returnToLogin();
      }).catch(() => returnToLogin());
    }, 100);
  });

  async function ensureSchoolSwitcherVisibility() {
    if (!user) { clearCommercialLoginState(); return; }
    // school-context.js já consultou os vínculos desta sessão. Reutiliza o
    // resultado para montar o seletor, sem refazer a mesma consulta de rede.
    const resolved = window.getResolvedSchoolContextMemberships?.();
    if (resolved) commercialMemberships = resolved;
    else {
      const { data, error } = await db.from('school_members')
        .select('school_id,role,schools(name)')
        .eq('user_id', user.id)
        .eq('status', 'active');
      if (error) throw error;
      commercialMemberships = data || [];
    }
    let storedSchoolId = null;
    try { storedSchoolId = sessionStorage.getItem('carometro:activeSchoolId'); } catch {}
    const storedMembership = commercialMemberships.find(item => item.school_id === storedSchoolId);
    const selectedMembership = storedMembership || (commercialMemberships.length === 1 ? commercialMemberships[0] : null);
    publishActiveSchool(selectedMembership);

    const switcher = document.getElementById('schoolSwitchNav');
    if (!switcher) return;
    if (commercialMemberships.length <= 1) {
      switcher.classList.add('hidden');
      return;
    }
    switcher.hidden = false;
    switcher.classList.remove('hidden');
    switcher.style.removeProperty('display');
    switcher.setAttribute('aria-hidden', 'false');
    switcher.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      const modal = document.getElementById('schoolContextModal');
      const list = document.getElementById('schoolContextList');
      if (!modal || !list) return;
      const roleLabel = role => role === 'school_admin'
        ? 'Administrador'
        : role === 'coordinator' ? 'Coordenador' : role === 'secretary' ? 'Secretário(a)' : 'Professor(a)';
      list.innerHTML = commercialMemberships.map((item, index) => `
        <button type="button" class="school-context-option" data-school-index="${index}">
          <b>${esc(item.schools?.name || 'Escola')}</b>
          <span class="school-context-role">${esc(roleLabel(item.role))}</span>
        </button>
      `).join('');
      list.querySelectorAll('[data-school-index]').forEach(button => {
        button.onclick = () => {
          const selected = commercialMemberships[Number(button.dataset.schoolIndex)];
          if (!selected) return;
          try { sessionStorage.setItem('carometro:activeSchoolId', selected.school_id); } catch {}
          location.reload();
        };
      });
      modal.classList.remove('hidden');
    };
  }

  let bootPromise = null;
  let booting = false;
  window.isCarometroBooting = () => booting;
  const deferredBootEvents = new Map();
  window.deferCarometroBootEvent = (type, detail) => {
    if (!booting) return false;
    deferredBootEvents.set(type, detail);
    return true;
  };
  const releaseBootEvents = () => {
    booting = false;
    const events = [...deferredBootEvents];
    const eventUserId = user?.id;
    const eventSchoolId = window.getActiveSchoolId?.() || null;
    deferredBootEvents.clear();
    // Recursos complementares começam depois da primeira pintura do app.
    setTimeout(() => {
      if (!eventUserId || user?.id !== eventUserId || (window.getActiveSchoolId?.() || null) !== eventSchoolId) return;
      events.forEach(([type, detail]) => document.dispatchEvent(new CustomEvent(type, { detail })));
      void consumePendingNotification().catch(error => console.error('Falha ao abrir notificação:', error));
    }, 0);
  };
  const abortBootEvents = () => {
    booting = false;
    deferredBootEvents.clear();
  };

  async function bootApp(...args) {
    const login = document.getElementById('login');
    const app = document.getElementById('app');
    // Cortina primeiro, sincronamente, antes de qualquer reorganização da
    // interface anterior — nada do que acontece a seguir fica visível ao
    // usuário até hideBootShield() no fim deste bloco.
    showBootShield();
    booting = true;
    deferredBootEvents.clear();
    login?.classList.add('hidden');

    try {
      if (!window.isCarometroPasswordRecovery?.() && !await window.verifyCarometroSession()) {
        abortBootEvents();
        app?.classList.add('hidden');
        login?.classList.remove('hidden');
        hideBootShield();
        return;
      }
      await authenticatedShowApp(...args);
      // Recuperação de senha tem sua própria tela (password-recovery-flow.js)
      // e já decidiu a visibilidade de #app/#login sozinha; a cortina não pode
      // ficar por cima dela.
      if (window.isCarometroPasswordRecovery?.()) { abortBootEvents(); hideBootShield(); return; }
      await ensureSchoolSwitcherVisibility();
      schoolMembership();
      // O evento de dados fica para depois da primeira pintura. Confirma a
      // permissão diretamente antes de revelar qualquer dado da escola.
      await window.refreshCarometroSchoolPermission?.();
      if (!user || endingSession) { abortBootEvents(); returnToLogin(); return; }
      // A lista, os contadores e os nomes precisam estar prontos antes da
      // primeira tela visível. A paginação completa continua sendo usada.
      if (window.getActiveSchoolId?.()) {
        let loaded = false;
        try { loaded = await window.load?.(); }
        catch (error) { console.error('Falha ao carregar dados iniciais:', error); }
        if (!loaded) {
          abortBootEvents();
          bootStatus.textContent = 'Não foi possível carregar alunos e turmas.';
          bootRetry.classList.remove('hidden');
          bootRetry.onclick = () => window.showApp();
          return;
        }
        if (!user || endingSession) { abortBootEvents(); returnToLogin(); return; }
      }
      // O painel é montado por baixo da cortina só depois de ter a lista e
      // contadores reais. Os observers de recursos extras começam aqui.
      app?.classList.remove('hidden');
      if (window.getActiveSchoolId?.()) {
        // Lembretes e o sino são parte da primeira tela. Resumos detalhados,
        // fotos e demais módulos continuam pelos eventos após a abertura.
        await Promise.allSettled([
          window.loadCarometroInitialPersonalReminders?.(),
          window.loadCarometroInitialSchoolNotices?.(),
          window.loadCarometroInitialNotifications?.()
        ]);
        if (!user || endingSession) { abortBootEvents(); returnToLogin(); return; }
      }
      // Janela de estabilização apenas com atraso tecnicamente justificado:
      // 140ms é o setTimeout já existente em mobile-layout.js
      // (restoreCurrentScreen), o único observer com atraso conhecido
      // reagindo a #app ficar visível.
      await new Promise(resolve => setTimeout(resolve, 140));
      // Os dois requestAnimationFrame só servem para confirmar que o
      // resultado já foi pintado antes de tirar a cortina — mas rAF é
      // pausado pelo navegador em abas em segundo plano (document.hidden),
      // e esperar por ele nesse caso travaria a cortina indefinidamente até
      // a aba voltar ao primeiro plano. Com a aba oculta não há pintura
      // para confirmar mesmo, então pula essa espera sem trocar por nenhum
      // timeout longo — a próxima pintura acontece sozinha quando a aba
      // voltar a ficar visível.
      if (!document.hidden) {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      hideBootShield();
      void profile().catch(error => console.error('Falha ao atualizar perfil:', error));
      releaseBootEvents();
    } catch (error) {
      abortBootEvents();
      app?.classList.add('hidden');
      login?.classList.remove('hidden');
      hideBootShield();
      throw error;
    }
  }
  window.showApp = (...args) => {
    // getSession e login podem chegar juntos; uma entrada basta.
    if (bootPromise) return bootPromise;
    bootPromise = bootApp(...args).finally(() => {
      bootPromise = null;
    });
    return bootPromise;
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeCommercialLoginFix, { once:true });
} else {
  initializeCommercialLoginFix();
}
