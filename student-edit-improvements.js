document.addEventListener('DOMContentLoaded', () => {
  const welcome = document.createElement('p');
  welcome.id = 'welcomeGreeting';
  welcome.className = 'welcome-greeting';
  const greetingForCurrentTime = () => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  };
  const renderGreeting = name => {
    welcome.replaceChildren();
    const salutation = document.createElement('span');
    salutation.className = 'welcome-salutation';
    salutation.textContent = `${greetingForCurrentTime()},`;
    welcome.appendChild(salutation);
    if (name) {
      const person = document.createElement('span');
      person.className = 'welcome-person';
      person.textContent = ` ${name}!`;
      welcome.appendChild(person);
    }
  };
  renderGreeting('');
  const pageTitle = document.getElementById('pageTitle');
  const syncTitleSparkle = () => pageTitle?.classList.toggle('carometro-title', pageTitle.textContent.trim() === 'CARÔMETRO');
  if (pageTitle) {
    syncTitleSparkle();
    new MutationObserver(syncTitleSparkle).observe(pageTitle, { childList:true, characterData:true, subtree:true });
  }
  document.querySelector('.top > div').prepend(welcome);
  const showWelcomeGreeting = async () => {
    const { data: { user: signedInUser } } = await db.auth.getUser();
    if (!signedInUser) return;
    const { data: userProfile } = await db.from('profiles').select('full_name').eq('id', signedInUser.id).maybeSingle();
    const fullName = userProfile?.full_name?.trim() || signedInUser.user_metadata?.full_name?.trim() || signedInUser.email?.split('@')[0] || '';
    renderGreeting(fullName);
  };
  showWelcomeGreeting();
  document.addEventListener('carometro:profiles-changed', showWelcomeGreeting);
  new MutationObserver(() => {
    if (!document.getElementById('app').classList.contains('hidden')) showWelcomeGreeting();
  }).observe(document.getElementById('app'), { attributes:true, attributeFilter:['class'] });
  const legacySignOut = document.getElementById('signOut');
  legacySignOut.classList.add('hidden');
  const profileButton = document.createElement('button');
  profileButton.id = 'profileNav';
  profileButton.type = 'button';
  profileButton.innerHTML = '<span class="profile-nav-desktop">◉ &nbsp; Meu Perfil</span><span class="profile-nav-mobile"><span class="profile-nav-avatar"><span></span></span><span>Meu Perfil</span></span>';
  document.querySelector('.nav').appendChild(profileButton);
  const profileDrawer = document.createElement('aside');
  profileDrawer.id = 'profileDrawer';
  profileDrawer.className = 'profile-drawer';
  profileDrawer.innerHTML = `<div class="profile-drawer-head"><div><p class="eyebrow">Minha conta</p><h2>Meu Perfil</h2></div><button type="button" class="close" id="closeProfileDrawer" aria-label="Fechar">×</button></div><form id="profileForm" class="profile-form"><h3 class="profile-section-title">Dados do perfil</h3><p class="profile-section-description">Atualize seu nome, e-mail ou senha.</p><div class="profile-user"><div class="profile-user-mark" id="profileInitial">U</div><div><b id="profileCurrentName">Usuário</b><div class="meta" id="profileCurrentEmail"></div></div></div><div class="field"><label for="profileName">Nome</label><input id="profileName" autocomplete="name" required maxlength="100"></div><div class="field"><label for="profileEmail">E-mail</label><input id="profileEmail" type="email" autocomplete="email" required></div><div class="field"><label for="profilePassword">Nova senha</label><input id="profilePassword" type="password" autocomplete="new-password" minlength="8" placeholder="Deixe em branco para manter a atual"><div class="meta">Mínimo de 8 caracteres.</div></div><button class="btn primary full profile-save" type="submit">Salvar dados do perfil</button></form><div class="profile-drawer-footer"><span class="profile-footer-label">Sessão</span><button type="button" class="btn danger-outline full" id="profileSignOut">Sair da conta</button></div>`;
  profileButton.addEventListener('click', () => {
    document.getElementById('profileBackdrop')?.classList.remove('hidden');
    profileDrawer.classList.add('open');
  });
  profileDrawer.querySelector('#profilePassword').closest('.field').insertAdjacentHTML('beforebegin', '<div class="field"><label for="profileCurrentPassword">Senha atual</label><input id="profileCurrentPassword" type="password" autocomplete="current-password" placeholder="Informe para trocar a senha"></div>');
  profileDrawer.querySelector('.profile-user').insertAdjacentHTML('afterend', `<div class="profile-photo-actions"><input id="profilePhotoFile" type="file" accept="image/*" hidden><button id="profileChoosePhoto" class="btn secondary" type="button">Escolher foto</button><button id="profileOpenCamera" class="btn secondary" type="button">Usar câmera</button></div><div id="profileCameraPanel" class="profile-camera-panel hidden"><video id="profileCameraVideo" autoplay muted playsinline></video><div class="profile-photo-actions"><button id="profileCapturePhoto" class="btn primary" type="button">Tirar foto</button><button id="profileCancelCamera" class="btn secondary" type="button">Cancelar</button></div></div><p id="profilePhotoStatus" class="meta" role="status"></p>`);
  const profileBackdrop = document.createElement('div');
  profileBackdrop.id = 'profileBackdrop';
  profileBackdrop.className = 'profile-backdrop hidden';
  document.body.append(profileBackdrop, profileDrawer);
  let currentAvatarPath = null;
  let avatarRequest = 0;
  let profileCameraStream = null;
  const photoStatus = value => { document.getElementById('profilePhotoStatus').textContent = value; };
  const stopProfileCamera = () => {
    profileCameraStream?.getTracks().forEach(track => track.stop());
    profileCameraStream = null;
    document.getElementById('profileCameraVideo').srcObject = null;
    document.getElementById('profileCameraPanel').classList.add('hidden');
  };
  const renderProfilePhoto = (path, name) => {
    const mark = document.getElementById('profileInitial');
    const navAvatar = profileButton.querySelector('.profile-nav-avatar');
    mark.replaceChildren();
    navAvatar?.querySelector('img')?.remove();
    navAvatar?.classList.toggle('has-photo',!!path);
    if (path) {
      const url = db.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
      const image = document.createElement('img'); image.src = url; image.alt = 'Foto do perfil';
      mark.appendChild(image);
      const navImage = image.cloneNode(); navImage.alt = '';
      navAvatar?.appendChild(navImage);
    } else mark.textContent = (name || 'U').trim().charAt(0).toUpperCase();
  };
  const refreshProfilePhoto = async () => {
    const request = ++avatarRequest;
    const {data:{user}} = await db.auth.getUser();
    if (!user) return;
    const {data:profile} = await db.from('profiles').select('avatar_path,full_name').eq('id',user.id).maybeSingle();
    if (request !== avatarRequest) return;
    currentAvatarPath = profile?.avatar_path || null;
    renderProfilePhoto(currentAvatarPath,profile?.full_name || user.email);
  };
  refreshProfilePhoto();
  const saveProfilePhoto = async blob => {
    if (!blob || blob.size > 2097152) { photoStatus('A foto deve ter até 2 MB.'); return; }
    const { data:{user} } = await db.auth.getUser();
    if (!user) { photoStatus('Entre novamente na sua conta para salvar a foto.'); return; }
    const buttons = ['profileChoosePhoto','profileOpenCamera','profileCapturePhoto'].map(id => document.getElementById(id));
    buttons.forEach(button => { button.disabled = true; });
    photoStatus('Salvando foto...');
    const path = `${user.id}/${crypto.randomUUID()}.jpg`;
    try {
      const {error:uploadError} = await db.storage.from('profile-photos').upload(path,blob,{contentType:'image/jpeg',upsert:false});
      if (uploadError) throw uploadError;
      const {data, error:profileError} = await db.from('profiles').update({avatar_path:path}).eq('id',user.id).select('avatar_path').maybeSingle();
      if (profileError || !data) {
        await db.storage.from('profile-photos').remove([path]);
        throw profileError || new Error('Não foi possível atualizar o perfil.');
      }
      const oldPath = currentAvatarPath;
      avatarRequest++;
      currentAvatarPath = path;
      renderProfilePhoto(path,document.getElementById('profileCurrentName').textContent);
      if (oldPath) db.storage.from('profile-photos').remove([oldPath]).catch(() => {});
      photoStatus('Foto salva no seu perfil e disponível para a Tutoria.');
      document.dispatchEvent(new CustomEvent('carometro:profile-photo-changed',{detail:{path}}));
    } catch(error) { photoStatus(error.message || 'Não foi possível salvar a foto.'); }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  };
  const processProfilePhoto = file => {
    if (!file || !file.type.startsWith('image/')) { photoStatus('Escolha uma imagem.'); return; }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1,1000 / Math.max(image.naturalWidth,image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      canvas.toBlob(saveProfilePhoto,'image/jpeg',0.84);
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); photoStatus('Não foi possível abrir esta imagem.'); };
    image.src = objectUrl;
  };
  document.getElementById('profileChoosePhoto').onclick = () => document.getElementById('profilePhotoFile').click();
  document.getElementById('profilePhotoFile').onchange = event => {
    processProfilePhoto(event.target.files?.[0]); event.target.value = '';
  };
  document.getElementById('profileOpenCamera').onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { photoStatus('A câmera não está disponível neste aparelho. Use “Escolher foto”.'); return; }
    try {
      profileCameraStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
      document.getElementById('profileCameraVideo').srcObject = profileCameraStream;
      document.getElementById('profileCameraPanel').classList.remove('hidden');
      photoStatus('Posicione o rosto e clique em “Tirar foto”.');
    } catch { photoStatus('Não foi possível abrir a câmera. Confira a permissão do navegador.'); }
  };
  document.getElementById('profileCapturePhoto').onclick = () => {
    const video = document.getElementById('profileCameraVideo');
    if (!video.videoWidth) { photoStatus('Aguarde a câmera carregar.'); return; }
    const scale = Math.min(1,1000 / Math.max(video.videoWidth,video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    stopProfileCamera();
    canvas.toBlob(saveProfilePhoto,'image/jpeg',0.84);
  };
  document.getElementById('profileCancelCamera').onclick = stopProfileCamera;
  const closeProfileDrawer = () => {
    stopProfileCamera();
    profileDrawer.classList.remove('open');
    profileBackdrop.classList.add('hidden');
  };
  const openProfileDrawer = async () => {
    profileBackdrop.classList.remove('hidden');
    profileDrawer.classList.add('open');
    let signedInUser, currentProfile;
    try {
      ({data:{user:signedInUser}} = await db.auth.getUser());
      if (!signedInUser) { photoStatus('Sessão encerrada. Entre novamente.'); return; }
      const result = await db.from('profiles').select('full_name,email,avatar_path').eq('id', signedInUser.id).maybeSingle();
      currentProfile = result.data;
      if (result.error) photoStatus('Não foi possível carregar a foto do perfil agora.');
    } catch { photoStatus('Não foi possível carregar os dados do perfil agora.'); return; }
    const fullName = currentProfile?.full_name?.trim() || signedInUser.user_metadata?.full_name?.trim() || signedInUser.email?.split('@')[0] || '';
    const currentEmail = signedInUser.email || currentProfile?.email || '';
    document.getElementById('profileName').value = fullName;
    document.getElementById('profileEmail').value = currentEmail;
    document.getElementById('profileCurrentPassword').value = '';
    document.getElementById('profilePassword').value = '';
    document.getElementById('profileCurrentName').textContent = fullName || 'Usuário';
    document.getElementById('profileCurrentEmail').textContent = currentEmail;
    currentAvatarPath = currentProfile?.avatar_path || null;
    renderProfilePhoto(currentAvatarPath,fullName || currentEmail);
    if (currentProfile) photoStatus('');
  };
  profileButton.onclick = openProfileDrawer;
  document.getElementById('closeProfileDrawer').onclick = closeProfileDrawer;
  profileBackdrop.onclick = closeProfileDrawer;
  legacySignOut.addEventListener('click', closeProfileDrawer);
  document.getElementById('profileSignOut').onclick = () => { closeProfileDrawer(); legacySignOut.click(); };
  document.getElementById('profileForm').onsubmit = async event => {
    event.preventDefault();
    const name = document.getElementById('profileName').value.trim();
    const email = document.getElementById('profileEmail').value.trim();
    const currentPassword = document.getElementById('profileCurrentPassword').value;
    const password = document.getElementById('profilePassword').value;
    const { data: { user: signedInUser } } = await db.auth.getUser();
    if (!signedInUser || !name || !email) return;
    const update = { data: { full_name: name } };
    if (email !== signedInUser.email) update.email = email;
    if (password) {
      if (password.length < 8) { toast('A nova senha precisa ter pelo menos 8 caracteres.'); return; }
      if (!currentPassword) { toast('Informe sua senha atual para definir uma nova senha.'); return; }
      const { error: currentPasswordError } = await db.auth.signInWithPassword({ email: signedInUser.email, password: currentPassword });
      if (currentPasswordError) { toast('A senha atual informada não está correta.'); return; }
      update.password = password;
    }
    const { error } = await db.auth.updateUser(update);
    if (error) { toast(error.message); return; }
    // updateUser com senha nova bem-sucedido é prova real de senha própria.
    // Melhor esforço: só quando a troca de senha realmente aconteceu nesta
    // submissão (não em toda edição de perfil), e uma falha aqui nunca deve
    // impedir a pessoa de continuar usando o Carômetro normalmente.
    if (update.password) db.rpc('mark_current_user_password_set').catch(() => {});
    const { error: profileError } = await db.from('profiles').upsert({ id: signedInUser.id, full_name: name, email: signedInUser.email }, { onConflict: 'id' });
    if (profileError) { toast(profileError.message); return; }
    welcome.textContent = formatGreeting(name);
    renderProfilePhoto(currentAvatarPath,name);
    closeProfileDrawer();
    toast(email !== signedInUser.email ? 'Alterações salvas. Confirme o novo e-mail pela mensagem recebida.' : 'Alterações salvas.');
  };
  // profiles.email só pode ser gravado com o e-mail que já está confirmado
  // na sessão (a RLS de profiles exige isso), então o upsert acima sempre
  // grava o e-mail antigo enquanto a troca está pendente de confirmação.
  // Sincroniza só essa coluna, isolado de showApp()/load()/profile(), para
  // não recarregar a lista de alunos, Realtime ou notificações à toa.
  // SIGNED_IN/USER_UPDATED cobrem a confirmação processada nesta mesma
  // aba. TOKEN_REFRESHED foi deliberadamente deixado de fora: não há como
  // confirmar, sem testar ao vivo, que a renovação de token de uma sessão
  // antiga realmente traz o e-mail já atualizado — e o caso de confirmação
  // em outra aba/dispositivo já fica coberto por lá mesmo, pelo bootstrap
  // de DOMContentLoaded (getSession() -> showApp() -> profile()) rodando
  // naquele outro lugar. Callback fica síncrono (nunca async/await direto
  // nele) e a chamada é adiada com setTimeout(...,0), conforme a prática
  // recomendada pelo Supabase para trabalho assíncrono dentro de
  // onAuthStateChange; o erro retornado pelo PostgREST é tratado, nunca
  // vira uma Promise rejeitada silenciosa.
  db.auth.onAuthStateChange((event, session) => {
    if (!['SIGNED_IN', 'USER_UPDATED'].includes(event)) return;
    const signedInUser = session?.user;
    if (!signedInUser?.email) return;
    setTimeout(refreshProfilePhoto,0);
    setTimeout(() => {
      db.from('profiles').update({ email: signedInUser.email }).eq('id', signedInUser.id)
        .then(({ error }) => { if (error) console.error('Não foi possível sincronizar profiles.email:', error.message); });
    }, 0);
  });
  const form = document.getElementById('studentForm');
  const photoInput = document.getElementById('photoFile');
  photoInput.closest('.photo').querySelector('label').textContent = 'Foto do aluno';
  const fallbackObservations = [
    { value: '', label: 'Nenhum' }
  ];
  let observations = [...fallbackObservations];
  let observationOptionsLoaded = false;
  let observationOptionsSchoolId = null;
  let observationOptionsRequest = 0;
  let observationOptionsPending = null;
  let observationOptionsError = '';
  let pinnedObservationLabels = new Set();
  let topPriorityObservationLabels = new Set();
  const observationDisplayLabel = value => String(value || '')
    .replace(/\s*[⭐🌟]\uFE0F?\s*$/u, '')
    .trim();
  const normalizeObservation = value => {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return normalizeObservation(parsed[0]);
    } catch {}
    return ({
      'Laudo': 'Tem Laudo',
      'Dificuldade grave': 'Sem Laudo (Dificuldade Grave)',
      'Dificuldade leve': 'Sem Laudo (Dificuldade Leve)',
      'Sim': 'Tem Laudo',
      'Não': ''
    }[value] || value || '');
  };
  const decodeObservationValues = value => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(normalizeObservation).filter(Boolean);
    } catch {}
    return [normalizeObservation(value)].filter(Boolean);
  };
  window.studentTopPriorityObservations = value => decodeObservationValues(value).filter(label => topPriorityObservationLabels.has(label));
  window.studentHasTopPriorityObservation = value => window.studentTopPriorityObservations(value).length > 0;
  // Mantém compatibilidade com o painel de Tutoria enquanto a regra deixa de
  // depender dos nomes "Líder" e "Representante" e passa a ser configurável.
  window.studentLeadershipObservations = window.studentTopPriorityObservations;
  window.studentHasLeadershipObservation = window.studentHasTopPriorityObservation;
  const studentSortName = value => String(value || '').replace(/^\s*\d+\s*(?:[.\-)–—:]\s*)?/, '').trim();
  window.compareStudentsForList = (left,right) => {
    const topLeft = window.studentHasTopPriorityObservation(left?.report);
    const topRight = window.studentHasTopPriorityObservation(right?.report);
    if (topLeft !== topRight) return topLeft ? -1 : 1;
    return studentSortName(left?.name).localeCompare(studentSortName(right?.name), 'pt-BR', { numeric:true, sensitivity:'base' });
  };
  const encodeObservationValues = values => values.length ? JSON.stringify(values) : '';
  const decodeObservations = value => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(normalizeObservation).filter(Boolean);
    } catch {}
    return [normalizeObservation(value)].filter(Boolean);
  };
  const normalizeLaudoText = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const negativeLaudoWords = /\b(sem|nao|nem|nenhum|nenhuma|ausencia|ausente|inexistente|negativo|negativa|negado|negada|falta|faltando|isento|isenta|dispensado|dispensada|aguardando|pendente)\b/;
  const observationIndicatesLaudo = value => {
    const normalized = normalizeLaudoText(value);
    return /\blaudo\b/.test(normalized) && !negativeLaudoWords.test(normalized);
  };
  const positiveLaudoObservations = value => decodeObservationValues(value).filter(observationIndicatesLaudo);
  window.studentHasPositiveLaudo = value => positiveLaudoObservations(value).length > 0;
  window.positiveLaudoObservations = positiveLaudoObservations;
  window.decodeObservationValues = decodeObservationValues;
  const renderSpecialStudentLabels = (subtitle, student) => {
    const values = decodeObservationValues(student?.report);
    // Todas as observações — inclusive laudos e Representante de turma —
    // obedecem à opção "Fixar" configurada pela escola. Ocorrência não
    // passa por este fluxo: occurrence-management.js mantém sua etiqueta
    // automática enquanto existir ao menos uma ocorrência para o aluno.
    const pinnedLabels = values.filter(value => pinnedObservationLabels.has(value));
    subtitle.replaceChildren();
    subtitle.classList.remove('student-laudo-label');
    pinnedLabels.forEach(text => {
      if (subtitle.childNodes.length) subtitle.appendChild(document.createElement('br'));
      const pinned = document.createElement('span');
      pinned.className = 'pinned-label';
      pinned.textContent = observationDisplayLabel(text);
      subtitle.appendChild(pinned);
    });
    subtitle.classList.toggle('hidden', !pinnedLabels.length);
  };
  window.studentPinnedLabels = student => decodeObservationValues(student?.report)
    .filter(value => pinnedObservationLabels.has(value))
    .map(observationDisplayLabel);
  const syncStudentCardLaudoLabels = () => {
    document.querySelectorAll('#list .student').forEach(card => {
      const studentId = card.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      const student = students.find(item => item.id === studentId);
      const subtitle = card.querySelector(':scope > div:nth-child(2) > .meta');
      if (!student || !subtitle) return;
      renderSpecialStudentLabels(subtitle, student);
    });
  };
  // O card "Com laudo" do topo foi removido (redundante com o filtro rápido
  // "Com laudo" da barra de busca); esta função só existia para mantê-lo
  // atualizado.
  new MutationObserver(() => {
    syncStudentCardLaudoLabels();
  }).observe(document.getElementById('list'), { childList:true });
  const configureObservationField = id => {
    const select = document.getElementById(id);
    if (!select) return;
    select.closest('.field').querySelector('label').textContent = 'Observações do aluno';
    select.innerHTML = observations.map(option => `<option value="${option.value}">${observationDisplayLabel(option.label)}</option>`).join('');
  };
  configureObservationField('report');
  const reportField = document.getElementById('report').closest('.field');
  reportField.classList.add('student-observations-field');
  const manageObservations = document.createElement('button');
  manageObservations.id = 'observationsNav';
  manageObservations.type = 'button';
  manageObservations.className = 'hidden';
  manageObservations.textContent = 'Gerenciar observações';
  const sideNav = document.querySelector('.nav');
  sideNav?.insertBefore(manageObservations, document.getElementById('profileNav') || null);
  const syncObservationsNavigation = () => {
    const canManageObservationOptions = permission.role === 'admin' || ((!!permission.is_coordinator || !!permission.is_secretary) && !!permission.can_manage_observation_options);
    manageObservations.classList.toggle('hidden', !canManageObservationOptions);
  };
  document.addEventListener('carometro:permission-refresh', syncObservationsNavigation);
  new MutationObserver(syncObservationsNavigation).observe(document.getElementById('app'), { attributes:true, attributeFilter:['class'] });
  setTimeout(syncObservationsNavigation, 0);
  const observationManager = document.createElement('div');
  observationManager.className = 'photo-picker observation-manager-overlay hidden';
  observationManager.innerHTML = '<form class="photo-picker-card observation-manager" id="observationManagerForm"><div class="observation-manager-head"><div><b>Gerenciar observações</b><span>Adicione opções que ficarão disponíveis para usuários autorizados.</span></div><button type="button" class="close observation-manager-close" id="closeObservationManager" aria-label="Fechar">×</button></div><div class="observation-name-field"><label for="newObservation">Nome da etiqueta</label><input id="newObservation" maxlength="80" required placeholder="Ex.: Excelente aluno"></div><div class="observation-behavior"><span class="observation-behavior-title">Comportamento da etiqueta</span><div class="observation-toggle-grid"><label class="pin-observation-toggle"><input id="newObservationPinned" type="checkbox"> <span><b>Fixar no card</b><small>Mostra a etiqueta abaixo do nome do aluno.</small></span></label><label class="top-observation-toggle"><input id="newObservationTopPriority" type="checkbox"> <span><b>Topo das listas</b><small>Prioriza o aluno na turma, no turno e na lista geral.</small></span></label></div></div><button class="btn primary observation-add-button">Adicionar observação</button><div id="customObservationList" class="custom-observation-list"></div></form>';
  document.body.appendChild(observationManager);
  const escapeHtml = value => { const element = document.createElement('div'); element.textContent = value; return element.innerHTML; };
  const observationChoices = document.createElement('div');
  observationChoices.className = 'observation-choices';
  const clearObservations = document.createElement('button');
  clearObservations.type = 'button';
  clearObservations.className = 'link clear-observations hidden';
  clearObservations.textContent = 'Remover todas as observações';
  reportField.append(observationChoices, clearObservations);
  document.getElementById('report').classList.add('observation-select-hidden');
  const renderObservationChoices = (selected = []) => {
    const selectedValues = new Set(selected);
    observationChoices.innerHTML = observations.filter(option => option.value).map(option => `<label class="observation-choice"><input type="checkbox" value="${escapeHtml(option.value)}" ${selectedValues.has(option.value) ? 'checked' : ''}> <span>${escapeHtml(observationDisplayLabel(option.label))}</span></label>`).join('');
  };
  const selectedObservationValues = () => [...observationChoices.querySelectorAll('input:checked')].map(input => input.value);
  renderObservationChoices();
  const renderCustomObservations = () => {
    if (observationOptionsError) {
      document.getElementById('customObservationList').innerHTML = `<div class="meta" role="alert">${escapeHtml(observationOptionsError)}</div>`;
      return;
    }
    const managed = observations.filter(option => option.value && option.id);
    document.getElementById('customObservationList').innerHTML = managed.length
      ? `<b>Opções cadastradas</b>${managed.map(option => `<div class="custom-observation-item"><span>${escapeHtml(observationDisplayLabel(option.label))}</span><label class="custom-pin-toggle"><input type="checkbox" data-pin-id="${option.id}" ${option.isPinned ? 'checked' : ''}> Fixar</label><label class="custom-top-toggle"><input type="checkbox" data-top-id="${option.id}" ${option.isTopPriority ? 'checked' : ''}> Topo</label><button type="button" class="delete-custom-observation" data-id="${option.id}">Excluir</button></div>`).join('')}`
      : '<div class="meta">Nenhuma observação cadastrada.</div>';
  };
  const resetObservationOptions = schoolId => {
    observationOptionsRequest++;
    observationOptionsSchoolId = schoolId;
    observationOptionsLoaded = false;
    observationOptionsPending = null;
    observationOptionsError = '';
    observations = [...fallbackObservations];
    pinnedObservationLabels = new Set();
    topPriorityObservationLabels = new Set();
    renderObservationChoices();
    renderCustomObservations();
  };
  async function loadObservationOptions({ force = false } = {}) {
    const schoolId = window.getActiveSchoolId?.() || null;
    if (schoolId !== observationOptionsSchoolId) resetObservationOptions(schoolId);
    // Ausência de contexto não é um catálogo vazio carregado com sucesso.
    if (!schoolId) return false;
    if (!force && observationOptionsPending) return observationOptionsPending;
    if (!force && observationOptionsLoaded) return true;
    const requestId = ++observationOptionsRequest;
    observationOptionsLoaded = false;
    observationOptionsError = '';
    const isCurrent = () => requestId === observationOptionsRequest && schoolId === window.getActiveSchoolId?.();
    const pending = (async () => {
      let result;
      try {
        result = await db.from('observation_options').select('id,label,is_pinned,is_top_priority')
          .order('display_order').order('created_at').eq('school_id', schoolId);
      } catch (error) { result = { error }; }
      // Uma resposta de outra escola ou anterior à atualização não pode substituir o catálogo.
      if (!isCurrent()) return false;
      const { data, error } = result;
      if (error) {
        observationOptionsError = 'Não foi possível carregar as observações. Feche e abra esta janela para tentar novamente.';
        renderCustomObservations();
        return false;
      }
      observations = [fallbackObservations[0], ...(data || []).map(item => ({ id: item.id, value: item.label, label: item.label, isPinned: item.is_pinned === true, isTopPriority:item.is_top_priority === true }))];
      pinnedObservationLabels = new Set(observations.filter(option => option.isPinned).map(option => option.value));
      topPriorityObservationLabels = new Set(observations.filter(option => option.isTopPriority).map(option => option.value));
      observationOptionsLoaded = true;
      const selected = selectedObservationValues();
      configureObservationField('report');
      renderObservationChoices(selected);
      renderCustomObservations();
      syncStudentCardLaudoLabels();
      document.querySelectorAll('#studentDetails .pill').forEach(paintObservation);
      // O contexto pode terminar de carregar depois da primeira renderização dos alunos.
      render();
      return true;
    })();
    observationOptionsPending = pending;
    try { return await pending; }
    finally { if (observationOptionsPending === pending) observationOptionsPending = null; }
  }
  document.addEventListener('carometro:observations-changed', async () => {
    await loadObservationOptions({ force:true });
  });
  document.addEventListener('carometro:school-context-ready', () => {
    const schoolId = window.getActiveSchoolId?.() || null;
    if (schoolId !== observationOptionsSchoolId) resetObservationOptions(schoolId);
    loadObservationOptions();
  });
  const observationColorClass = text => ({
    'Tem Laudo': 'observation-report',
    'Sem Laudo (Dificuldade Grave)': 'observation-severe',
    'Sem Laudo (Dificuldade Leve)': 'observation-light',
    'Não alfabetizado': 'observation-literacy'
  }[text] || `observation-custom-${[...text].reduce((total, char) => total + char.codePointAt(0), 0) % 5}`);
  const paintObservation = pill => {
      const text = pill.dataset.observationValue || pill.textContent.trim();
      pill.dataset.observationValue = text;
      pill.classList.remove('observation-report', 'observation-severe', 'observation-light', 'observation-literacy', 'observation-custom-0', 'observation-custom-1', 'observation-custom-2', 'observation-custom-3', 'observation-custom-4', 'observation-pinned');
      pill.classList.add(pinnedObservationLabels.has(text) ? 'observation-pinned' : observationColorClass(text));
      pill.textContent = observationDisplayLabel(text);
  };
  const ensureStudentEditActions = () => {
    document.querySelectorAll('#list .student').forEach(card => {
      const match = card.getAttribute('onclick')?.match(/showStudentDetails\('([^']+)'\)/);
      if (!match) return;
      const student = students.find(item => item.id === match[1]);
      const advancedStaff = !!permission.is_coordinator || !!permission.is_secretary;
      const canEditStudent = permission.role === 'admin' || (!advancedStaff && (!!permission.can_edit_students || !!permission.can_edit_guardian_contact)) || (advancedStaff && (permission.can_edit_all || permission.can_edit_photo || permission.can_edit_name || permission.can_edit_class || permission.can_edit_report || permission.can_edit_guardian_contact));
      if (!canEditStudent) return;
      let actions = card.querySelector('.actions-small');
      if (!actions) {
        const placeholder = card.lastElementChild;
        actions = placeholder?.tagName === 'DIV' && !placeholder.textContent.trim() ? placeholder : document.createElement('div');
        actions.className = 'actions-small';
        if (!actions.parentElement) card.appendChild(actions);
      }
      if (actions.querySelector('.edit')) return;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'edit';
      edit.textContent = 'Editar';
      edit.onclick = event => { event.stopPropagation(); window.editStudent(match[1]); };
      actions.appendChild(edit);
    });
  };
  const applyObservationColors = () => {
    document.querySelectorAll('#list .pill').forEach(pill => {
      if (pill.dataset.observationLabel === 'true') return;
      const studentCard = pill.closest('.student');
      if (studentCard) {
        const studentId = studentCard.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
        const student = students.find(item => item.id === studentId);
        const meta = studentCard.querySelector(':scope > div:nth-child(2) .meta');
        if (meta) renderSpecialStudentLabels(meta, student);
      }
      // A lista exibe abaixo do nome somente observações marcadas como
      // "Fixar". Todas continuam disponíveis no card de detalhes.
      const labelArea = pill.parentElement;
      if (labelArea) {
        labelArea.replaceChildren();
        // Mantém o espaço estrutural da coluna para que as ações fiquem
        // alinhadas exatamente como nas linhas sem observações selecionadas.
        labelArea.classList.remove('student-observation-labels', 'hidden');
      }
    });
    ensureStudentEditActions();
    document.querySelectorAll('#studentDetails .pill').forEach(paintObservation);
  };
  new MutationObserver(applyObservationColors).observe(document.getElementById('list'), { childList: true, subtree: true });
  const formatDetailObservations = () => {
    document.querySelectorAll('#studentDetails .detail-row').forEach(row => {
      const heading = row.querySelector('b');
      if (!heading || heading.textContent.trim() !== 'Informação' || row.dataset.formatted) return;
      const source = row.querySelector('.detail-observation-source');
      const raw = source?.textContent.trim() || '';
      const values = decodeObservations(raw);
      source?.remove();
      if (values.length) {
        const tags = document.createElement('div');
        tags.className = 'detail-observation-tags';
        values.forEach(value => { const tag = document.createElement('span'); tag.className = 'pill'; tag.textContent = value; paintObservation(tag); tags.appendChild(tag); });
        row.appendChild(tags);
      }
      row.dataset.formatted = 'true';
    });
  };
  new MutationObserver(formatDetailObservations).observe(document.getElementById('studentDetails'), { childList: true, subtree: true });
  const photoActions = document.createElement('div');
  photoActions.className = 'photo-source-actions';
  photoActions.innerHTML = '<button type="button" class="btn secondary" id="choosePhoto">Escolher da galeria</button><button type="button" class="btn secondary" id="takePhoto">Usar câmera</button>';
  const cameraInput = document.createElement('input');
  cameraInput.id = 'photoCamera';
  cameraInput.type = 'file';
  cameraInput.accept = 'image/*';
  cameraInput.capture = 'environment';
  cameraInput.className = 'photo-source-input';
  photoInput.before(photoActions);
  photoInput.after(cameraInput);
  const preview = document.getElementById('preview');
  const classSelect = document.getElementById('classId');
  const classField = classSelect.closest('.field');
  const guardianContactFields = document.getElementById('guardianContactFields');
  const guardianName = document.getElementById('guardianName');
  const guardianPhone = document.getElementById('guardianPhone');
  const guardianWhatsappNumber = value => {
    const digits = String(value || '').replace(/\D/g, '');
    if (/^[1-9][0-9]{9,10}$/.test(digits)) return `55${digits}`;
    if (/^55[1-9][0-9]{9,10}$/.test(digits)) return digits;
    return '';
  };
  window.guardianWhatsappNumber = guardianWhatsappNumber;
  const studentRegistration = document.getElementById('studentRegistration');
  classField.classList.add('move-target-class');
  const actions = form.querySelector('.actions');
  let pendingPhoto = null;
  let removePhoto = false;
  let activeCounselorRights = null;
  const can = key => {
    const advancedStaff = !!permission.is_coordinator || !!permission.is_secretary;
    if (permission.role === 'admin') return true;
    if (advancedStaff) return !!(permission.can_edit_all || permission[key]);
    if (key === 'can_edit_guardian_contact') return !!permission.can_edit_guardian_contact;
    return !!permission.can_edit_students;
  };
  const studentIdFromCard = card => card.getAttribute('onclick')?.match(/showStudentDetails\('([^']+)'\)/)?.[1];
  const setStudentPhoto = (studentId, url) => {
    document.querySelectorAll('#list .student').forEach(card => {
      if (studentIdFromCard(card) !== studentId) return;
      const avatar = card.querySelector('.avatar');
      if (avatar) avatar.innerHTML = `<img src="${url}" alt="">`;
    });
    if (detailStudentId === studentId) {
      const avatar = document.querySelector('#studentDetails .detail-head .avatar');
      if (avatar) avatar.innerHTML = `<img src="${url}" alt="">`;
    }
  };
  const photoUrlCache = new Map();
  const queuedPhotoIds = new Set();
  let photoBatchTimer = null;
  let photoBatchRunning = false;
  const cachedPhotoUrl = path => {
    const cached = photoUrlCache.get(path);
    if (!cached || cached.expiresAt <= Date.now()) {
      if (cached) photoUrlCache.delete(path);
      return '';
    }
    return cached.url;
  };
  const flushPhotoBatch = async () => {
    if (photoBatchRunning) return;
    photoBatchTimer = null;
    const batch = [...queuedPhotoIds]
      .map(id => students.find(student => student.id === id))
      .filter(student => student?.photoPath && !student.photoUrl)
      .slice(0, 50);
    batch.forEach(student => queuedPhotoIds.delete(student.id));
    if (!batch.length) return;
    photoBatchRunning = true;
    try {
      const paths = [...new Set(batch.map(student => student.photoPath))];
      const { data } = await db.storage.from('student-photos').createSignedUrls(paths, 3600);
      const signedByPath = new Map((data || []).filter(item => item?.signedUrl).map(item => [item.path, item.signedUrl]));
      const expiresAt = Date.now() + (55 * 60 * 1000);
      batch.forEach(student => {
        student.loadingPhoto = false;
        const signedUrl = signedByPath.get(student.photoPath);
        if (!signedUrl) return;
        photoUrlCache.set(student.photoPath, { url:signedUrl, expiresAt });
        student.photoUrl = signedUrl;
        setStudentPhoto(student.id, signedUrl);
      });
    } finally {
      batch.forEach(student => { student.loadingPhoto = false; });
      photoBatchRunning = false;
      if (queuedPhotoIds.size) photoBatchTimer = setTimeout(flushPhotoBatch, 20);
    }
  };
  const loadStudentPhoto = student => {
    if (!student?.photoPath || student.photoUrl || student.loadingPhoto) return;
    const cachedUrl = cachedPhotoUrl(student.photoPath);
    if (cachedUrl) {
      student.photoUrl = cachedUrl;
      setStudentPhoto(student.id, cachedUrl);
      return;
    }
    student.loadingPhoto = true;
    queuedPhotoIds.add(student.id);
    if (!photoBatchTimer && !photoBatchRunning) photoBatchTimer = setTimeout(flushPhotoBatch, 20);
  };
  let visiblePhotoObserver = null;
  const PHOTO_VISIBILITY_MARGIN = 180;
  // O IntersectionObserver só garante entrega no próximo ciclo de composição
  // da página; em sessões novas isso pode nunca chegar sem um scroll/layout
  // subsequente. Por isso, além de observar (para o carregamento progressivo
  // ao rolar), cada card já visível nesta renderização é carregado aqui de
  // imediato — loadStudentPhoto já é seguro contra duplicidade (guarda por
  // photoUrl/loadingPhoto), então isso nunca dispara uma segunda chamada
  // para quem já está carregado, em cache ou em processamento.
  //
  // A primeira renderização pode acontecer com #app ainda oculto (display:
  // none) por trás da cortina de carregamento — nesse estado, TODO elemento
  // reporta getBoundingClientRect() zerado, o que faria esta checagem
  // considerar erroneamente todos os cards como visíveis. offsetParent
  // volta null exatamente nesse caso (ancestral display:none), então a
  // checagem é adiada em vez de confiar numa geometria que não é real.
  const isCardNearViewport = card => {
    if (card.offsetParent === null) return false;
    const rect = card.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    return rect.bottom >= -PHOTO_VISIBILITY_MARGIN && rect.top <= viewportHeight + PHOTO_VISIBILITY_MARGIN;
  };
  const observeVisiblePhotos = () => {
    const cards = document.querySelectorAll('#list .student');
    if (!('IntersectionObserver' in window)) {
      cards.forEach(card => loadStudentPhoto(students.find(student => student.id === studentIdFromCard(card))));
      return;
    }
    if (visiblePhotoObserver) visiblePhotoObserver.disconnect();
    visiblePhotoObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      visiblePhotoObserver.unobserve(entry.target);
      loadStudentPhoto(students.find(student => student.id === studentIdFromCard(entry.target)));
    }), { rootMargin: `${PHOTO_VISIBILITY_MARGIN}px 0px` });
    cards.forEach(card => {
      visiblePhotoObserver.observe(card);
      if (isCardNearViewport(card)) {
        visiblePhotoObserver.unobserve(card);
        loadStudentPhoto(students.find(student => student.id === studentIdFromCard(card)));
      }
    });
  };
  new MutationObserver(observeVisiblePhotos).observe(document.getElementById('list'), { childList: true });
  // Se a primeira renderização ocorreu com #app oculto, a checagem acima foi
  // adiada para todos os cards (offsetParent null). Assim que #app for
  // revelado (fim do boot), reavalia a visibilidade real uma única vez —
  // sem isso, quem já estava fora da tela na primeira passagem só seria
  // carregado ao rolar, reproduzindo o problema original.
  const appElement = document.getElementById('app');
  if (appElement) {
    let wasAppHidden = appElement.classList.contains('hidden');
    new MutationObserver(() => {
      const isHidden = appElement.classList.contains('hidden');
      if (wasAppHidden && !isHidden) observeVisiblePhotos();
      wasAppHidden = isHidden;
    }).observe(appElement, { attributes: true, attributeFilter: ['class'] });
  }
  let latestLoadRequest = 0;
  let schoolHistory = { userId:null, schoolId:null, students:[], classes:[] };
  let initialDataLoadPending = false;
  const initialDataStatus = document.createElement('div');
  initialDataStatus.id = 'initialDataStatus';
  initialDataStatus.className = 'empty';
  initialDataStatus.setAttribute('role', 'status');
  document.getElementById('list').after(initialDataStatus);
  const initialDataStyle = document.createElement('style');
  initialDataStyle.textContent = `
    #app:not(.initial-data-loading) #initialDataStatus { display:none; }
    #app.initial-data-loading #list { display:none !important; }
    #app.initial-data-loading #total, #app.initial-data-loading #classesCount { font-size:0; }
    #app.initial-data-loading #total::after, #app.initial-data-loading #classesCount::after { content:'…'; font-size:28px; }
  `;
  document.head.appendChild(initialDataStyle);
  const showInitialLoadingStatus = () => {
    if (!initialDataLoadPending) return;
    document.getElementById('app').classList.add('initial-data-loading');
    initialDataStatus.setAttribute('role', 'status');
    initialDataStatus.textContent = 'Carregando alunos e turmas…';
  };
  window.prepareCarometroInitialDataLoad = () => {
    ++latestLoadRequest;
    schoolHistory = { userId:null, schoolId:null, students:[], classes:[] };
    window.uniformStateByStudent = new Map();
    classes = [];
    students = [];
    detailStudentId = null;
    initialDataLoadPending = true;
    render();
    showInitialLoadingStatus();
  };
  const showInitialLoadError = () => {
    if (!initialDataLoadPending) return;
    initialDataStatus.setAttribute('role', 'alert');
    initialDataStatus.innerHTML = 'Não foi possível carregar alunos e turmas. <button type="button" class="btn secondary">Tentar novamente</button>';
    initialDataStatus.querySelector('button').onclick = () => { showInitialLoadingStatus(); window.load(); };
  };
  window.showCarometroInitialLoadError = showInitialLoadError;
  window.getSchoolHistoryData = () => schoolHistory.userId === user?.id && schoolHistory.schoolId === window.getActiveSchoolId?.()
    ? schoolHistory : { students:[], classes:[] };
  const fetchEveryStudent = async (fields, schoolId) => {
    const pageSize = 1000;
    const rows = [];
    if (!schoolId) return { data:[], error:null };
    for (let from = 0; ; from += pageSize) {
      // A API limita cada resposta a 1.000 linhas. A ordenação secundária
      // por id torna a paginação estável mesmo em cadastros feitos em lote.
      let query = db.from('students')
        .select(fields)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      query = query.eq('school_id', schoolId);
      const result = await query.range(from, from + pageSize - 1);
      if (result.error) return result;
      rows.push(...(result.data || []));
      if ((result.data || []).length < pageSize) return { data: rows, error: null };
    }
  };
  window.load = async () => {
    const requestId = ++latestLoadRequest;
    const userId = user?.id;
    const schoolId = window.getActiveSchoolId?.() || null;
    if (!schoolId || !userId) { schoolHistory = { userId:null, schoolId:null, students:[], classes:[] }; classes = []; students = []; initialDataLoadPending = false; document.getElementById('app').classList.remove('initial-data-loading'); render(); if (!window.deferCarometroBootEvent?.('carometro:data-loaded')) document.dispatchEvent(new CustomEvent('carometro:data-loaded')); return false; }
    // A lista precisa conhecer as opções fixadas antes de desenhar os cards.
    // Professores normalmente não abrem o gerenciador de observações, então
    // não podem depender dessa tela para carregar pinnedObservationLabels.
    await loadObservationOptions();
    if (requestId !== latestLoadRequest || userId !== user?.id || schoolId !== window.getActiveSchoolId?.()) return false;
    showInitialLoadingStatus();
    let classesQuery = db.from('classes').select('*').order('name');
    classesQuery = classesQuery.eq('school_id', schoolId);
    const [studentsResult, classesResult] = await Promise.all([
      fetchEveryStudent('*', schoolId),
      classesQuery
    ]);
    // Cadastros em lote disparam muitas atualizações ao mesmo tempo. Nunca
    // deixe uma resposta antiga substituir a lista mais recente na tela.
    if (requestId !== latestLoadRequest || userId !== user?.id || schoolId !== window.getActiveSchoolId?.()) return false;
    if (studentsResult.error || classesResult.error) { toast('Não foi possível atualizar os alunos e turmas. Tente novamente.'); showInitialLoadError(); return false; }
    const allClasses = classesResult.data || [];
    classes = allClasses.filter(item => !item.archived_at);
    const classNames = new Map(allClasses.map(item => [item.id, item.name]));
    // O estado de uniforme vem da mesma carga paginada dos alunos: isso evita
    // que alunos depois do milésimo fiquem sem contador ou etiqueta.
    const uniformStateById = new Map((studentsResult.data || []).map(item => [item.id, item]));
    window.uniformStateByStudent = uniformStateById;
    const allStudents = (studentsResult.data || []).map(item => ({
      id: item.id,
      enrollmentStatus: item.enrollment_status || 'active',
      name: item.full_name,
      classId: item.class_id,
      className: classNames.get(item.class_id) || item.class_name,
      report: item.has_report === 'Sim' ? 'Laudo' : item.has_report === 'Não' ? '' : item.has_report,
      guardianName: item.guardian_name || '',
      guardianPhone: item.guardian_phone || '',
      registrationNumber: item.registration_number || '',
      photoPath: item.photo_path,
      uniform_received: uniformStateById.get(item.id)?.uniform_received ?? item.uniform_received,
      shoes_received: uniformStateById.get(item.id)?.shoes_received ?? item.shoes_received,
      material_received: uniformStateById.get(item.id)?.material_received ?? item.material_received,
      uniform_size: item.uniform_size,
      shoe_size: item.shoe_size,
      uniform_received_at: item.uniform_received_at,
      uniform_notes: item.uniform_notes,
      uniform_pending: uniformStateById.get(item.id)?.uniform_pending ?? item.uniform_pending,
      photoUrl: cachedPhotoUrl(item.photo_path)
    }));
    schoolHistory = { userId, schoolId, students:allStudents, classes:allClasses };
    students = allStudents.filter(item => item.enrollmentStatus === 'active');
    initialDataLoadPending = false;
    document.getElementById('app').classList.remove('initial-data-loading');
    if (selectedClassId && !classes.some(item => item.id === selectedClassId)) selectedClassId = null;
    if (detailStudentId && !students.some(item => item.id === detailStudentId)) detailStudentId = null;
    render();
    // Ponto único de sincronização: recursos adicionais devem ouvir este
    // evento, sem substituir window.load nem iniciar uma carga concorrente.
    if (!window.deferCarometroBootEvent?.('carometro:data-loaded', { requestId }))
      document.dispatchEvent(new CustomEvent('carometro:data-loaded', { detail:{ requestId } }));
    return true;
  };

  const controls = document.createElement('div');
  controls.className = 'photo-controls hidden';
  controls.innerHTML = '<button type="button" class="btn secondary" id="changePhoto">Editar foto</button><button type="button" class="btn danger-outline" id="removePhoto">Excluir foto</button>';
  photoInput.closest('.photo').appendChild(controls);

  const photoPicker = document.createElement('div');
  photoPicker.className = 'photo-picker hidden';
  photoPicker.innerHTML = '<div class="photo-picker-card"><b>Editar foto</b><span>Como deseja adicionar a nova foto?</span><button type="button" class="btn primary" id="pickerCamera">Usar câmera</button><button type="button" class="btn secondary" id="pickerGallery">Escolher da galeria</button><button type="button" class="link" id="closePhotoPicker">Cancelar</button></div>';
  document.body.appendChild(photoPicker);

  const moveField = document.createElement('div');
  moveField.className = 'field span move-class hidden';
  moveField.innerHTML = '<label class="check"><input type="checkbox" id="moveStudent"> Deseja mudar o aluno de turma?</label><div class="meta">Marque esta opção somente se o aluno for transferido.</div>';
  classField.before(moveField);

  const style = document.createElement('style');
  style.textContent = `
    .photo-controls { display:flex; gap:8px; margin-top:10px; }
    .welcome-greeting { margin:0 0 8px; color:var(--blue); font-size:15px; font-weight:800; }
    .student-laudo-label { color:#b54708; font-weight:750; }
    .nav { display:flex; flex-direction:column; gap:4px; }
    #profileNav { margin:0; }
    .profile-nav-mobile { display:none; }
    .profile-backdrop { position:fixed; inset:0; z-index:39; background:#10182880; }
    .profile-drawer { position:fixed; z-index:40; top:0; right:0; width:min(420px,100%); height:100dvh; overflow-y:auto; display:flex; flex-direction:column; background:#fff; box-shadow:-18px 0 44px #10182833; transform:translateX(105%); transition:transform .24s ease; }
    .profile-drawer.open { transform:translateX(0); }
    .profile-drawer-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; padding:13px 20px 10px; border-bottom:1px solid var(--line); }
    .profile-drawer-head .eyebrow { margin:0 0 4px; }
    .profile-drawer-head h2 { margin:0; font-size:22px; }
    .profile-form { flex:0 0 auto; overflow:visible; padding:13px 20px 15px; border-bottom:1px solid var(--line); }
    .profile-section-title { margin:0; font-size:17px; letter-spacing:-.2px; }
    .profile-section-description { margin:2px 0 10px; color:var(--muted); font-size:12px; }
    .profile-user { display:flex; align-items:center; gap:10px; padding:8px 10px; margin-bottom:10px; border-radius:10px; background:#f4f7ff; }
    .profile-user-mark { width:34px; height:34px; display:grid; place-items:center; flex:none; border-radius:50%; background:#dce6ff; color:#315dbb; font-weight:850; }
    .profile-user-mark img{width:100%;height:100%;border-radius:50%;object-fit:cover}
    .profile-photo-actions{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px}
    .profile-photo-actions .btn{min-height:36px;padding:6px 11px;font-size:12px}
    .profile-photo-actions #profileChoosePhoto,.profile-photo-actions #profileOpenCamera{position:relative;isolation:isolate;overflow:hidden;border:1px solid #1853b7;background:linear-gradient(135deg,#388af9 0%,#2266df 52%,#1747ad 100%);color:#fff;box-shadow:0 6px 12px #0008,inset 0 1px 0 #ffffff70;font-weight:700;transition:transform .2s ease,box-shadow .2s ease,filter .2s ease}
    .profile-photo-actions #profileChoosePhoto::after,.profile-photo-actions #profileOpenCamera::after{content:"";position:absolute;inset:-55% auto -55% -45%;width:35%;transform:rotate(20deg);background:linear-gradient(90deg,transparent,#fff9,transparent);pointer-events:none;animation:profile-photo-shine 3.6s ease-in-out infinite}
    .profile-photo-actions #profileChoosePhoto:hover,.profile-photo-actions #profileOpenCamera:hover{transform:translateY(-2px);filter:brightness(1.07);box-shadow:0 9px 16px #0009,inset 0 1px 0 #ffffff70}
    .profile-photo-actions #profileChoosePhoto:focus-visible,.profile-photo-actions #profileOpenCamera:focus-visible{outline:3px solid #9ec6ff;outline-offset:2px}
    @keyframes profile-photo-shine{0%,55%{left:-45%}80%,100%{left:120%}}
    @media(prefers-reduced-motion:reduce){.profile-photo-actions #profileChoosePhoto::after,.profile-photo-actions #profileOpenCamera::after{animation:none}.profile-photo-actions #profileChoosePhoto,.profile-photo-actions #profileOpenCamera{transition:none}}
    .profile-camera-panel{margin:8px 0}.profile-camera-panel video{display:block;width:100%;max-height:240px;border-radius:10px;background:#101828;object-fit:cover;margin-bottom:8px}
    #profilePhotoStatus{min-height:18px;margin:0 0 8px}
    .profile-form .field { margin-bottom:10px; }
    .profile-form .field label { margin-bottom:4px; font-size:13px; }
    .profile-form input { min-height:39px; padding:8px 11px; }
    .profile-form .meta { font-size:12px; }
    .profile-save { min-height:40px; margin-top:2px; padding:8px 12px; }
    .profile-drawer-footer { flex:0 0 auto; padding:18px 24px 20px; border-top:1px solid var(--line); background:#fff; }
    .profile-footer-label { display:block; margin-bottom:10px; color:var(--muted); font-size:12px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
    #reportsNav, #permissionsNav, #profileNav { border:0; background:#2b3c5d; color:#fff; }
    #reportsNav:hover, #reportsNav:focus, #permissionsNav:hover, #permissionsNav:focus, #profileNav:hover, #profileNav:focus { background:#38527e; color:#fff; }
    @media(max-width:800px) {
      .side .nav { flex-direction:row; align-items:center; gap:8px; }
      .side .nav #reportsNav { flex:0 1 135px !important; min-width:0; }
      .side .nav #permissionsNav { flex:1 1 0 !important; min-width:0; }
      .side .nav #profileNav { flex:0 0 68px !important; min-height:58px; margin-left:auto; padding:4px 0 !important; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; }
      #profileNav .profile-nav-desktop { display:none; }
      #profileNav .profile-nav-mobile { display:flex; flex-direction:column; align-items:center; gap:3px; font-size:10px; line-height:1; font-weight:750; white-space:nowrap; }
      .profile-nav-avatar { width:29px; height:29px; position:relative; display:block; overflow:hidden; border-radius:50%; background:linear-gradient(145deg,#4ecdf1,#2f6fd7); }
      .profile-nav-avatar img{width:100%;height:100%;object-fit:cover;position:absolute;inset:0;z-index:1}
      .profile-nav-avatar::before { content:''; position:absolute; top:5px; left:10px; width:9px; height:9px; border-radius:50%; background:#f6f8fc; }
      .profile-nav-avatar span { position:absolute; bottom:-5px; left:5px; width:19px; height:16px; border-radius:50% 50% 0 0; background:#f6f8fc; }
      .profile-drawer { width:min(390px,92vw); }
      .profile-drawer-head { padding:11px 18px 8px; }
      .profile-form { padding:11px 18px 13px; }
      .profile-form .field { margin-bottom:8px; }
      .profile-form input { min-height:38px; }
    }
    @media(max-width:340px) { .side .nav { gap:6px; } .side .nav #reportsNav { flex-basis:115px !important; } .side .nav #profileNav { flex-basis:62px !important; } }
    .photo-source-actions { display:flex; flex-wrap:wrap; gap:8px; }
    .photo-source-actions .btn, .photo-controls .btn { min-height:38px; padding:8px 11px; }
    #photoFile, .photo-source-input { position:absolute; width:1px; height:1px; opacity:0; pointer-events:none; }
    .photo-picker { position:fixed; inset:0; z-index:30 !important; display:grid; place-items:center; padding:20px; background:#10182880; }
    .photo-picker-card { width:min(330px,100%); display:grid; gap:10px; padding:22px; border-radius:14px; background:#fff; box-shadow:0 20px 45px #0003; }
    .photo-picker-card b { font-size:18px; }
    .photo-picker-card span { color:var(--muted); font-size:14px; margin-bottom:4px; }
    .photo-picker-card .link { justify-self:center; padding:7px; }
    .pill.observation-report { background:#fef3c7; color:#92400e; }
    .pill.observation-severe { background:#fee4e2; color:#b42318; }
    .pill.observation-light { background:#ffead5; color:#b54708; }
    .pill.observation-literacy { background:#fce7f3; color:#9d174d; }
    .pill.observation-custom-0 { background:#ede9fe; color:#5b21b6; }
    .pill.observation-custom-1 { background:#dbeafe; color:#1d4ed8; }
    .pill.observation-custom-2 { background:#d1fae5; color:#047857; }
    .pill.observation-custom-3 { background:#ffe4e6; color:#be123c; }
    .pill.observation-custom-4 { background:#e0f2fe; color:#0369a1; }
    .representative-label { display:inline-flex; align-items:center; padding:4px 8px; border-radius:99px; font-size:12px; font-weight:750; }
    .representative-label.observation-custom-4 { background:#e0f2fe; color:#0369a1; }
    .pinned-label,.pill.observation-pinned { display:inline-flex; align-items:center; padding:4px 8px; border-radius:99px; background:#d1fae5; color:#047857; font-size:12px; font-weight:750; }
    .student-observation-labels { display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin-top:6px; }
    @media(max-width:800px) {
      #list .student > .student-observation-labels { display:flex !important; grid-column:2 / -1; margin-top:2px; }
    }
    @media(min-width:801px) and (max-width:1150px) {
      #list .student > .student-observation-labels { display:flex !important; grid-column:2 / -1; margin-top:2px; }
    }
    .detail-observation-tags { display:flex; flex-wrap:wrap; gap:8px; padding-top:3px; }
    .detail-observation-tags .pill { font-size:12px; padding:7px 10px; }
    .observation-select-hidden { display:none !important; }
    .observation-choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; max-height:38vh; margin-top:8px; padding-right:5px; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; -webkit-overflow-scrolling:touch; }
    .observation-choice { display:flex; align-items:center; gap:7px; margin:0; min-height:42px; padding:9px 10px; border:1px solid var(--line); border-radius:8px; font-size:13px; font-weight:650; cursor:pointer; }
    .observation-choice input { width:auto; min-height:0; }
    .clear-observations { margin-top:9px; color:var(--danger); }
    @media(max-width:800px) { .observation-choices { grid-template-columns:1fr; max-height:35dvh; } }
    .observation-manager input { width:100%; }
    .observation-name-field { display:grid; gap:7px; }
    .observation-name-field label,.observation-behavior-title { margin:0; color:#344054; font-size:12px; font-weight:800; letter-spacing:.02em; }
    .observation-name-field input { min-height:44px; border-color:#d7deea; border-radius:11px; background:#fbfcfe; }
    .observation-name-field input:focus { background:#fff; }
    .observation-manager-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
    .observation-manager-head > div { display:grid; gap:7px; min-width:0; }
    .observation-manager-head > div > span { margin:0; }
    .observation-manager-close { flex:none; width:36px; height:36px; display:grid; place-items:center; margin:-8px -8px 0 0; padding:0; border-radius:10px; background:#f1f4f9; color:var(--navy); font-size:25px; line-height:1; }
    .observation-manager-close:hover,.observation-manager-close:focus-visible { background:#e5eaf3; color:var(--blue); }
    .observation-behavior { display:grid; gap:8px; }
    .observation-toggle-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
    .custom-observation-list { display:grid; gap:6px; font-size:13px; color:var(--navy); }
    .custom-observation-list b { font-size:13px; }
    .custom-observation-item { display:grid; grid-template-columns:minmax(0,1fr) auto auto auto; align-items:center; gap:10px; padding:8px 10px; border-radius:7px; background:#f4f3ff; }
    .pin-observation-toggle,.top-observation-toggle,.custom-pin-toggle,.custom-top-toggle { display:flex; align-items:flex-start; gap:10px; margin:0; color:var(--navy); cursor:pointer; }
    .pin-observation-toggle,.top-observation-toggle { min-height:82px; padding:13px; border:1px solid #dfe5ef; border-radius:12px; background:#fbfcfe; box-shadow:0 1px 2px #1018280a; transition:border-color .16s ease,background .16s ease,box-shadow .16s ease,transform .16s ease; }
    .pin-observation-toggle:hover,.top-observation-toggle:hover { border-color:#bcc9e1; background:#fff; transform:translateY(-1px); }
    .pin-observation-toggle:has(input:checked),.top-observation-toggle:has(input:checked) { border-color:#a9b9f8; background:#f5f7ff; box-shadow:0 0 0 3px #6377e512; }
    .pin-observation-toggle span,.top-observation-toggle span { display:grid; gap:3px; min-width:0; }
    .pin-observation-toggle b,.top-observation-toggle b { color:#27324a; font-size:14px; line-height:1.2; }
    .pin-observation-toggle small,.top-observation-toggle small { color:#667085; font-size:11.5px; font-weight:500; line-height:1.35; }
    .observation-manager input[type="checkbox"] { appearance:none; -webkit-appearance:none; display:grid; place-content:center; flex:0 0 18px; width:18px !important; height:18px; min-height:18px; margin:1px 0 0; padding:0; border:1.5px solid #b7c1d4; border-radius:5px; background:#fff; box-shadow:0 1px 2px #1018280d; transition:border-color .14s ease,background .14s ease,box-shadow .14s ease; }
    .observation-manager input[type="checkbox"]::before { content:""; width:8px; height:4px; border-left:2px solid #fff; border-bottom:2px solid #fff; transform:translateY(-1px) rotate(-45deg) scale(0); transform-origin:center; transition:transform .12s ease; }
    .observation-manager input[type="checkbox"]:checked { border-color:#5268df; background:linear-gradient(145deg,#5268df,#7047dd); box-shadow:0 0 0 3px #6377e51f; }
    .observation-manager input[type="checkbox"]:checked::before { transform:translateY(-1px) rotate(-45deg) scale(1); }
    .observation-manager input[type="checkbox"]:focus-visible { outline:2px solid #8da2fb; outline-offset:2px; }
    .custom-pin-toggle,.custom-top-toggle { white-space:nowrap; font-size:12px; font-weight:700; }
    .observation-add-button { width:100%; border-radius:10px; }
    @media(max-width:560px) { .observation-toggle-grid { grid-template-columns:1fr; } .pin-observation-toggle,.top-observation-toggle { min-height:70px; } .custom-observation-item { grid-template-columns:minmax(0,1fr) auto auto; } .custom-observation-item > span { grid-column:1/-1; } }
    .delete-custom-observation { padding:5px 7px; border-radius:6px; background:#fff; border:1px solid #fecdca; color:var(--danger); font-size:12px; font-weight:700; }
    .danger-outline { color:var(--danger); background:#fff; border:1px solid #fecdca; }
    .move-class { padding:12px; border:1px solid var(--line); border-radius:9px; background:#f8faff; }
    .move-class .check { font-size:14px; }
    .guardian-contact-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 12px; margin-bottom:8px; padding:10px 11px 8px; border:1px solid #d0d5dd; border-radius:9px; background:#f8f9fb; }
    .guardian-contact-fields .field { min-width:0; margin-bottom:8px; }
    .guardian-contact-pill,.student-registration-pill { display:inline-flex; align-items:center; width:max-content; max-width:100%; border:1px solid #d0d5dd; border-radius:999px; background:#f2f4f7; color:#475467; font-size:11.5px; font-weight:650; line-height:1.2; overflow-wrap:anywhere; }
    .guardian-contact-pill { padding:0 5px 0 8px; }
    .student-registration-pill { padding:4px 8px; }
    .guardian-contact-pill span,.student-registration-pill span { margin-right:4px; color:#344054; font-weight:800; }
    .guardian-contact-pill .guardian-whatsapp-link { display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; margin-left:7px; border-radius:50%; background:#128c4a; color:#fff; flex:none; position:relative; z-index:1; }
    .guardian-contact-pill .guardian-whatsapp-link:hover,.guardian-contact-pill .guardian-whatsapp-link:focus-visible { background:#075e38; outline:2px solid #075e38; outline-offset:2px; }
    .guardian-contact-pill .guardian-whatsapp-link svg { display:block; width:20px; height:20px; fill:currentColor; }
    #studentDetails .guardian-contact-pill { display:flex; margin:2px 0 4px; }
    #studentDetails .student-registration-pill { display:flex; margin:0 0 6px; }
    /* As janelas permanecem fixas: a rolagem ocorre apenas nas listas de observações. */
    .observation-manager-overlay { position:fixed !important; inset:0 !important; z-index:200 !important; display:grid; place-items:center; height:100dvh; padding:20px; overflow:hidden; overscroll-behavior:none; touch-action:manipulation; }
    .observation-manager-overlay .photo-picker-card.observation-manager { width:min(560px, calc(100vw - 40px)); max-height:calc(100dvh - 40px); overflow:hidden; margin:0; }
    .observation-manager-overlay .custom-observation-list { max-height:45vh; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; -webkit-overflow-scrolling:touch; padding-right:5px; }
    #studentModal { overscroll-behavior:none; touch-action:manipulation; }
    #studentModal .modal { max-height:calc(100dvh - 24px); overflow:hidden; }
    #studentModal .observation-choices { overscroll-behavior:contain; touch-action:pan-y; }
    @media (min-width:801px) {
      /* A janela e os botões permanecem fixos. */
      #studentModal { padding:12px; align-items:center; }
      #studentModal .modal { width:min(720px, 100%); height:min(760px, calc(100dvh - 24px)); max-height:none; display:flex; flex-direction:column; }
      #studentModal .modal-head { flex:none; }
      #studentModal .form { flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; padding-top:16px; padding-bottom:16px; }
      #studentModal .grid { flex:1; min-height:0; display:flex; flex-direction:column; gap:0; }
      #studentModal .student-observations-field { flex:1; min-height:0; display:flex; flex-direction:column; margin-bottom:0; }
      #studentModal .photo { margin-bottom:12px; }
      #studentModal .photo .preview { width:78px; height:78px; }
      #studentModal .photo .meta { display:none; }
      #studentModal .move-class { padding:9px 11px; }
      #studentModal .move-class .meta { display:none; }
      #studentModal .observation-choices { flex:1; min-height:min(150px, 25dvh); max-height:none; overflow-y:auto; padding-right:6px; }
      #studentModal .clear-observations { margin-top:6px; }
      #studentModal .actions { flex:none; }
      .photo-picker { padding:24px; }
      .photo-picker-card.observation-manager { width:min(560px, calc(100vw - 48px)); }
    }
    @media (max-width:800px) {
      .observation-manager-overlay { padding:12px; }
      .observation-manager-overlay .photo-picker-card.observation-manager { width:100%; max-height:calc(100dvh - 24px); margin:0; }
      .observation-manager-overlay .custom-observation-list { max-height:42dvh; }

      /* Formulário compacto em telas menores. */
      #studentModal { padding:12px; align-items:center; }
      #studentModal .modal { width:100%; height:calc(100dvh - 24px); max-height:none; display:flex; flex-direction:column; }
      #studentModal .modal-head { flex:none; padding:15px 20px 13px; }
      #studentModal .modal-head h3 { font-size:19px; }
      #studentModal .form { flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; padding:13px 20px 14px; }
      #studentModal .photo { display:grid; grid-template-columns:90px minmax(0,1fr); grid-template-areas:"preview info" "preview controls"; align-items:center; gap:5px 12px; margin-bottom:9px; }
      #studentModal .photo .preview { grid-area:preview; width:62px; height:62px; }
      #studentModal .photo > div:not(.preview):not(.photo-controls) { grid-area:info; }
      #studentModal .photo label { margin:0; font-size:13px; }
      #studentModal .photo .meta { display:none; }
      #studentModal .photo-controls { grid-area:controls; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:100%; min-width:0; gap:6px; margin:0; }
      #studentModal .photo-source-actions { gap:6px; margin:0; flex-wrap:nowrap; }
      #studentModal .photo-controls .btn, #studentModal .photo-source-actions .btn { width:100%; min-width:0; min-height:33px; padding:6px 5px; font-size:12px; white-space:nowrap; }
      #studentModal .grid { flex:1; min-height:0; display:flex; flex-direction:column; gap:0; }
      #studentModal .field { margin-bottom:8px; }
      #studentModal .field label { margin-bottom:4px; }
      #studentModal #fullName { min-height:42px; padding:9px 11px; }
      #studentModal .move-class { padding:9px 10px; }
      #studentModal .move-class .check { font-size:13px; }
      #studentModal .move-class .meta { margin-top:3px; font-size:12px; line-height:1.3; }
      #studentModal .student-observations-field { flex:1; min-height:0; display:flex; flex-direction:column; margin-bottom:0; }
      #studentModal .student-observations-field > label { font-size:16px; }
      #studentModal .observation-choices { flex:1; min-height:0; max-height:none; margin-top:0; padding-right:4px; }
      #studentModal .observation-choice { min-height:38px; padding:7px 9px; font-size:12px; }
      #studentModal .actions { flex:none; padding-top:9px; }
      #studentModal .actions .btn { min-height:39px; padding:8px 11px; }
    }
    /* Campos superiores compactos deixam a lista de observações utilizável. */
    #studentModal .modal-head { padding:8px 20px; }
    #studentModal .form { padding:8px 20px 10px !important; }
    #studentModal .photo { margin-bottom:6px; }
    #studentModal .photo .preview { width:54px !important; height:54px !important; }
    #studentModal .photo .meta, #studentModal .move-class .meta { display:none !important; }
    #studentModal .form, #studentModal .student-observations-field { min-height:0 !important; overflow:hidden !important; }
    #studentModal .grid { overflow-y:auto !important; }
    #studentModal .grid > .field:first-child { margin-bottom:6px; }
    #studentModal .field label { margin-bottom:4px; }
    #studentModal #fullName, #studentModal #guardianName, #studentModal #guardianPhone { min-height:38px; padding:7px 10px; }
    #studentModal .guardian-contact-fields { margin-bottom:6px; padding:7px 10px; gap:0 10px; }
    #studentModal .guardian-contact-fields .field { margin-bottom:4px; }
    #studentModal .observation-choices { flex:1 1 auto !important; min-height:95px !important; max-height:none !important; overflow-y:auto !important; overscroll-behavior:auto; }
    #studentModal .actions { position:relative; z-index:2; flex:none; margin-top:6px; padding-top:6px; background:#fff; }
    #studentModal .move-class { min-height:32px; padding:4px 8px; }
    #studentModal .move-class .check { gap:6px; font-size:12px; }
    @media (min-width:801px) {
      /* Ao transferir, a turma escolhida ocupa a mesma linha da confirmação. */
      #studentModal .grid { display:grid !important; grid-template-columns:minmax(0, 1fr) 220px; grid-template-rows:auto auto auto minmax(140px, 1fr); align-content:stretch; gap:0 10px; }
      #studentModal .grid:has(> .guardian-contact-fields.hidden),
      #studentModal .grid:has(> .move-class.hidden):has(> .move-target-class.hidden) { grid-template-rows:auto auto minmax(140px, 1fr); }
      #studentModal .grid:has(> .guardian-contact-fields.hidden):has(> .move-class.hidden):has(> .move-target-class.hidden) { grid-template-rows:auto minmax(140px, 1fr); }
      #studentModal .grid > .span, #studentModal .grid > .student-observations-field { grid-column:1 / -1; }
      #studentModal .move-class { grid-column:1; align-self:center; margin-bottom:6px; padding:5px 8px; }
      #studentModal .move-target-class { grid-column:2; align-self:center; margin:0 0 6px; }
      #studentModal .move-target-class.move-target-active label { display:none; }
      #studentModal .move-target-class.move-target-active select { min-height:38px; padding:7px 9px; }
    }
    @media (max-width:800px) {
      #studentModal .student-observations-field { flex:1 0 140px; }
    }
    @media (max-width:560px) {
    }
  `;
  document.head.appendChild(style);

  function refreshPhotoPreview(student) {
    if (pendingPhoto) return;
    preview.innerHTML = student?.photoUrl ? `<img src="${student.photoUrl}" alt="">` : (student ? ini(student.name) : '👤');
  }

  function setClassVisibility() {
    const moving = can('can_edit_class') && document.getElementById('moveStudent').checked;
    classField.classList.toggle('hidden', !moving);
    classField.classList.toggle('move-target-active', moving);
    classSelect.required = moving;
  }

  async function compressPhoto(source) {
    const imageUrl = URL.createObjectURL(source);
    try {
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = reject;
        element.src = imageUrl;
      });
      const limit = 800;
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(image, 0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.75));
      if (!blob) throw new Error('Não foi possível otimizar a foto.');
      return new File([blob], 'foto-aluno.jpg', { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  async function openStudentForm(student) {
    if (!student && !classes.length) {
      toast('Cadastre uma turma antes de cadastrar alunos.');
      document.getElementById('classModal').classList.remove('hidden');
      return;
    }
    await loadObservationOptions();
    activeCounselorRights = student ? window.counselorRightsForClass?.(student.classId) || null : null;
    form.reset();
    pendingPhoto = null;
    removePhoto = false;
    document.getElementById('studentId').value = student?.id || '';
    document.getElementById('modalTitle').textContent = student ? 'Editar aluno' : 'Adicionar aluno';
    classSelect.innerHTML = classOptions(student?.classId || selectedClassId || '');
    document.getElementById('fullName').value = student?.name || '';
    guardianName.value = student?.guardianName || '';
    guardianPhone.value = student?.guardianPhone || '';
    studentRegistration.value = student?.registrationNumber || '';
    const currentObservations = decodeObservationValues(student?.report);
    currentObservations.filter(value => !observations.some(option => option.value === value)).forEach(value => observations.push({
      value,
      // "Representante de turma" é uma etiqueta especial histórica do
      // Carômetro. Mesmo que ainda não exista na lista configurável da
      // escola, ela continua válida e não deve parecer um dado excluído.
      label: value === 'Representante de turma' ? value : `${observationDisplayLabel(value)} (opção removida)`
    }));
    renderObservationChoices(currentObservations);
    refreshPhotoPreview(student);
    document.getElementById('fullName').disabled = !!student && !can('can_edit_name');
    const canEditGuardianContact = can('can_edit_guardian_contact');
    guardianContactFields.classList.toggle('hidden', !canEditGuardianContact);
    guardianName.disabled = !canEditGuardianContact;
    guardianPhone.disabled = !canEditGuardianContact;
    studentRegistration.disabled = !canEditGuardianContact;
    const canEditObservations = can('can_edit_report');
    reportField.classList.toggle('hidden', !canEditObservations);
    observationChoices.querySelectorAll('input').forEach(input => { input.disabled = !canEditObservations; });
    clearObservations.classList.toggle('hidden', !canEditObservations || !student);
    const photoDisabled = !!student && !can('can_edit_photo');
    photoInput.disabled = photoDisabled;
    cameraInput.disabled = photoDisabled;
    document.getElementById('choosePhoto').disabled = photoDisabled;
    document.getElementById('takePhoto').disabled = photoDisabled;
    photoActions.classList.toggle('hidden', !!student || photoDisabled);
    controls.classList.toggle('hidden', !student || !can('can_edit_photo'));
    moveField.classList.toggle('hidden', !student || !can('can_edit_class') || !!activeCounselorRights);
    document.getElementById('moveStudent').checked = false;
    document.getElementById('moveStudent').disabled = !!student && !can('can_edit_class');
    classField.classList.toggle('hidden', !!student);
    classSelect.required = !student;
    document.getElementById('studentModal').classList.remove('hidden');
  }

  document.getElementById('moveStudent').onchange = setClassVisibility;
  let bulkSaving = false;
  document.getElementById('bulkForm').onsubmit = async event => {
    event.preventDefault();
    if (bulkSaving) return;
    const classId = document.getElementById('bulkClassId').value;
    const cls = classes.find(item => item.id === classId);
    const names = document.getElementById('bulkNames').value
      .split(/\r?\n|;/)
      .map(name => name.replace(/^[•·\-–]\s*/, '').trim())
      .filter(name => name.length >= 3);
    if (!cls) { toast('Selecione a turma que receberá os alunos.'); return; }
    if (!names.length) { toast('Cole ao menos um nome por linha.'); return; }
    if (names.length > 100) { toast('Cole até 100 nomes por vez.'); return; }
    const normalizedNames = names.map(name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR'));
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      toast('A lista possui nomes repetidos. Remova a repetição antes de cadastrar para evitar duplicidades.');
      return;
    }

    const submit = document.querySelector('#bulkForm button[type="submit"]');
    bulkSaving = true;
    if (submit) { submit.disabled = true; submit.textContent = 'Salvando alunos…'; }
    try {
      const schoolId = window.getActiveSchoolId?.();
      if (!schoolId) { toast('Selecione uma escola antes de cadastrar alunos.'); return; }
      const rows = names.map(fullName => ({
        school_id:schoolId,
        full_name: fullName,
        class_id: classId,
        class_name: cls.name,
        has_report: '',
        photo_path: null
      }));
      const { data, error } = await db.from('students').insert(rows).select('id,class_id');
      if (error) { toast(error.message); return; }
      const saved = (data || []).filter(item => item.class_id === classId).length;
      if (saved !== rows.length) { toast('O cadastro não foi confirmado por completo. Nenhuma turma foi excluída. Tente novamente.'); return; }
      document.getElementById('bulkModal').classList.add('hidden');
      await load();
      toast(`${saved} aluno${saved === 1 ? '' : 's'} cadastrado${saved === 1 ? '' : 's'} na turma ${cls.name}.`);
    } finally {
      bulkSaving = false;
      if (submit) { submit.disabled = false; submit.textContent = 'Cadastrar alunos'; }
    }
  };
  manageObservations.onclick = async () => {
    if (!(permission.role === 'admin' || ((permission.is_coordinator || permission.is_secretary) && permission.can_manage_observation_options))) { toast('Sem permissão para gerenciar opções de observação.'); return; }
    await loadObservationOptions({ force:true });
    renderCustomObservations();
    document.getElementById('newObservation').value = '';
    document.getElementById('newObservationPinned').checked = false;
    document.getElementById('newObservationTopPriority').checked = false;
    observationManager.classList.remove('hidden');
  };
  document.getElementById('closeObservationManager').onclick = () => observationManager.classList.add('hidden');
  observationManager.onclick = event => { if (event.target === observationManager) observationManager.classList.add('hidden'); };
  document.getElementById('observationManagerForm').onsubmit = async event => {
    event.preventDefault();
    const input = document.getElementById('newObservation');
    const label = input.value.trim().replace(/\s+/g, ' ');
    const isPinned = document.getElementById('newObservationPinned').checked;
    const isTopPriority = document.getElementById('newObservationTopPriority').checked;
    if (!label) return;
    if (observations.some(option => option.value.toLocaleLowerCase('pt-BR') === label.toLocaleLowerCase('pt-BR'))) {
      toast('Essa observação já existe.');
      return;
    }
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId) { toast('Selecione uma escola antes de gerenciar observações.'); return; }
    const { data, error } = await db.from('observation_options').insert({ school_id:schoolId, label, display_order: observations.length, is_pinned:isPinned, is_top_priority:isTopPriority }).select('id,label,is_pinned,is_top_priority').single();
    if (error) { toast(error.code === '23505' ? 'Essa observação já existe.' : error.message); return; }
    observations.push({ id: data.id, value: data.label, label: data.label, isPinned:data.is_pinned === true, isTopPriority:data.is_top_priority === true });
    pinnedObservationLabels = new Set(observations.filter(option => option.isPinned).map(option => option.value));
    topPriorityObservationLabels = new Set(observations.filter(option => option.isTopPriority).map(option => option.value));
    const selected = selectedObservationValues();
    configureObservationField('report');
    renderObservationChoices(selected);
    renderCustomObservations();
    input.value = '';
    document.getElementById('newObservationPinned').checked = false;
    document.getElementById('newObservationTopPriority').checked = false;
    syncStudentCardLaudoLabels();
    render();
    toast('Observação adicionada.');
  };
  document.getElementById('customObservationList').onclick = async event => {
    const topToggle = event.target.closest('[data-top-id]');
    if (topToggle) {
      const option = observations.find(item => item.id === topToggle.dataset.topId);
      const schoolId = window.getActiveSchoolId?.();
      if (!option || !schoolId) return;
      topToggle.disabled = true;
      const { error } = await db.from('observation_options').update({ is_top_priority:topToggle.checked }).eq('id', option.id).eq('school_id', schoolId);
      topToggle.disabled = false;
      if (error) { topToggle.checked = !topToggle.checked; toast(error.message); return; }
      option.isTopPriority = topToggle.checked;
      topPriorityObservationLabels = new Set(observations.filter(item => item.isTopPriority).map(item => item.value));
      render();
      toast(topToggle.checked ? 'Alunos com esta etiqueta aparecerão no topo das listas.' : 'Esta etiqueta deixou de alterar a ordem das listas.');
      return;
    }
    const pinToggle = event.target.closest('[data-pin-id]');
    if (pinToggle) {
      const option = observations.find(item => item.id === pinToggle.dataset.pinId);
      const schoolId = window.getActiveSchoolId?.();
      if (!option || !schoolId) return;
      pinToggle.disabled = true;
      const { error } = await db.from('observation_options').update({ is_pinned:pinToggle.checked }).eq('id', option.id).eq('school_id', schoolId);
      pinToggle.disabled = false;
      if (error) { pinToggle.checked = !pinToggle.checked; toast(error.message); return; }
      option.isPinned = pinToggle.checked;
      pinnedObservationLabels = new Set(observations.filter(item => item.isPinned).map(item => item.value));
      syncStudentCardLaudoLabels();
      document.querySelectorAll('#studentDetails .pill').forEach(paintObservation);
      toast(pinToggle.checked ? 'Observação fixada abaixo do nome dos alunos.' : 'Observação deixou de ser fixa.');
      return;
    }
    const button = event.target.closest('.delete-custom-observation');
    if (!button) return;
    const option = observations.find(item => item.id === button.dataset.id);
    if (!option || !confirm(`Excluir a observação “${option.label}”? Os alunos já cadastrados continuarão com esse registro até ele ser alterado.`)) return;
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId) { toast('Selecione uma escola antes de gerenciar observações.'); return; }
    const { data, error } = await db.from('observation_options').delete().eq('id', option.id).eq('school_id', schoolId).select('id');
    if (error) { toast(error.message); return; }
    if (!data?.length) { toast('Observação não encontrada ou exclusão não autorizada.'); await loadObservationOptions({ force:true }); return; }
    observations = observations.filter(item => item.id !== option.id);
    pinnedObservationLabels = new Set(observations.filter(item => item.isPinned).map(item => item.value));
    topPriorityObservationLabels = new Set(observations.filter(item => item.isTopPriority).map(item => item.value));
    const selected = selectedObservationValues().filter(value => value !== option.value);
    configureObservationField('report');
    renderObservationChoices(selected);
    renderCustomObservations();
    render();
    toast('Observação excluída.');
  };
  clearObservations.onclick = () => {
    if (!can('can_edit_report')) return;
    observationChoices.querySelectorAll('input:checked').forEach(input => { input.checked = false; });
    toast('As observações serão removidas ao salvar o aluno.');
  };
  document.getElementById('choosePhoto').onclick = () => photoInput.click();
  document.getElementById('takePhoto').onclick = () => cameraInput.click();
  document.getElementById('changePhoto').onclick = () => photoPicker.classList.remove('hidden');
  document.getElementById('pickerCamera').onclick = () => { photoPicker.classList.add('hidden'); cameraInput.click(); };
  document.getElementById('pickerGallery').onclick = () => { photoPicker.classList.add('hidden'); photoInput.click(); };
  document.getElementById('closePhotoPicker').onclick = () => photoPicker.classList.add('hidden');
  photoPicker.onclick = event => { if (event.target === photoPicker) photoPicker.classList.add('hidden'); };
  document.getElementById('removePhoto').onclick = () => {
    if (!confirm('Remover a foto deste aluno? A remoção só será concluída quando você salvar os dados do aluno.')) return;
    pendingPhoto = null;
    photoInput.value = '';
    cameraInput.value = '';
    removePhoto = true;
    preview.textContent = '👤';
  };
  async function preparePhoto(event) {
    const image = event.target.files[0];
    if (!image) return;
    if (!image.type.startsWith('image/')) { toast('Escolha um arquivo de imagem.'); return; }
    try {
      pendingPhoto = await compressPhoto(image);
      removePhoto = false;
      const reader = new FileReader();
      reader.onload = () => { preview.innerHTML = `<img src="${reader.result}" alt="">`; };
      reader.readAsDataURL(pendingPhoto);
      const reduction = Math.max(0, Math.round((1 - pendingPhoto.size / image.size) * 100));
      toast(reduction ? `Foto otimizada: ${reduction}% menor.` : 'Foto preparada para envio.');
    } catch {
      pendingPhoto = null;
      toast('Não foi possível otimizar esta foto. Tente outra imagem.');
    }
  }
  photoInput.onchange = preparePhoto;
  cameraInput.onchange = preparePhoto;

  window.editStudent = id => openStudentForm(students.find(student => student.id === id));
  document.getElementById('newStudent').onclick = () => openStudentForm();

  let studentSaving = false;
  form.onsubmit = async event => {
    event.preventDefault();
    if (studentSaving) return;
    const id = document.getElementById('studentId').value;
    const old = students.find(student => student.id === id);
    const isMoving = !old || document.getElementById('moveStudent').checked;
    const classId = isMoving ? classSelect.value : old.classId;
    const cls = classes.find(item => item.id === classId);
    if (!cls) { toast('Selecione uma turma.'); return; }
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId) { toast('Selecione uma escola antes de salvar o aluno.'); return; }
    if (can('can_edit_guardian_contact') && studentRegistration.value.trim().length > 40) {
      toast('A matrícula deve ter até 40 caracteres.'); studentRegistration.focus(); return;
    }
    const { data: { user: signedInUser } } = await db.auth.getUser();
    if (!signedInUser) { toast('Sua sessão expirou. Entre novamente para salvar o aluno.'); return; }

    const submit = form.querySelector('button[type="submit"]');
    studentSaving = true;
    if (submit) { submit.disabled = true; submit.textContent = 'Salvando…'; }
    try {
    let photoPath = old?.photoPath || null;
    let uploadedPhotoPath = null;
    if (removePhoto) photoPath = null;
    if (pendingPhoto) {
      const extension = (pendingPhoto.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '');
      // O primeiro segmento identifica a escola. As policies comerciais do
      // Storage validam escola + usuário antes de aceitar o objeto.
      photoPath = `${schoolId}/${signedInUser.id}/${crypto.randomUUID()}.${extension}`;
      const { error } = await db.storage.from('student-photos').upload(photoPath, pendingPhoto, { contentType: pendingPhoto.type });
      if (error) { toast('Não foi possível enviar a foto.'); return; }
      uploadedPhotoPath = photoPath;
    }

    const observationValues = can('can_edit_report') ? selectedObservationValues() : decodeObservationValues(old?.report);
    const row = { school_id:schoolId, full_name: document.getElementById('fullName').value.trim(), class_id: classId, class_name: cls.name, has_report: encodeObservationValues(observationValues), photo_path: photoPath };
    if (can('can_edit_guardian_contact')) {
      const normalizedGuardianName = guardianName.value.trim();
      const normalizedGuardianPhone = guardianPhone.value.trim();
      row.guardian_name = normalizedGuardianName || null;
      row.guardian_phone = normalizedGuardianPhone || null;
      row.registration_number = studentRegistration.value.trim() || null;
    }
    let studentWrite = id ? db.from('students').update(row).eq('id', id) : db.from('students').insert(row);
    if (id) studentWrite = studentWrite.eq('school_id', schoolId);
    const result = await studentWrite;
    if (result.error) {
      // Não deixe uma foto recém-enviada sem aluno caso a gravação do aluno falhe.
      if (uploadedPhotoPath) await db.storage.from('student-photos').remove([uploadedPhotoPath]);
      toast(result.error.message);
      return;
    }
    let oldPhotoCleanupFailed = false;
    if ((pendingPhoto || removePhoto) && old?.photoPath) {
      const { error: oldPhotoError } = await db.storage.from('student-photos').remove([old.photoPath]);
      oldPhotoCleanupFailed = !!oldPhotoError;
    }
    document.getElementById('studentModal').classList.add('hidden');
    toast(oldPhotoCleanupFailed ? 'Dados salvos. A foto anterior ficou preservada no armazenamento.' : 'Dados salvos.');
    await load();
    } finally {
      studentSaving = false;
      if (submit) { submit.disabled = false; submit.textContent = 'Salvar aluno'; }
    }
  };

  // A função antiga vinha do núcleo inicial da página. Substituí-la aqui garante
  // a mesma proteção para PC e celular, inclusive se alguém tentar disparar o
  // botão renderizado antes de a lista ser recarregada.
  let deletingStudentId = null;
  window.deleteStudent = async id => {
    const student = students.find(item => item.id === id);
    const allowed = permission.role === 'admin'
      || !!permission.can_delete_students
      || !!permission.can_edit_all
      || (!permission.is_coordinator && !permission.is_secretary && !!permission.can_edit_students);
    if (!student || !allowed || deletingStudentId) {
      if (student && !allowed) toast('Sem permissão para excluir alunos.');
      return;
    }
    if (!confirm(`Excluir ${student.name} e todos os registros vinculados a este aluno, inclusive observações, ocorrências e avaliações? Esta ação não pode ser desfeita.`)) return;
    const typedName = prompt(`Para confirmar, digite exatamente o nome do aluno: ${student.name}`);
    if (typedName !== student.name) {
      toast('Exclusão cancelada. O nome do aluno não foi confirmado.');
      return;
    }

    deletingStudentId = id;
    let deleted = false;
    try {
      const schoolId = window.getActiveSchoolId?.();
      if (!schoolId) { toast('Selecione uma escola antes de excluir o aluno.'); return; }
      const { data, error } = await db.rpc('delete_student_permanently', {
        p_school_id: schoolId,
        p_student_id: id
      });
      if (error) {
        toast(error.message);
        return;
      }
      deleted = true;
      students = students.filter(item => item.id !== id);
      if (detailStudentId === id) detailStudentId = null;
      render();
      let mediaCleanupFailed = false;
      if (data?.photo_path) {
        try {
          const { error: photoError } = await db.storage.from('student-photos').remove([data.photo_path]);
          if (photoError) mediaCleanupFailed = true;
        } catch (_) { mediaCleanupFailed = true; }
      }
      const attachmentPaths = data?.attachment_paths || [];
      for (let index = 0; index < attachmentPaths.length; index += 100) {
        try {
          const { error: attachmentError } = await db.storage.from('occurrence-attachments').remove(attachmentPaths.slice(index, index + 100));
          if (attachmentError) mediaCleanupFailed = true;
        } catch (_) { mediaCleanupFailed = true; }
      }
      await load();
      toast(mediaCleanupFailed ? 'Aluno e registros excluídos. Alguns arquivos vinculados não puderam ser removidos.' : 'Aluno e registros vinculados excluídos.');
    } catch (error) {
      toast(deleted ? 'Aluno e registros excluídos. Atualize a página para confirmar a lista.' : (error?.message || 'Não foi possível excluir o aluno.'));
    } finally {
      deletingStudentId = null;
    }
  };
});
