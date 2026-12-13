document.addEventListener('DOMContentLoaded', async () => {
  const by=id=>document.getElementById(id);
  const esc=value=>{const node=document.createElement('span');node.textContent=String(value??'');return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;');};
  const token=decodeURIComponent(location.hash.slice(1) || (location.pathname.match(/^\/(?:tutor|tutoria)\/([^/]+)\/?$/)?.[1] || ''));
  const db=window.supabase.createClient(window.CAROMETRO_RUNTIME_CONFIG.supabaseUrl,window.CAROMETRO_RUNTIME_CONFIG.supabasePublishableKey,{auth:{persistSession:false,autoRefreshToken:false}});
  let selectedTutor=null,verifiedName='',verifiedClass='',choosing=false,receipt=null,receiptBlob=null,receiptUrl=null,visibleTutors=[];
  const status=text=>{by('status').textContent=text;};
  const showResult=(title,text,success=false)=>{
    by('identitySection').classList.add('hidden');by('tutorsSection').classList.add('hidden');by('confirmLayer').classList.add('hidden');
    by('resultTitle').textContent=title;by('resultText').textContent=text;
    if(!success && by('schoolName').textContent==='Carregando escola…')by('schoolName').textContent='';
    by('resultSection').classList.remove('hidden');by('resultSymbol').classList.toggle('hidden',!success);
    by('resultSection').classList.toggle('unavailable',title.includes('indisponível'));
    by('generateReceipt').classList.toggle('hidden',!receipt);status('');
  };
  const renderTutors=tutors=>{
    visibleTutors=tutors||[];
    by('tutorGrid').innerHTML=visibleTutors.map(tutor=>{
      const photo=tutor.photo_path?db.storage.from(tutor.photo_bucket==='profile-photos'?'profile-photos':'cepi-tutor-photos').getPublicUrl(tutor.photo_path).data.publicUrl:null;
      const avatar=photo?`<img class="tutor-photo" src="${esc(photo)}" alt="Foto de ${esc(tutor.name)}">`:`<span class="tutor-photo" aria-hidden="true">${esc((tutor.name||'T').trim().charAt(0).toUpperCase())}</span>`;
      const full=tutor.full===true;
      return `<article class="tutor-card ${full?'tutor-card-full':''}" ${full?'aria-disabled="true"':''}>${avatar}<div class="tutor-name">${esc(tutor.name)}</div>${full?'<p class="tutor-full-message">Limite de tutorandos atingido.</p>':''}<button type="button" data-tutor="${esc(tutor.id)}" ${full?'disabled':''}>${full?'Indisponível':'Escolher tutor'}</button></article>`;
    }).join('');
  };
  by('tutorGrid').onclick=event=>{
    const button=event.target.closest('button[data-tutor]');if(!button||button.disabled)return;
    selectedTutor=visibleTutors.find(item=>item.id===button.dataset.tutor&&!item.full);if(!selectedTutor)return;
    by('confirmText').textContent=`Você escolheu ${selectedTutor.name} como tutor.`;
    by('confirmLayer').classList.remove('hidden');by('confirmChoice').focus();
  };
  if(!/^(?:[0-9a-f]{32}|[A-Za-z0-9_-]{22})$/.test(token)){showResult('Link indisponível','Peça à escola um link válido para escolher seu tutor.');return;}
  const {data:info,error:infoError}=await db.rpc('cepi_choice_link_info',{p_token:token});
  if(infoError){showResult('Não foi possível carregar','Verifique sua conexão e abra o link novamente.');return;}
  if(info?.status!=='open'){showResult('Link pausado ou indisponível','Procure a coordenação da escola para receber o link atual.');return;}
  by('schoolName').textContent=info.school||'Sua escola';by('linkLabel').textContent=info.label||'';
  by('studentClass').innerHTML='<option value="">Selecione sua turma</option>'+(info.classes||[]).map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
  by('identityForm').onsubmit=async event=>{
    event.preventDefault();status('');
    const name=by('studentName').value.trim(),classId=by('studentClass').value;
    if(!name||!classId)return;
    const button=by('identifyButton');button.disabled=true;
    const {data,error}=await db.rpc('cepi_choice_verify',{p_token:token,p_class_id:classId,p_name:name});
    button.disabled=false;
    if(error){status('Não foi possível conferir seus dados agora. Tente novamente.');return;}
    if(data?.status==='already_chosen'){showResult('Tutor já escolhido','Este cadastro já possui um tutor. Se precisar corrigir a escolha, procure a coordenação.',true);return;}
    if(data?.status!=='ready'){status('Não encontramos um aluno ativo com esse nome completo nesta turma. Confira os dados ou procure a escola.');return;}
    if(!data.tutors?.length){status('Não há tutores disponíveis neste link no momento. Procure a escola.');return;}
    verifiedName=name;verifiedClass=classId;
    renderTutors(data.tutors);
    by('identitySection').classList.add('hidden');by('tutorsSection').classList.remove('hidden');
    by('tutorsSection').scrollIntoView({block:'start',behavior:'smooth'});
  };
  by('backIdentity').onclick=()=>{by('tutorsSection').classList.add('hidden');by('identitySection').classList.remove('hidden');selectedTutor=null;};
  by('cancelChoice').onclick=()=>{by('confirmLayer').classList.add('hidden');selectedTutor=null;};
  by('confirmChoice').onclick=async()=>{
    if(choosing||!selectedTutor)return;choosing=true;by('confirmChoice').disabled=true;
    const {data,error}=await db.rpc('cepi_choice_submit',{p_token:token,p_class_id:verifiedClass,p_name:verifiedName,p_tutor_id:selectedTutor.id});
    choosing=false;by('confirmChoice').disabled=false;
    if(error){by('confirmLayer').classList.add('hidden');status('Não foi possível registrar a escolha agora. Tente novamente.');return;}
    if(data?.status==='chosen'){
      receipt=data.receipt||null;
      showResult('Seu tutor foi selecionado!','Sua escolha foi registrada. Gere seu comprovante e guarde a imagem.',true);
      return;
    }
    if(data?.status==='already_chosen'){showResult('Tutor já escolhido','Este cadastro já possui um tutor. Se precisar corrigir a escolha, procure a coordenação.',true);return;}
    if(data?.status==='full'){
      by('confirmLayer').classList.add('hidden');selectedTutor=null;
      const refreshed=await db.rpc('cepi_choice_verify',{p_token:token,p_class_id:verifiedClass,p_name:verifiedName});
      if(!refreshed.error&&refreshed.data?.status==='ready')renderTutors(refreshed.data.tutors);
      status('Este tutor atingiu o limite de tutorandos. Escolha outro.');return;
    }
    by('confirmLayer').classList.add('hidden');status('Este link ou tutor não está mais disponível. Procure a escola.');
  };
  by('generateReceipt').onclick=async()=>{
    if(!receipt)return;
    const button=by('generateReceipt');button.disabled=true;
    by('receiptStatus').textContent='Preparando a imagem...';
    try{
      if(!receiptBlob){
        const photo=receipt.photo_path?db.storage.from(receipt.photo_bucket==='profile-photos'?'profile-photos':'cepi-tutor-photos').getPublicUrl(receipt.photo_path).data.publicUrl:null;
        receiptBlob=await window.CarometroTutorReceipt.createImage(receipt,photo);
      }
      if(receiptUrl)URL.revokeObjectURL(receiptUrl);
      receiptUrl=URL.createObjectURL(receiptBlob);
      by('receiptImage').src=receiptUrl;
      by('receiptSection').classList.remove('hidden');
      by('receiptStatus').textContent='Imagem pronta. Você pode tirar um print, compartilhar ou baixar.';
      by('receiptSection').scrollIntoView({block:'start',behavior:'smooth'});
    }catch{by('receiptStatus').textContent='Não foi possível gerar a imagem agora. Tente novamente.';by('receiptSection').classList.remove('hidden');}
    finally{button.disabled=false;}
  };
  by('downloadReceipt').onclick=()=>{if(receiptBlob)window.CarometroTutorReceipt.download(receiptBlob);};
  by('shareReceipt').onclick=async()=>{
    if(!receiptBlob)return;
    try{
      const shared=await window.CarometroTutorReceipt.share(receiptBlob);
      if(!shared){window.CarometroTutorReceipt.download(receiptBlob);by('receiptStatus').textContent='Seu aparelho não oferece compartilhamento direto. A imagem foi baixada.';}
    }catch(error){if(error?.name!=='AbortError')by('receiptStatus').textContent='Não foi possível compartilhar. Use “Baixar imagem”.';}
  };
});
