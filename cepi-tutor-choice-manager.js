document.addEventListener('DOMContentLoaded', () => {
  const by = id => document.getElementById(id);
  const esc = value => { const node=document.createElement('span'); node.textContent=String(value??''); return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
  const schoolId = () => window.getActiveSchoolId?.();
  const choiceUrl = token => `${location.origin}/escolha-tutor.html#${encodeURIComponent(token)}`;
  const roleName = role => ({teacher:'Professor(a)',coordinator:'Coordenador(a)',school_admin:'Administrador(a)',secretary:'Secretário(a)'})[role] || 'Usuário';
  const style=document.createElement('style');
  style.textContent=`.cepi-choice-dialog{width:min(920px,calc(100vw - 24px));max-height:90dvh;display:flex;flex-direction:column}.cepi-choice-dialog>.form{overflow:auto}.cepi-choice-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.cepi-choice-picks{max-height:240px;overflow:auto;border:1px solid #d8e1f1;border-radius:10px;padding:8px}.cepi-choice-picks label{display:flex;align-items:center;gap:9px;padding:7px;border-radius:7px}.cepi-choice-picks label:hover{background:#f3f7ff}.cepi-choice-picks input{width:18px;min-height:0}.cepi-choice-links{display:grid;gap:12px;margin-top:18px}.cepi-choice-link{padding:15px;border:1px solid #d8e1f1;border-radius:12px;background:#f8faff}.cepi-choice-link b,.cepi-choice-link small{display:block}.cepi-choice-link small{color:#667085;margin:5px 0 10px}.cepi-choice-link-actions{display:flex;flex-wrap:wrap;gap:8px}.cepi-choice-qr{padding:15px;background:white;display:inline-block;margin-top:12px;border-radius:10px}.cepi-choice-photo{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.cepi-choice-photo img{width:90px;height:90px;object-fit:cover;border-radius:50%}@media(max-width:640px){.cepi-choice-grid{grid-template-columns:1fr}}`;
  document.head.appendChild(style);
  const modal=document.createElement('div'); modal.className='modal-bg cepi-modal hidden'; modal.id='cepiChoiceManagerModal';
  modal.innerHTML=`<section class="modal cepi-choice-dialog"><div class="modal-head"><div><h3>Links para escolher tutor</h3><div class="meta">Crie um link para cada grupo de turmas e escolha quem aparecerá nele.</div></div><button class="close" type="button" data-close-choice aria-label="Fechar">×</button></div><div class="form"><form id="cepiChoiceCreateForm"><div class="field"><label for="cepiChoiceLabel">Nome do link</label><input id="cepiChoiceLabel" maxlength="100" placeholder="Ex.: Ensino Médio" required></div><div class="cepi-choice-grid"><div><b>Turmas deste link</b><div id="cepiChoiceClasses" class="cepi-choice-picks"></div></div><div><b>Pessoas disponíveis como tutor</b><div id="cepiChoiceMembers" class="cepi-choice-picks"></div></div></div><div class="actions"><button id="cepiChoiceCreate" class="btn primary" type="submit">Gerar link e QR Code</button></div></form><p id="cepiChoiceManagerStatus" class="meta" role="status"></p><div id="cepiChoiceLinks" class="cepi-choice-links"></div></div></section>`;
  document.body.appendChild(modal);
  const photoModal=document.createElement('div'); photoModal.className='modal-bg cepi-modal hidden'; photoModal.id='cepiChoicePhotoModal';
  photoModal.innerHTML=`<section class="modal small"><div class="modal-head"><h3>Minha foto de tutor</h3><button class="close" type="button" data-close-photo aria-label="Fechar">×</button></div><div class="form"><p>Esta foto aparecerá aos alunos nos links em que você estiver disponível.</p><div id="cepiChoicePhotoPreview" class="cepi-choice-photo"></div><div class="field"><label for="cepiChoicePhotoFile">Escolher foto (JPG, PNG ou WebP; até 2 MB)</label><input id="cepiChoicePhotoFile" type="file" accept="image/jpeg,image/png,image/webp"></div><div class="actions"><button id="cepiChoicePhotoSave" class="btn primary" type="button">Salvar foto</button></div><p id="cepiChoicePhotoStatus" class="meta" role="status"></p></div></section>`;
  document.body.appendChild(photoModal);
  modal.querySelectorAll('[data-close-choice]').forEach(button=>button.onclick=()=>modal.classList.add('hidden'));
  photoModal.querySelectorAll('[data-close-photo]').forEach(button=>button.onclick=()=>photoModal.classList.add('hidden'));
  let candidates=[],links=[],myTutor=null,myMember=null;
  const managerStatus = value => {by('cepiChoiceManagerStatus').textContent=value;};
  function showQr(container,url){
    container.innerHTML='';
    if(typeof window.qrcode!=='function'){container.textContent='QR Code indisponível neste momento.';return;}
    const qr=window.qrcode(0,'M');qr.addData(url);qr.make();
    container.innerHTML=qr.createSvgTag(5,4);
    container.querySelector('svg')?.setAttribute('aria-label','QR Code do link para escolher tutor');
    const download=document.createElement('a');download.href=qr.createDataURL(5,4);
    download.download='qr-escolha-tutor.gif';download.textContent='Baixar QR Code';
    download.style.cssText='display:block;margin-top:10px;font-weight:800;color:#236fae';
    container.appendChild(download);
  }
  function renderLinks(){
    by('cepiChoiceLinks').innerHTML=links.length?links.map(link=>{
      const classNames=(link.class_ids||[]).map(id=>classes.find(item=>item.id===id)?.name).filter(Boolean);
      return `<article class="cepi-choice-link" data-link="${esc(link.id)}"><b>${esc(link.label)} ${link.active?'':'· Encerrado'}</b><small>${esc(classNames.join(', '))} · ${(link.member_ids||[]).length} pessoa(s)</small><div class="cepi-choice-link-actions"><button class="btn secondary" type="button" data-copy="${esc(link.id)}">Copiar link</button><button class="btn secondary" type="button" data-qr="${esc(link.id)}">Mostrar QR Code</button><button class="btn secondary" type="button" data-toggle="${esc(link.id)}">${link.active?'Encerrar link':'Reabrir link'}</button></div><div class="cepi-choice-qr hidden" data-qr-display="${esc(link.id)}"></div></article>`;
    }).join(''):'<p class="meta">Nenhum link criado ainda.</p>';
  }
  async function loadLinks(){
    const {data,error}=await db.rpc('list_cepi_tutor_choice_links',{p_school_id:schoolId()});
    if(error){managerStatus(error.message);return;}
    links=Array.isArray(data)?data:[];renderLinks();
  }
  async function openManager(){
    if(!schoolId())return;
    modal.classList.remove('hidden');managerStatus('Carregando...');
    const {data,error}=await db.rpc('list_cepi_tutor_candidates',{p_school_id:schoolId()});
    if(error){managerStatus(error.message);return;}
    candidates=data||[];
    by('cepiChoiceClasses').innerHTML=classes.map(item=>`<label><input type="checkbox" value="${esc(item.id)}">${esc(item.name)}</label>`).join('');
    by('cepiChoiceMembers').innerHTML=candidates.map(item=>`<label><input type="checkbox" value="${esc(item.member_id)}"><span>${esc(item.full_name||item.email)} <small>· ${esc(roleName(item.role))}</small></span></label>`).join('');
    await loadLinks();managerStatus('Selecione as turmas e as pessoas que aparecerão neste link.');
  }
  by('cepiChoiceCreateForm').onsubmit=async event=>{
    event.preventDefault();
    const classIds=[...by('cepiChoiceClasses').querySelectorAll('input:checked')].map(input=>input.value);
    const memberIds=[...by('cepiChoiceMembers').querySelectorAll('input:checked')].map(input=>input.value);
    if(!classIds.length||!memberIds.length){managerStatus('Selecione ao menos uma turma e uma pessoa.');return;}
    const button=by('cepiChoiceCreate');button.disabled=true;managerStatus('Gerando link...');
    const {error}=await db.rpc('create_cepi_tutor_choice_link',{p_school_id:schoolId(),p_label:by('cepiChoiceLabel').value.trim(),p_class_ids:classIds,p_member_ids:memberIds});
    button.disabled=false;
    if(error){managerStatus(error.message);return;}
    by('cepiChoiceCreateForm').reset();await loadLinks();managerStatus('Link criado. Copie ou mostre o QR Code para compartilhar.');
  };
  by('cepiChoiceLinks').onclick=async event=>{
    const button=event.target.closest('button');if(!button)return;
    const id=button.dataset.copy||button.dataset.qr||button.dataset.toggle;
    const link=links.find(item=>item.id===id);if(!link)return;
    if(button.dataset.copy){try{await navigator.clipboard.writeText(choiceUrl(link.token));managerStatus('Link copiado.');}catch{managerStatus(`Copie este link: ${choiceUrl(link.token)}`);}return;}
    if(button.dataset.qr){const box=by('cepiChoiceLinks').querySelector(`[data-qr-display="${id}"]`);box.classList.toggle('hidden');if(!box.classList.contains('hidden'))showQr(box,choiceUrl(link.token));return;}
    if(!confirm(link.active?'Encerrar este link? Os alunos ainda não atribuídos não poderão usá-lo.':'Reabrir este link?'))return;
    const {error}=await db.rpc('set_cepi_tutor_choice_link_active',{p_school_id:schoolId(),p_link_id:id,p_active:!link.active});
    if(error){managerStatus(error.message);return;}await loadLinks();managerStatus('Link atualizado.');
  };
  async function refreshMyTutor(){
    const activeSchool=schoolId();if(!activeSchool)return;
    const {data:{user}}=await db.auth.getUser();if(!user)return;
    const {data:member}=await db.from('school_members').select('id').eq('school_id',activeSchool).eq('user_id',user.id).eq('status','active').maybeSingle();
    myMember=member?.id||null;myTutor=null;
    if(myMember){const {data}=await db.from('cepi_tutors').select('id,photo_path').eq('school_id',activeSchool).eq('member_id',myMember).eq('active',true).maybeSingle();myTutor=data||null;}
    by('cepiChoiceMyPhoto').classList.toggle('hidden',!myTutor);
  }
  by('cepiChoicePhotoSave').onclick=async()=>{
    const file=by('cepiChoicePhotoFile').files?.[0],status=by('cepiChoicePhotoStatus');
    if(!file||!myTutor||!myMember){status.textContent='Escolha uma foto.';return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2097152){status.textContent='Use JPG, PNG ou WebP de até 2 MB.';return;}
    const button=by('cepiChoicePhotoSave');button.disabled=true;status.textContent='Enviando foto...';
    const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
    const path=`${schoolId()}/${myMember}/${crypto.randomUUID()}.${extension}`;
    const {error:uploadError}=await db.storage.from('cepi-tutor-photos').upload(path,file,{contentType:file.type,upsert:false});
    if(uploadError){status.textContent=uploadError.message;button.disabled=false;return;}
    const {error}=await db.rpc('set_my_cepi_tutor_photo',{p_school_id:schoolId(),p_photo_path:path});
    if(error){await db.storage.from('cepi-tutor-photos').remove([path]);status.textContent=error.message;button.disabled=false;return;}
    const oldPath=myTutor.photo_path;myTutor.photo_path=path;
    if(oldPath)await db.storage.from('cepi-tutor-photos').remove([oldPath]);
    const {data}=db.storage.from('cepi-tutor-photos').getPublicUrl(path);
    by('cepiChoicePhotoPreview').innerHTML=`<img src="${esc(data.publicUrl)}" alt="Minha foto de tutor">`;
    status.textContent='Foto salva.';button.disabled=false;
  };
  const managerButton=document.createElement('button');managerButton.id='cepiChoiceManagerButton';managerButton.type='button';managerButton.className='btn secondary';managerButton.textContent='Links para escolha';
  by('cepiManagementActions')?.appendChild(managerButton);managerButton.onclick=openManager;
  const photoButton=document.createElement('button');photoButton.id='cepiChoiceMyPhoto';photoButton.type='button';photoButton.className='btn secondary hidden';photoButton.textContent='Minha foto de tutor';
  by('cepiTutoring')?.querySelector('.cepi-toolbar')?.appendChild(photoButton);
  photoButton.onclick=async()=>{await refreshMyTutor();if(!myTutor)return;photoModal.classList.remove('hidden');by('cepiChoicePhotoStatus').textContent='';by('cepiChoicePhotoFile').value='';
    const path=myTutor.photo_path;by('cepiChoicePhotoPreview').innerHTML=path?`<img src="${esc(db.storage.from('cepi-tutor-photos').getPublicUrl(path).data.publicUrl)}" alt="Minha foto de tutor">`:'<span>Sem foto cadastrada.</span>';};
  by('openTutoring')?.addEventListener('click',()=>setTimeout(refreshMyTutor,1000));
});
