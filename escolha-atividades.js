document.addEventListener('DOMContentLoaded',async()=>{
  const by=id=>document.getElementById(id);
  const esc=value=>{const node=document.createElement('span');node.textContent=String(value??'');return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;');};
  const token=decodeURIComponent(location.hash.slice(1)||(location.pathname.match(/^\/escolha-atividades\/([^/]+)\/?$/)?.[1]||''));
  const db=window.supabase.createClient(window.CAROMETRO_RUNTIME_CONFIG.supabaseUrl,window.CAROMETRO_RUNTIME_CONFIG.supabasePublishableKey,{auth:{persistSession:false,autoRefreshToken:false}});
  let verifiedName='',verifiedClass='',options=[],current={},selected={},busy=false,receipt=null;
  const status=text=>{by('status').textContent=text||'';};
  const showResult=(title,description,success=false)=>{
    by('identitySection').classList.add('hidden');by('choiceSection').classList.add('hidden');by('confirmLayer').classList.add('hidden');
    by('resultTitle').textContent=title;by('resultText').textContent=description;
    by('resultSection').classList.remove('hidden');by('resultSection').classList.toggle('unavailable',!success);
    by('resultSymbol').classList.toggle('hidden',!success);status('');
  };
  const chosen=kind=>current?.[kind]?.id||selected[kind];
  const schedule=item=>item.weekday&&item.start&&item.end?`${['','Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'][Number(item.weekday)]} · ${String(item.start).slice(0,5)}–${String(item.end).slice(0,5)}`:'Horário não informado';
  const conflicts=(a,b)=>a?.weekday&&b?.weekday&&a.start&&a.end&&b.start&&b.end&&Number(a.weekday)===Number(b.weekday)&&a.start<b.end&&b.start<a.end;
  const itemFor=kind=>current?.[kind]||options.find(item=>item.id===selected[kind]);
  function renderKind(kind,id){
    const existing=current?.[kind];
    if(existing){by(id).innerHTML=`<article class="activity-option current"><h4>${esc(existing.title)}</h4><small>${esc(schedule(existing))} · Já registrado pela escola.</small></article>`;return;}
    const list=options.filter(item=>item.kind===kind);
    by(id).innerHTML=list.map(item=>{const overlap=conflicts(item,itemFor(kind==='eletiva'?'clube':'eletiva'));const unavailable=item.full||overlap;return `<article class="activity-option ${unavailable?'full':''} ${selected[kind]===item.id?'selected':''}"><h4>${esc(item.title)}</h4>${item.proposal?`<p>${esc(item.proposal)}</p>`:''}<small>${esc(schedule(item))} · ${overlap?'Horário coincide com a outra escolha':item.full?'Vagas esgotadas':`${Math.max(0,Number(item.seats)-Number(item.occupied))} vaga(s) disponível(is)`}</small><button type="button" data-kind="${kind}" data-id="${esc(item.id)}" ${unavailable?'disabled':''}>${unavailable?'Indisponível':selected[kind]===item.id?'Selecionado':'Escolher'}</button></article>`;}).join('')||'<p>Não há atividade disponível para sua turma. Procure a coordenação.</p>';
  }
  function renderOptions(){
    if(conflicts(itemFor('eletiva'),itemFor('clube'))){if(!current.clube)delete selected.clube;else if(!current.eletiva)delete selected.eletiva;}
    renderKind('eletiva','electiveOptions');renderKind('clube','clubOptions');
    by('reviewButton').disabled=!(chosen('eletiva')&&chosen('clube'));
  }
  if(!/^[0-9a-f]{32}$/.test(token)){showResult('Link indisponível','Peça à escola o link atual para escolher Eletiva e Clube.');return;}
  const {data:info,error:infoError}=await db.rpc('cepi_group_choice_link_info',{p_token:token});
  if(infoError){showResult('Não foi possível carregar','Confira sua conexão e tente novamente.');return;}
  if(info?.status!=='open'){showResult('Link indisponível','Peça à escola o link atual para escolher Eletiva e Clube.');return;}
  by('schoolName').textContent=info.school||'Sua escola';
  by('period').textContent=`${info.stage==='medio'?'Ensino Médio':'Ensino Fundamental'} · ${info.semester}º semestre de ${info.year}`;
  by('studentClass').innerHTML='<option value="">Selecione sua turma</option>'+(info.classes||[]).map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
  async function verify(){
    const {data,error}=await db.rpc('cepi_group_choice_verify',{p_token:token,p_class_id:verifiedClass,p_name:verifiedName});
    if(error){status('Não foi possível conferir os dados agora. Tente novamente.');return false;}
    if(data?.status!=='ready'){status('Não encontramos um aluno ativo com esse nome completo nesta turma. Confira os dados ou procure a escola.');return false;}
    options=data.options||[];current=data.current||{};selected={};renderOptions();return true;
  }
  by('identityForm').onsubmit=async event=>{
    event.preventDefault();verifiedName=by('studentName').value.trim();verifiedClass=by('studentClass').value;
    if(!verifiedName||!verifiedClass)return;
    const button=by('identifyButton');button.disabled=true;status('Conferindo seus dados...');
    const okay=await verify();button.disabled=false;if(!okay)return;
    if(current.eletiva&&current.clube){
      showResult('Escolhas já registradas',`Eletiva: ${current.eletiva.title}. Clube: ${current.clube.title}. Se precisar alterar, procure a escola.`,true);
      return;
    }
    status('');by('identitySection').classList.add('hidden');by('choiceSection').classList.remove('hidden');
    by('choiceSection').scrollIntoView({block:'start',behavior:'smooth'});
  };
  by('choiceSection').onclick=event=>{
    const button=event.target.closest('button[data-kind][data-id]');if(!button||button.disabled)return;
    selected[button.dataset.kind]=button.dataset.id;renderOptions();
  };
  by('backButton').onclick=()=>{by('choiceSection').classList.add('hidden');by('identitySection').classList.remove('hidden');status('');};
  by('reviewButton').onclick=()=>{
    const elective=current.eletiva?.title||options.find(item=>item.id===chosen('eletiva'))?.title;
    const club=current.clube?.title||options.find(item=>item.id===chosen('clube'))?.title;
    if(!elective||!club)return;
    by('confirmText').textContent=`Eletiva: ${elective}. Clube: ${club}.`;
    by('confirmLayer').classList.remove('hidden');by('confirmChoice').focus();
  };
  by('cancelChoice').onclick=()=>by('confirmLayer').classList.add('hidden');
  by('confirmChoice').onclick=async()=>{
    if(busy||!chosen('eletiva')||!chosen('clube'))return;
    busy=true;by('confirmChoice').disabled=true;
    const {data,error}=await db.rpc('cepi_group_choice_submit',{p_token:token,p_class_id:verifiedClass,p_name:verifiedName,p_elective_id:chosen('eletiva'),p_club_id:chosen('clube')});
    busy=false;by('confirmChoice').disabled=false;
    if(error){by('confirmLayer').classList.add('hidden');status('Não foi possível registrar as escolhas. Tente novamente.');return;}
    if(data?.status==='chosen'){
      receipt={school:data.school,student:verifiedName,className:by('studentClass').selectedOptions[0]?.textContent,
        elective:data.choices?.eletiva?.title,club:data.choices?.clube?.title,date:data.chosen_at};
      by('receiptStudent').textContent=`${verifiedName} · ${receipt.className}`;
      by('receiptElective').textContent=receipt.elective||'';by('receiptClub').textContent=receipt.club||'';
      by('receiptDate').textContent=`Registrado em ${new Date(receipt.date).toLocaleString('pt-BR')}`;
      by('receipt').classList.remove('hidden');by('downloadReceipt').classList.remove('hidden');
      showResult('Suas escolhas foram registradas!','Guarde o comprovante ou tire um print desta tela.',true);return;
    }
    by('confirmLayer').classList.add('hidden');
    if(data?.status==='full'){await verify();status('Uma atividade ficou sem vagas. Escolha outra opção disponível.');return;}
    if(data?.status==='schedule_conflict'){await verify();status('Os horários dessas atividades coincidem. Escolha outra combinação.');return;}
    if(data?.status==='already_chosen'){await verify();status('Já existe uma escolha registrada para esta etapa. Confira as opções exibidas ou procure a escola.');return;}
    status('Este link ou alguma atividade não está mais disponível. Procure a escola.');
  };
  by('downloadReceipt').onclick=()=>{
    if(!receipt)return;
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=850;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#f1f7ff';ctx.fillRect(0,0,1200,850);
    ctx.fillStyle='#193b66';ctx.fillRect(0,0,1200,125);ctx.fillStyle='#fff';ctx.font='bold 37px sans-serif';ctx.fillText('SISTEMA CARÔMETRO',65,78);
    ctx.fillStyle='#183b66';ctx.font='bold 40px sans-serif';ctx.fillText('Comprovante da escolha',65,205);
    const wrap=(value,y)=>{ctx.font='bold 29px sans-serif';const text=String(value||'');const words=text.split(' ');let line='',lineY=y;for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>1050&&line){ctx.fillText(line,65,lineY);line=word;lineY+=40;}else line=next;}if(line)ctx.fillText(line,65,lineY);};
    ctx.fillStyle='#405f7d';wrap(receipt.school,270);wrap(`${receipt.student} · ${receipt.className}`,350);
    ctx.fillStyle='#2673b3';ctx.font='bold 23px sans-serif';ctx.fillText('ELETIVA',65,445);ctx.fillStyle='#183b66';wrap(receipt.elective,495);
    ctx.fillStyle='#2673b3';ctx.font='bold 23px sans-serif';ctx.fillText('CLUBE',65,605);ctx.fillStyle='#183b66';wrap(receipt.club,655);
    ctx.fillStyle='#5f7289';ctx.font='23px sans-serif';ctx.fillText(`Registrado em ${new Date(receipt.date).toLocaleString('pt-BR')}`,65,785);
    canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='comprovante-eletiva-clube.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);},'image/png');
  };
});
