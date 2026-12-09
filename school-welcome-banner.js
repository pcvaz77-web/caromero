document.addEventListener('DOMContentLoaded', () => {
  const main = document.querySelector('#app .main');
  const top = main?.querySelector('.top');
  if (!main || !top) return;
  const banner = document.createElement('aside');
  banner.id = 'schoolWelcomeBanner';
  banner.className = 'school-welcome-banner hidden';
  banner.setAttribute('aria-label', 'Boas-vindas ao Carômetro');
  banner.innerHTML = `<div class="school-welcome-copy"><strong>Seja bem-vindo ao sistema Carômetro!</strong><span>Clique no botão que eu te ensino a usar.</span></div>
    <a class="school-welcome-link" target="_blank" rel="noopener noreferrer">Ver tutorial</a>
    <svg class="school-welcome-arrow" viewBox="0 0 130 78" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false"><path d="M121 10C94 0 81 5 76 25C69 52 51 57 11 59"/><path d="M28 44L10 59L29 72"/></svg>
    <img class="school-welcome-mascot" src="media/paulo-welcome-mascot-arms-crossed.png" alt="Paulo, mascote do Carômetro, sorrindo e de braços cruzados">
    <button type="button" class="school-welcome-close" aria-label="Fechar boas-vindas" title="Fechar">×</button>`;
  main.prepend(banner);
  const link = banner.querySelector('.school-welcome-link');
  const dismissed = new Set();
  let generation = 0;
  const schoolId = () => window.getActiveSchoolId?.();
  const validYoutube = value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && ['youtube.com','www.youtube.com','youtu.be','www.youtu.be'].includes(url.hostname)
        && url.pathname.length > 1 ? url.href : null;
    } catch { return null; }
  };
  banner.querySelector('.school-welcome-close').onclick = () => {
    if (schoolId()) dismissed.add(schoolId());
    banner.classList.add('hidden');
  };
  async function refresh() {
    const scope = { school:schoolId(), user:user?.id, generation:++generation };
    banner.classList.add('hidden');
    if (!scope.school || !scope.user || dismissed.has(scope.school) || document.getElementById('app').classList.contains('hidden')) return;
    const [settings, count] = await Promise.all([
      db.from('platform_settings').select('school_welcome_enabled,school_welcome_video_url').eq('id',true).maybeSingle(),
      db.from('students').select('id', { count:'exact', head:true }).eq('school_id',scope.school).eq('enrollment_status','active')
    ]);
    if (scope.generation !== generation || scope.school !== schoolId() || scope.user !== user?.id || dismissed.has(scope.school)
      || document.getElementById('app').classList.contains('hidden')) return;
    const url = validYoutube(settings.data?.school_welcome_video_url);
    if (settings.error || count.error || !settings.data?.school_welcome_enabled || !url
      || count.count == null || count.count >= 50) return;
    link.href = url;
    banner.classList.remove('hidden');
  }
  document.addEventListener('carometro:data-loaded', refresh);
  document.addEventListener('carometro:school-context-ready', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.setInterval(() => { if (!document.hidden) refresh(); }, 5 * 60 * 1000);
  refresh();
});
