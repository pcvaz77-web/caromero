(() => {
  let mounted = false;
  let persistedEnabled = false;
  const root = () => document.getElementById('platformSchoolWelcomeRoot');
  const isYoutubeUrl = value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && ['youtube.com', 'www.youtube.com', 'youtu.be', 'www.youtu.be'].includes(url.hostname)
        && url.pathname.length > 1;
    } catch { return false; }
  };
  function mount() {
    if (mounted || !root()) return;
    mounted = true;
    root().innerHTML = `<section class="platform-panel platform-school-welcome">
      <div class="platform-panel-head"><div><h4>Escolas novas · comunicação de boas-vindas</h4><p>Para todas as escolas com até 49 alunos ativos. O X oculta o aviso até a próxima abertura da página. As outras comunicações continuam independentes.</p></div>
        <label class="platform-school-welcome-toggle"><input id="platformSchoolWelcomeEnabled" type="checkbox" role="switch" aria-label="Ligar aviso de boas-vindas"><span aria-hidden="true"></span><b>Ativar aviso</b></label></div>
      <div class="platform-school-welcome-form">
        <label for="platformSchoolWelcomeUrl">Link do vídeo tutorial no YouTube</label>
        <input id="platformSchoolWelcomeUrl" type="url" inputmode="url" maxlength="2048" placeholder="https://www.youtube.com/watch?v=...">
        <p class="meta">O link é salvo ao sair do campo. Para exibir a faixa, informe o link e ligue a chave.</p>
        <p id="platformSchoolWelcomeStatus" class="meta" role="status" aria-live="polite"></p>
      </div></section>`;
    const style = document.createElement('style');
    style.textContent = '.platform-school-welcome{margin-bottom:18px}.platform-school-welcome-form{padding:16px 20px 20px}.platform-school-welcome-form>label{display:block;margin-bottom:7px}.platform-school-welcome-form>input{display:block;width:100%}.platform-school-welcome-form .meta{margin:8px 0 0}.platform-school-welcome-toggle{display:inline-flex;align-items:center;gap:9px;white-space:nowrap;cursor:pointer}.platform-school-welcome-toggle input{position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0;margin:0}.platform-school-welcome-toggle span{position:relative;display:block;width:42px;height:24px;border-radius:99px;background:#aeb9c9;transition:background .15s}.platform-school-welcome-toggle span::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 4px #0003;transition:transform .15s}.platform-school-welcome-toggle input:checked+span{background:#168a59}.platform-school-welcome-toggle input:checked+span::after{transform:translateX(18px)}.platform-school-welcome-toggle input:focus-visible+span{outline:3px solid #8fb8ff;outline-offset:3px}.platform-school-welcome-toggle b{font-size:13px}@media(max-width:650px){.platform-school-welcome .platform-panel-head{flex-direction:column;align-items:flex-start}}';
    document.head.append(style);
    const enabled = document.getElementById('platformSchoolWelcomeEnabled');
    const url = document.getElementById('platformSchoolWelcomeUrl');
    const status = document.getElementById('platformSchoolWelcomeStatus');
    let saveQueue = Promise.resolve();
    async function save(nextEnabled, link) {
      if (link && !isYoutubeUrl(link) || nextEnabled && !link) {
        status.textContent = 'Informe um link HTTPS válido do YouTube antes de ativar.';
        return false;
      }
      const { error } = await db.rpc('platform_set_school_welcome', { p_enabled:nextEnabled, p_video_url:link || null });
      if (!error) persistedEnabled = nextEnabled;
      status.textContent = error ? 'Não foi possível salvar a configuração.' : (nextEnabled ? 'Boas-vindas ativadas.' : 'Configuração salva. Boas-vindas desativadas.');
      return !error;
    }
    const enqueueSave = nextEnabled => {
      const link = url.value.trim();
      saveQueue = saveQueue.then(() => save(nextEnabled, link));
      return saveQueue;
    };
    enabled.onchange = async () => { if (!await enqueueSave(enabled.checked)) enabled.checked = persistedEnabled; };
    url.onchange = async () => { await enqueueSave(enabled.checked); };
  }
  window.openPlatformSchoolWelcome = async () => {
    mount();
    const status = document.getElementById('platformSchoolWelcomeStatus');
    const { data, error } = await db.from('platform_settings')
      .select('school_welcome_enabled,school_welcome_video_url').eq('id', true).maybeSingle();
    if (error || !data) { status.textContent = 'Não foi possível carregar a configuração de boas-vindas.'; return; }
    document.getElementById('platformSchoolWelcomeEnabled').checked = !!data.school_welcome_enabled;
    persistedEnabled = !!data.school_welcome_enabled;
    document.getElementById('platformSchoolWelcomeUrl').value = data.school_welcome_video_url || '';
    status.textContent = data.school_welcome_enabled ? 'Boas-vindas ativadas.' : 'Boas-vindas desativadas.';
  };
})();
