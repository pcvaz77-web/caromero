(() => {
  'use strict';
  const Dom=window.SiapEssayDom;
  const criteria=[['theme','Tema e gênero'],['structure','Estrutura, margens e parágrafos'],['development','Desenvolvimento das ideias'],['cohesion','Coesão e coerência'],['language','Ortografia e linguagem']];
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let host=null,state=null,remote=null,timer=null,busy=false,message='',loaded=false,revision='',lastBeat=0;
  const send=data=>chrome.runtime.sendMessage(data);
  async function save(){const r=await send({type:'SIAP_ESSAY_STATE_PUT',value:state});if(!r?.ok)throw new Error('Não foi possível preservar a sessão.');}
  async function api(action,body={}){const r=await send({type:'SIAP_ESSAY_API',action,room:state?.room.id,token:state?.room.desktop,body});if(!r?.ok)throw new Error(r?.error||'Serviço de redação indisponível.');return r;}
  function current(){return Dom.snapshot(document,location.pathname);}
  function assertContext(){const now=current();if(!state||now.signature!==state.signature)throw new Error('Turma, bimestre ou coluna mudou. Reabra a sessão correta antes de enviar.');return now;}
  async function refresh(){if(!state)return;remote=await api('status');if(remote.mode!=='essay')throw new Error('A sessão não é de redação.');}
  function draw(){
    if(!host||!loaded)return;
    let now;try{now=current();}catch(e){host.textContent=e.message;return;}
    const changed=!!state&&now.signature!==state.signature;
    const items=(remote?.items||[]).filter(i=>i.kind==='essay'&&!i.discarded);
    const ready=items.filter(i=>i.review?.reviewed&&i.status==='ready'&&now.roster.some(r=>r.id===i.review.studentId&&!r.unavailable));
    const pending=items.filter(i=>!i.review?.reviewed&&i.status!=='discarded');
    const used=new Set();const unique=ready.filter(i=>!used.has(i.review.studentId)&&used.add(i.review.studentId));
    const duplicated=unique.length!==ready.length;
    const applied=new Set(state?.applied||[]);const alreadyFilled=i=>{const row=now.roster.find(r=>r.id===i.review.studentId);return applied.has(i.review.studentId)&&row?.existing&&Number(row.existing.replace(',','.'))===Number(i.review.score);};const unfillable=unique.filter(i=>!now.roster.find(r=>r.id===i.review.studentId)?.canFill);const unsent=unique.filter(i=>now.roster.find(r=>r.id===i.review.studentId)?.canFill&&!alreadyFilled(i));
    host.innerHTML=`<section class="cm-card cm-essay"><h3>Correção de redação</h3><p><strong>${escape(now.context.classroom)} · ${escape(now.context.grade)} · ${escape(now.context.term)}</strong><br>${escape(now.context.subject)} · ${escape(now.cycle)} · nota de 0 a 10</p><p class="cm-note">Abra Notas e a coluna Produção Textual no SIAP. O QR Code conecta o celular à turma; fotografe a redação de cada aluno e confira a nota no celular.</p><p role="status" data-essay-message>${escape(message)}</p>
      ${!state?`<label>Tema da redação<input class="cm-input" data-essay-topic maxlength="500" placeholder="Tema proposto aos alunos"></label><label>Gênero textual<input class="cm-input" data-essay-genre maxlength="100" placeholder="Ex.: texto dissertativo"></label><details><summary>Critérios da coordenação · padrão 2,0 pontos cada</summary><p class="cm-note">Ajuste os pesos para esta correção. A soma deve ser 10,0 pontos.</p>${criteria.map(([key,label])=>`<label>${escape(label)}<input class="cm-input" data-essay-weight="${key}" type="number" min="0" max="10" step="0.1" value="2"></label>`).join('')}<button class="cm-btn cm-full" type="button" data-essay-action="default">Usar configuração padrão</button></details><button class="cm-btn cm-primary cm-full" type="button" data-essay-action="start">Gerar QR Code para corrigir redações</button>`:`
      ${changed?'<div class="cm-alert">A turma ou a coluna mudou. Volte à mesma página antes de enviar.</div>':`<div data-essay-qr></div><p class="cm-note">Leia este QR Code no celular. Ele expira com a sessão; não o compartilhe.</p>`}
      <p><strong>${ready.length} redação(ões) conferida(s)</strong> · ${pending.length} para conferir · ${unique.filter(alreadyFilled).length} nota(s) preenchida(s) no SIAP.</p>
      ${unfillable.length?`<div class="cm-alert">${unfillable.length} redação(ões) conferida(s) sem campo de nota utilizável no SIAP. A correção permanece disponível; confira esses alunos no SIAP. As notas dos demais podem ser preenchidas.</div>`:''}
      ${duplicated?'<div class="cm-alert">Há duas redações confirmadas para o mesmo aluno. Corrija a duplicidade no celular antes de enviar.</div>':''}
      ${items.length?`<details><summary>Resultados da turma</summary>${items.map(i=>`<p>${escape(now.roster.find(r=>r.id===(i.review?.studentId||i.selectedStudentId))?.name||'Aluno não encontrado')} — ${i.review?.reviewed?`${Number(i.review.score).toFixed(1).replace('.',',')} · conferida`:i.status==='ready'?'conferir no celular':i.status==='error'?'erro de leitura':i.status==='processing'?'analisando':'aguardando'}</p>`).join('')}</details>`:''}
      <label class="cm-note"><input type="checkbox" data-essay-overwrite> Substituir notas já existentes desses alunos após conferência</label>
      <button class="cm-btn cm-primary cm-full" type="button" data-essay-action="send" ${changed||duplicated||!unsent.length?'disabled':''}>Enviar ${unsent.length} nota(s) conferida(s) para o SIAP</button><p class="cm-note">Aguarde a confirmação de gravação de cada nota pelo SIAP. Depois, confira a grade e use o botão do SIAP para enviar ao SIGE.</p>
      <button class="cm-btn cm-full" type="button" data-essay-action="close">Encerrar e apagar capturas</button>`}</section>`;
    if(state&&!changed&&window.qrcode){const qr=qrcode(0,'M');qr.addData(`${SiapExamConfig.origin}/essay.html#session=${state.room.id}&token=${state.room.mobile}`);qr.make();host.querySelector('[data-essay-qr]').innerHTML=qr.createSvgTag({cellSize:4,margin:16,scalable:true});}
    host.querySelector('[data-essay-action=default]')?.addEventListener('click',()=>{host.querySelectorAll('[data-essay-weight]').forEach(input=>input.value='2');message='Critérios padrão restaurados.';host.querySelector('[data-essay-message]').textContent=message;});
    host.querySelector('[data-essay-action=start]')?.addEventListener('click',()=>action(async()=>{
      const topic=host.querySelector('[data-essay-topic]').value.trim(),genre=host.querySelector('[data-essay-genre]').value.trim();
      if(!topic||!genre)throw new Error('Informe tema e gênero antes de gerar o QR Code.');
      const rubric=criteria.map(([key])=>({key,max:Number(host.querySelector(`[data-essay-weight="${key}"]`).value)}));
      if(rubric.some(item=>!Number.isFinite(item.max)||item.max<0||item.max>10||Math.round(item.max*10)!==item.max*10)||Math.round(rubric.reduce((sum,item)=>sum+item.max,0)*10)!==100)throw new Error('Ajuste os critérios: cada peso deve ter uma casa decimal e a soma deve ser 10,0.');
      const snapshot=current(),roster=snapshot.roster.filter(r=>!r.unavailable).map(r=>({id:r.id,name:r.name}));
      if(!roster.length)throw new Error('Não há alunos disponíveis nesta turma.');
      const room=await api('create',{mode:'essay',context:`${snapshot.context.classroom} · ${snapshot.context.term} · ${snapshot.cycle}`,mobileWorkflow:true,essay:{topic,genre,rubric}});
      state={room,signature:snapshot.signature,topic,genre,applied:[]};await save();
      try{await api('roster',{binding:snapshot.signature,roster});await refresh();message='QR Code pronto. Escolha o aluno no celular e fotografe a redação.';}
      catch(e){await api('close').catch(()=>{});state=null;await save();throw e;}
    }));
    host.querySelector('[data-essay-action=send]')?.addEventListener('click',()=>action(async()=>{
      const snapshot=assertContext(),overwrite=host.querySelector('[data-essay-overwrite]')?.checked===true;
      await refresh();const records=(remote.items||[]).filter(i=>{if(i.kind!=='essay'||i.discarded||i.status!=='ready'||!i.review?.reviewed)return false;const row=snapshot.roster.find(r=>r.id===i.review.studentId);return !!row?.canFill&&(!state.applied.includes(i.review.studentId)||!row.existing||Number(row.existing.replace(',','.'))!==Number(i.review.score));});
      const ids=records.map(i=>i.review.studentId);if(new Set(ids).size!==ids.length)throw new Error('Há resultados duplicados para um aluno. Resolva antes de enviar.');
      const entries=records.map(i=>({studentId:i.review.studentId,score:i.review.score}));
      Dom.preflight(snapshot,entries,overwrite);
      for(const entry of entries){await Dom.fill(snapshot,[entry]);state.applied=[...new Set([...state.applied,entry.studentId])];await save();}
      message=`${entries.length} nota(s) gravada(s) em Produção Textual pelo SIAP. Confira a grade antes de sair.`;
    }));
    host.querySelector('[data-essay-action=close]')?.addEventListener('click',()=>action(async()=>{await api('close');state=null;remote=null;await save();message='Sessão encerrada e capturas apagadas.';}));
  }
  async function action(fn){if(busy)return;busy=true;try{await fn();}catch(e){message=e.message||'Não foi possível concluir.';}finally{busy=false;revision='';draw();}}
  async function tick(){clearTimeout(timer);if(!host?.isConnected)return;try{if(state){if(Date.now()-lastBeat>30000){await api('heartbeat');lastBeat=Date.now();}await refresh();const next=JSON.stringify({signature:current().signature,items:remote.items,applied:state.applied});if(next!==revision){revision=next;draw();}}}catch(e){message=e.message;draw();}timer=setTimeout(tick,3500);}
  window.SiapEssayPanel={
    isBusy(){return busy;},
    resetAccount(){clearTimeout(timer);state=null;remote=null;host=null;loaded=false;lastBeat=0;},
    mount(container){if(host?.isConnected&&host.parentElement===container)return;clearTimeout(timer);host=document.createElement('div');host.className='cm-exam';container.replaceChildren(host);host.textContent='Preparando a correção de redação…';loaded=false;send({type:'SIAP_ESSAY_STATE_GET'}).then(async r=>{state=r?.value||null;if(state){try{await refresh();}catch(e){message=e.message;}}loaded=true;draw();tick();}).catch(e=>{loaded=true;message=e.message;draw();});}
  };
})();
