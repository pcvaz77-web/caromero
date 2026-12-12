const db = window.createCarometroSupabaseClient();
const $ = id => document.getElementById(id);
const bootData = window.CAROMETRO_INVITE_BOOT || {};
let authTokenHash = typeof bootData.authTokenHash === 'string' ? bootData.authTokenHash : null;
const authTokenType = bootData.type === 'email' ? 'email' : null;
const knownCarometroAudienceKey = 'carometro:known-account-or-invitation';

function rememberInvitedCarometroAudience() {
  try { localStorage.setItem(knownCarometroAudienceKey, '1'); } catch {}
}

function invitationToken() {
  if (typeof bootData.token === 'string' && bootData.token) return bootData.token;
  try { return sessionStorage.getItem('carometroInviteToken'); } catch { return null; }
}

const token = invitationToken();
const normalizeEmail = value => String(value || '').trim().toLowerCase();
const validName = value => String(value || '').trim().length >= 2;
function normalizeWhatsApp(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
    ? digits.slice(2) : digits;
  return /^[1-9]\d{1}[2-9]\d{7,8}$/.test(national) && [10, 11].includes(national.length)
    ? '+55' + national : null;
}

function showError(id, message) {
  $(id).textContent = message;
  $(id).classList.remove('hidden');
}

function clearErrors() {
  ['fatal', 'formError', 'sessionError'].forEach(id => {
    $(id).textContent = '';
    $(id).classList.add('hidden');
  });
}

let onboardingBusy = false;
let currentOnboardingState = 'unknown';
function syncOnboardingSubmit() {
  $('onboardingSubmit').disabled = onboardingBusy ||
    !normalizeWhatsApp($('onboardingWhatsApp').value) || !$('onboardingUpdates').checked;
}
function busy(value) {
  onboardingBusy = value;
  ['emailContinueBtn', 'loginSubmit', 'continueBtn', 'switchBtn', 'forgotBtn', 'onboardingSubmit', 'retryStatusBtn']
    .forEach(id => { $(id).disabled = value; });
  syncOnboardingSubmit();
}

function roleLabel(role) {
  if (role === 'coordinator') return 'Coordenador(a)';
  if (role === 'school_admin') return 'Administrador(a)';
  if (role === 'secretary') return 'Secretário(a)';
  return 'Professor(a)';
}

async function loadOnboardingStatus() {
  const { data, error } = await db.rpc('current_user_onboarding_status');
  if (error) { console.warn('Falha ao consultar cadastro', error); return 'unknown'; }
  const status = Array.isArray(data) ? data[0] : data;
  if (!status || typeof status.has_password !== 'boolean'
      || typeof status.has_name !== 'boolean') return 'unknown';
  const { has_password, has_name } = status;
  if (!has_password && !has_name) return 'needs_both';
  if (!has_password && has_name) return 'needs_password';
  if (has_password && !has_name) return 'needs_name';
  return 'ready';
}

function renderOnboarding(state) {
  currentOnboardingState = state;
  $('sessionStatusError').classList.toggle('hidden', state !== 'unknown');
  $('onboardingForm').classList.toggle('hidden', state === 'unknown' || state === 'ready');
  $('continueBtn').classList.toggle('hidden', state !== 'ready');
  const needsName = state === 'needs_both' || state === 'needs_name';
  const needsPassword = state === 'needs_both' || state === 'needs_password';
  $('onboardingNameField').classList.toggle('hidden', !needsName);
  $('onboardingName').required = needsName;
  $('onboardingPasswordField').classList.toggle('hidden', !needsPassword);
  $('onboardingPasswordConfirmField').classList.toggle('hidden', !needsPassword);
  $('onboardingPassword').required = needsPassword;
  $('onboardingPasswordConfirm').required = needsPassword;
  if (state === 'needs_both') $('onboardingNote').textContent = 'Complete seu cadastro abaixo: informe seu nome e defina sua senha.';
  else if (state === 'needs_password') $('onboardingNote').textContent = 'Antes de continuar, defina a senha desta conta.';
  else if (state === 'needs_name') $('onboardingNote').textContent = 'Antes de continuar, confirme seu nome completo.';
  syncOnboardingSubmit();
}

async function refreshOnboarding() {
  const state = await loadOnboardingStatus();
  renderOnboarding(state);
  return state;
}

function showAuth() {
  $('sessionBox').classList.add('hidden');
  $('authBox').classList.remove('hidden');
  $('emailContinueBtn').textContent = authTokenHash && authTokenType
    ? 'Confirmar meu e-mail e continuar'
    : 'Continuar com meu e-mail';
}

function showSession(email, matches) {
  $('authBox').classList.add('hidden');
  $('sessionLabel').textContent = matches ? 'E-mail confirmado:' : 'Conta conectada:';
  $('sessionEmail').textContent = email || '';
  $('sessionMismatch').classList.toggle('hidden', matches);
  $('sessionActions').classList.toggle('hidden', !matches);
  $('sessionBox').classList.remove('hidden');
}

async function emailMatchesInvitation(email) {
  const normalized = normalizeEmail(email);
  if (!token || !normalized) return false;
  const { data, error } = await db.rpc('invitation_email_matches', {
    invitation_token: token,
    candidate_email: normalized
  });
  if (error) throw error;
  return data === true;
}

async function requireInvitedEmail(email) {
  if (await emailMatchesInvitation(email)) return true;
  showError('formError', 'Use exatamente o e-mail que recebeu este convite.');
  return false;
}

async function showCurrentSession() {
  const { data, error } = await db.auth.getUser();
  const currentUser = data?.user;
  if (error || !currentUser) {
    showAuth();
    showError('formError', 'Sua sessão não pôde ser confirmada. Abra novamente o link mais recente do convite.');
    return false;
  }
  if (!currentUser.email_confirmed_at) {
    showAuth();
    showError('formError', 'Confirme seu e-mail pelo link mais recente antes de criar nome e senha.');
    return false;
  }
  const matches = await emailMatchesInvitation(currentUser.email);
  showSession(currentUser.email, matches);
  if (matches) await refreshOnboarding();
  return matches;
}

async function acceptInvitation() {
  clearErrors();
  busy(true);
  try {
    const { error } = await db.rpc('accept_school_invitation', { invitation_token: token });
    if (error) {
      showError('sessionError', error.message === 'Este convite pertence a outro usuário.'
        ? 'Este convite pertence a outra conta. Entre com o e-mail exato do convite.'
        : error.message);
      return;
    }
    // A conta já foi criada. Falhas no provedor de mensagens não bloqueiam o acesso.
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try { await db.functions.invoke('platform-whatsapp-welcome', {body:{},signal:controller.signal}); }
      finally { clearTimeout(timeout); }
    } catch (welcomeError) { console.warn('Boas-vindas pendentes', welcomeError); }
    try { sessionStorage.removeItem('carometroInviteToken'); } catch {}
    $('sessionBox').classList.add('hidden');
    $('authBox').classList.add('hidden');
    $('success').classList.remove('hidden');
    setTimeout(() => location.replace(new URL('./', location.href).href), 1500);
  } finally { busy(false); }
}

async function acceptInvitationIfReady() {
  const state = await refreshOnboarding();
  if (state === 'unknown') {
    showError('sessionError', 'Não foi possível confirmar o estado da sua conta. Tente novamente.');
    return;
  }
  if (state !== 'ready') {
    showError('sessionError', state === 'needs_name'
      ? 'Seu nome ainda não foi salvo. Informe-o e tente novamente.'
      : state === 'needs_password'
        ? 'Sua senha ainda não foi confirmada. Defina-a e tente novamente.'
        : 'Seu nome e sua senha ainda não foram confirmados. Confira os dados e tente novamente.');
    return;
  }
  await acceptInvitation();
}

async function parseFunctionError(error) {
  try {
    const body = await error?.context?.json();
    if (body && typeof body === 'object') return body;
  } catch {}
  return null;
}

async function requestAuthenticationEmail() {
  const { data, error } = await db.functions.invoke('send-school-invitation', {
    body: { mode: 'resume', token }
  });
  if (!error && data?.ok) return;
  const body = data || await parseFunctionError(error);
  const failure = new Error(body?.error || 'Não foi possível enviar o e-mail agora. Tente novamente.');
  failure.code = body?.code;
  failure.retryAfter = body?.retry_after_seconds;
  throw failure;
}

async function verifyAuthenticationEmail() {
  // O hash one-time é usado somente após este clique e nunca é persistido.
  // Uma falha de rede não deve descartá-lo antes de sabermos se foi consumido.
  const tokenHash = authTokenHash;
  if (!tokenHash || !authTokenType) throw new Error('Este link de autenticação não está mais disponível. Solicite um novo envio.');
  let result;
  try { result = await db.auth.verifyOtp({ token_hash: tokenHash, type: authTokenType }); }
  catch { throw new Error('Não foi possível confirmar o link agora. Confira sua conexão e tente novamente.'); }
  const { data, error } = result || {};
  if (error || !data?.user) {
    authTokenHash = null;
    $('emailContinueBtn').textContent = 'Continuar com meu e-mail';
    throw new Error('Este link de autenticação expirou ou já foi utilizado. Solicite um novo envio.');
  }
  authTokenHash = null;
  $('emailContinueBtn').textContent = 'Continuar com meu e-mail';
  return data.user;
}

async function boot() {
  if (!token) { showError('fatal', 'Link inválido. Peça um novo convite.'); return; }
  const { data, error } = await db.rpc('get_invitation_preview_v2', { p_token: token });
  const invitation = Array.isArray(data) ? data[0] : data;
  if (error || !invitation || invitation.status !== 'pending') {
    showError('fatal', 'Este convite é inválido, expirou, foi cancelado ou já foi utilizado.');
    return;
  }
  // Um convite válido já identifica esta navegação como entrada de uma conta
  // do Carômetro, ainda que o vínculo escolar só seja criado ao final. O
  // marcador impede que a oferta pública de planos reapareça no login deste
  // dispositivo depois que a pessoa sair da conta.
  rememberInvitedCarometroAudience();
  $('school').textContent = invitation.school_name || '';
  $('role').textContent = `Papel: ${roleLabel(invitation.role)}`;
  $('email').textContent = `E-mail: ${invitation.masked_email || ''}`;
  $('content').classList.remove('hidden');
  if (authTokenHash && authTokenType) { showAuth(); return; }
  const { data: { session } } = await db.auth.getSession();
  if (session?.user) await showCurrentSession();
  else showAuth();
}

$('emailContinueBtn').onclick = async () => {
  clearErrors(); busy(true);
  try {
    if (authTokenHash && authTokenType) {
      await verifyAuthenticationEmail();
      if (await showCurrentSession()) await acceptInvitationIfReady();
      return;
    }
    await requestAuthenticationEmail();
    $('authMessage').textContent = 'Enviamos um link de acesso para o e-mail deste convite. Abra a mensagem para continuar.';
    $('authMessage').classList.remove('hidden');
  } catch (error) {
    if (error.code === 'rate_limited' && error.retryAfter) showError('formError', `Aguarde ${error.retryAfter} segundos antes de solicitar um novo envio.`);
    else showError('formError', error.message || 'Não foi possível continuar. Tente novamente.');
  } finally { busy(false); }
};

$('passwordLoginBtn').onclick = () => {
  clearErrors();
  $('loginForm').classList.toggle('hidden');
  if (!$('loginForm').classList.contains('hidden')) $('loginEmail').focus();
};

$('loginForm').onsubmit = async event => {
  event.preventDefault(); clearErrors();
  const email = normalizeEmail($('loginEmail').value); busy(true);
  try {
    if (!await requireInvitedEmail(email)) return;
    const { error } = await db.auth.signInWithPassword({ email, password: $('loginPassword').value });
    if (error) { showError('formError', 'Não foi possível entrar. Confira o e-mail e a senha.'); return; }
    const { error: markError } = await db.rpc('mark_current_user_password_set');
    if (markError) { showError('formError', 'Não foi possível confirmar o estado da sua conta. Tente novamente.'); return; }
    if (await showCurrentSession()) await acceptInvitationIfReady();
  } catch (error) { showError('formError', error.message || 'Não foi possível validar o convite.'); }
  finally { busy(false); }
};

$('forgotBtn').onclick = async () => {
  clearErrors();
  const email = normalizeEmail($('loginEmail').value);
  if (!email) { showError('formError', 'Informe seu e-mail.'); return; }
  busy(true);
  try {
    if (!await requireInvitedEmail(email)) return;
    const next = `accept-invite.html?token=${encodeURIComponent(token)}`;
    const resetUrl = new URL(`reset-password.html?next=${encodeURIComponent(next)}`, location.href).href;
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: resetUrl });
    if (error) throw error;
    $('recovery').classList.remove('hidden');
  } catch (error) { showError('formError', error.message || 'Não foi possível solicitar a recuperação.'); }
  finally { busy(false); }
};

$('continueBtn').onclick = async () => {
  clearErrors(); busy(true);
  try { await acceptInvitationIfReady(); }
  catch { showError('sessionError', 'Não foi possível aceitar o convite agora. Confira sua conexão e tente novamente.'); }
  finally { busy(false); }
};
$('retryStatusBtn').onclick = async () => {
  clearErrors(); busy(true);
  try { await acceptInvitationIfReady(); }
  catch { showError('sessionError', 'Não foi possível consultar sua conta agora. Confira sua conexão e tente novamente.'); }
  finally { busy(false); }
};

$('onboardingWhatsApp').addEventListener('input', syncOnboardingSubmit);
$('onboardingUpdates').addEventListener('change', syncOnboardingSubmit);
syncOnboardingSubmit();

$('onboardingForm').onsubmit = async event => {
  event.preventDefault(); clearErrors(); busy(true);
  try {
    // O estado já foi confirmado ao abrir o formulário. Reconsultá-lo aqui
    // fazia uma falha temporária de rede esconder o formulário e perder a tentativa.
    const state = currentOnboardingState;
    if (state === 'unknown') { showError('sessionError', 'Não foi possível confirmar o estado da sua conta. Tente novamente.'); return; }
    if (state === 'ready') { await acceptInvitation(); return; }
    const needsName = state === 'needs_both' || state === 'needs_name';
    const needsPassword = state === 'needs_both' || state === 'needs_password';
    const name = $('onboardingName').value.trim();
    if (needsName && !validName(name)) { showError('sessionError', 'Informe um nome completo válido.'); return; }
    if (needsPassword && $('onboardingPassword').value.length < 8) {
      showError('sessionError', 'A senha precisa ter pelo menos 8 caracteres.'); return;
    }
    if (needsPassword && $('onboardingPassword').value !== $('onboardingPasswordConfirm').value) {
      showError('sessionError', 'As duas senhas precisam ser iguais.'); return;
    }
    const phoneInput = $('onboardingWhatsApp').value.trim();
    const phone = normalizeWhatsApp(phoneInput);
    if (!phone) { showError('sessionError', 'Informe um WhatsApp válido com DDD.'); return; }
    if (!$('onboardingUpdates').checked) { showError('sessionError', 'Autorize o recebimento de novidades para concluir o cadastro.'); return; }
    const { data: authData, error: sessionError } = await db.auth.getUser();
    const user = authData?.user;
    if (sessionError || !user) { showError('sessionError', 'Sua sessão expirou. Abra novamente o link mais recente do convite.'); return; }
    if (!user.email_confirmed_at) { showError('sessionError', 'Confirme seu e-mail pelo link mais recente antes de concluir o cadastro.'); return; }
    if (!await emailMatchesInvitation(user.email)) { showError('sessionError', 'Esta conta não corresponde ao e-mail convidado.'); return; }
    const { error: preferencesError } = await db.from('platform_communication_preferences').upsert({
      user_id: user.id,
      whatsapp_e164: phone,
      email_updates: true,
      whatsapp_updates: true
    }, { onConflict: 'user_id' });
    if (preferencesError) { showError('sessionError', 'Não foi possível salvar o WhatsApp e a autorização. Tente novamente.'); return; }
    const update = {};
    if (needsPassword) update.password = $('onboardingPassword').value;
    if (needsName) update.data = { full_name: name };
    const { error: authError } = await db.auth.updateUser(update);
    if (authError) { showError('sessionError', authError.message); return; }
    if (needsPassword) {
      const { error: markError } = await db.rpc('mark_current_user_password_set');
      if (markError) { showError('sessionError', 'Não foi possível confirmar sua senha agora. Tente novamente.'); return; }
    }
    if (needsName) {
      const { error: profileError } = await db.from('profiles')
        .upsert({ id: user.id, full_name: name, email: user.email }, { onConflict: 'id' });
      if (profileError) { showError('sessionError', 'Não foi possível salvar seu nome. Tente novamente.'); return; }
    }
    // Cada gravação obrigatória retornou sucesso; uma leitura redundante neste
    // instante não pode impedir o aceite nem limpar os campos preenchidos.
    await acceptInvitation();
  } catch {
    showError('sessionError', 'Não foi possível concluir o cadastro agora. Confira sua conexão e tente novamente. Os dados que já tiverem sido salvos serão preservados.');
  } finally { busy(false); }
};

$('switchBtn').onclick = async () => {
  busy(true);
  try { await db.auth.signOut(); showAuth(); }
  finally { busy(false); }
};

boot().catch(() => showError('fatal', 'Não foi possível abrir este convite agora. Tente novamente.'));
