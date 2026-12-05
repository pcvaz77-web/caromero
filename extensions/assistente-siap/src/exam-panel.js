(() => {
  'use strict';
  const Core = window.SiapExamCore, Dom = window.SiapExamDom;
  let host, state = null, snapshot, remote = null, timer, heartbeatAt = 0, loading = true, processing = false, applying = false;
  let message = '', blocked = false, rendered = '', attemptedContext = '', contextPaused = false, connectionLost = false;
  const drafts = new Map();
  function keepEdits() {
    host?.querySelectorAll('textarea,select,input').forEach(el => {
      if (el.hasAttribute('data-exam-confirm')) return;
      const key = (el.closest('[data-exam-item]')?.dataset.examItem || '') + ':' + [...el.attributes].filter(a => a.name.startsWith('data-exam-')).map(a => a.name + '=' + a.value).join('|');
      if (key !== ':') drafts.set(key, el.type === 'checkbox' ? el.checked : el.value);
    });
  }
  function restoreEdits() {
    host?.querySelectorAll('textarea,select,input').forEach(el => {
      const key = (el.closest('[data-exam-item]')?.dataset.examItem || '') + ':' + [...el.attributes].filter(a => a.name.startsWith('data-exam-')).map(a => a.name + '=' + a.value).join('|');
      if (drafts.has(key)) { if (el.type === 'checkbox') el.checked = drafts.get(key); else el.value = drafts.get(key); }
    });
  }
  const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const send = data => chrome.runtime.sendMessage(data);
  const save = async () => { const result = await send({ type: 'SIAP_EXAM_STATE_PUT', value: state }); if (!result?.ok) throw new Error('Não foi possível preservar a sessão.'); };
  const api = async (action, body = {}) => {
    const result = await send({ type: 'SIAP_EXAM_API', action, room: state?.room.id, token: state?.room.desktop, body });
    if (!result?.ok) { if ([401, 403, 410].includes(result?.status)) blocked = true; throw new Error(result?.error || 'Serviço de correção indisponível.'); }
    return result;
  };
  const revision = data => JSON.stringify({key:data?.key,items:(data?.items||[]).map(i=>({id:i.id,kind:i.kind,status:i.status,discarded:!!i.discarded,selectedStudentId:i.selectedStudentId,result:i.result,review:i.review}))});
  const appliedIds = (signature, call) => state?.appliedByCall?.[signature]?.[call] || (call === 1 ? state?.applied?.[signature] || [] : []);
  function current() { return Dom.snapshot(document, location.pathname); }
  function matches(now) { if (remote?.mobileWorkflow || state?.mobileWorkflow) return !!state && now.mode === 'entry' && now.signature === state.signature; return state && (now.signature === state.signature || (now.mode === 'selection' && now.scope === state.scope && (!state.queue || state.queue.phase === 'done'))); }
  function canAdopt(now) { if (remote?.mobileWorkflow || state?.mobileWorkflow) return false; return state && now.mode === 'entry' && (now.base === state.base || (state.awaitingEvaluation && now.scope === state.scope)); }
  function assertContext() { const now = current(); if (!matches(now)) throw new Error('A turma ou avaliação mudou. Confira o contexto antes de continuar.'); return now; }
  const paymentBlocked = text => text.includes('não autorizou o uso desse recurso por falta de pagamento da escola');
  function notify(text) { message = text; host?.querySelectorAll('[data-exam-message]').forEach(el => { el.textContent = text; el.dataset.state = paymentBlocked(text) ? 'error' : ''; }); }
  async function action(fn) {
    if (processing || applying) return;
    processing = true;
    try { await fn(); } catch (e) { notify(e.message); }
    finally { processing = false; draw(); }
  }
  function draw() {
    if (!host || loading) return;
    const focused = host.contains(document.activeElement) ? document.activeElement : null;
    const focusItem = focused?.closest('[data-exam-item]')?.dataset.examItem;
    const focusAttr = focused && [...focused.attributes].find(a=>a.name.startsWith('data-exam'));
    const selection = focused?.tagName==='TEXTAREA' ? [focused.selectionStart,focused.selectionEnd] : null;
    const openDetails = [...host.querySelectorAll('details')].map(el=>el.open);
    keepEdits();
    try { snapshot = current(); } catch (e) { host.textContent = e.message; return; }
    const changed = state && !matches(snapshot), selecting = snapshot.mode === 'selection';
    const preservedCards = (remote?.items || []).filter(item => item.kind === 'student' && !item.discarded).length;
    const rows = (remote?.items || []).filter(i => i.kind === 'student' && !i.discarded);
    const official = (remote?.items || []).filter(i => i.kind === 'official' && i.result && !i.discarded).at(-1);
    host.innerHTML = `<section class="cm-card"><h3>Correção de Provas</h3><p>${escape(snapshot.label)}<br><strong>${selecting ? 'Identificar disciplinas pelo gabarito' : `${escape(snapshot.context.subject)} · ${snapshot.context.total} questões`}</strong></p>
      <p data-exam-message data-state="${paymentBlocked(message) ? 'error' : ''}" role="status">${escape(message)}</p>
      ${!state ? '<p>Abra a avaliação com a disciplina e a lista de alunos. O celular receberá esses dados para a correção.</p><button class="cm-btn cm-primary" data-exam="start" type="button">Conectar celular por QR Code</button>' : `
      ${changed ? `<p>A página mudou. As capturas e o preenchimento estão pausados.</p>${canAdopt(snapshot) ? '<button class="cm-btn" type="button" data-exam="adopt">Conferi: vincular esta avaliação às capturas</button>' : `<p><strong>${preservedCards} prova(s) já enviada(s) continuam preservadas.</strong> Abra novamente a mesma avaliação no SIAP para retomar a leitura pelo celular. Nenhuma prova foi apagada.</p>`}` : ''}
      ${changed && canAdopt(snapshot) && official ? `<p>Confira abaixo as disciplinas e suas quantidades. Ajuste o gabarito somente se a leitura estiver errada; depois vincule a avaliação.</p>${keyForm(official)}` : ''}
      ${!changed && !blocked ? `<details ${!remote?.key ? 'open' : ''}><summary>QR Code de conexão</summary><div data-exam-qr></div><p>Leia uma vez no celular. Expira em ${new Date(state.room.expires).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Não compartilhe este QR Code.</p></details>` : ''}
      ${!changed && !blocked && remote?.key ? `<button class="cm-btn cm-primary" type="button" data-exam="continueCapture">Continuar fotografando provas no celular</button><p>${preservedCards} prova(s) preservada(s). Este botão retoma a mesma sessão; não cria outro lote nem apaga provas já enviadas.</p>` : ''}
      <button class="cm-btn" type="button" data-exam="close">Encerrar e apagar capturas</button>
      ${blocked && !changed ? '<button class="cm-btn" type="button" data-exam="reconnect">Verificar conexão e acesso</button>' : ''}
      ${state.queue && state.queue.phase !== 'done' && (changed || blocked) ? `<p>Há um lote pausado. Reabra a mesma avaliação no SIAP e verifique a conexão para continuar.</p><button class="cm-btn" type="button" data-exam="cancelBatch">Cancelar restante do lote</button>` : ''}
      ${!changed && !blocked ? `<p>${remote?.key ? 'Gabarito confirmado. Fotografe os cartões dos alunos.' : 'Faça a leitura e confira o gabarito no celular. Os resultados aparecerão aqui para o lançamento final.'}</p>
      ${official ? `<details><summary>Gabarito e ajustes pelo computador</summary>${keyForm(official)}</details>` : ''}
      ${selecting && remote?.key ? selectionForm() : ''}
      ${(remote?.items || []).filter(i => !i.discarded && ['queued', 'processing', 'error'].includes(i.status)).map(i => `<p>${i.kind === 'official' ? 'Gabarito' : 'Prova'}: ${escape(i.error || (i.status === 'processing' ? 'lendo a foto…' : 'na fila'))} ${i.status === 'error' ? `<button type="button" class="cm-btn" data-exam-retry="${i.id}">Tentar ler novamente</button><button type="button" class="cm-btn" data-exam-discard="${i.id}">Descartar</button>` : ''}</p>`).join('')}
      ${selecting ? `<p>${rows.length} prova(s) recebida(s). Abra a avaliação para associar os alunos e conferir os acertos. As fotos continuam na mesma sessão.</p>` : rows.filter(i => i.result).map(studentForm).join('')}
      ${remote?.key && !selecting ? `<hr><label>Chamada <select data-exam-call><option value="1">1ª chamada</option><option value="2">2ª chamada</option></select></label>
      <details><summary>Possíveis faltas — confirme somente quem realmente faltou</summary><p>Esta lista mostra apenas alunos sem prova identificada e sem acerto, presença ou falta já registrados nesta chamada. Marcar a caixa lança falta. Sem foto não significa falta.</p>${pendingStudents(rows).map(r => `<label class="cm-exam-absence"><input type="checkbox" data-exam-absent="${escape(r.id)}"> ${escape(r.name)}</label>`).join('') || '<p>Nenhum aluno sem prova e sem lançamento nesta chamada.</p>'}</details>
      <p data-exam-summary role="status"></p>
      <p data-exam-ready role="status"></p><p data-exam-message data-state="${paymentBlocked(message) ? 'error' : ''}" role="status">${escape(message)}</p>
      ${state.queue && state.queue.phase !== 'done' ? `<p role="status">Lote ${state.queue.paused ? 'pausado' : 'em preenchimento'}: ${state.queue.index} de ${state.queue.entries.length} aluno(s) conferido(s). ${state.queue.paused ? 'Após o aviso do SIAP, confira os campos e clique em Enviar abaixo para reaplicar os resultados deste lote.' : ''}</p>${state.queue.paused ? '<button class="cm-btn" type="button" data-exam="resume">Revisar e retomar lote pausado</button>' : '<button class="cm-btn" type="button" data-exam="pauseBatch">Pausar preenchimento</button>'}<button class="cm-btn" type="button" data-exam="cancelBatch">Cancelar restante do lote</button>` : ''}
      <button type="button" class="cm-btn cm-primary" data-exam="prepare">Enviar identificados para o SIAP</button>
      ${appliedIds(snapshot.signature, Number(host.querySelector('[data-exam-call]')?.value || 1)).length ? '<button type="button" class="cm-btn" data-exam="resend">Reenviar resultados já conferidos para o SIAP</button>' : ''}
      <button type="button" class="cm-btn" data-exam="whatsapp">Compartilhar resumo no WhatsApp</button>
      <p>Ao enviar, os resultados conferidos no Carômetro substituem acertos e presença/falta já marcados para estes alunos nesta chamada. Depois confira os campos e clique em Salvar no próprio SIAP.</p>` : ''}` : ''}`}</section>`;
    if(selecting && !state){const start=host.querySelector('[data-exam=start]');if(start){start.disabled=true;start.textContent='Abra a avaliação com os alunos para conectar';}}
    host.querySelectorAll('[data-exam]').forEach(button => button.onclick = () => action(() => operations[button.dataset.exam]()));
    host.querySelectorAll('[data-exam-subject]').forEach(button => button.onclick = () => action(() => chooseSubject(button.dataset.examSubject)));
    host.querySelectorAll('[data-exam-retry]').forEach(b => b.onclick = () => action(async () => { await api('retry', { id: b.dataset.examRetry }); await refresh(); }));
    host.querySelectorAll('[data-exam-discard]').forEach(b => b.onclick = () => action(async () => { await api('discard', { id: b.dataset.examDiscard }); await refresh(); }));
    host.querySelectorAll('[data-exam-image]').forEach(b => b.onclick = async () => { try { const data = await api('image', { id: b.dataset.examImage }); const image = b.parentElement.querySelector('img'); image.src = data.image; image.hidden = false; } catch(e) { notify(e.message); } });
    if (state && !changed && !blocked && window.qrcode) {
      const qr = qrcode(0, 'M');
      qr.addData(`${SiapExamConfig.origin}/#session=${state.room.id}&token=${state.room.mobile}`); qr.make();
      // Local QR generation; the pairing capability is never sent to a third-party QR service.
      host.querySelector('[data-exam-qr]').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
    }
    restoreEdits();
    host.querySelectorAll('details').forEach((el,i)=>{if(openDetails[i]!==undefined)el.open=openDetails[i];});
    if(focusAttr){const scope=focusItem ? host.querySelector('[data-exam-item="'+focusItem+'"]') : host;
      const el=[...(scope?.querySelectorAll('['+focusAttr.name+']')||[])].find(el=>el.getAttribute(focusAttr.name)===focusAttr.value);
      el?.focus({preventScroll:true});if(selection&&el?.setSelectionRange)el.setSelectionRange(...selection);
    }
    host.querySelector('[data-exam-call]')?.addEventListener('change',() => {
      rendered = '';
      draw();
    });
    host.querySelectorAll('[data-exam-item]').forEach(el=>{try{el.querySelector('[data-exam-score]').textContent=Core.score(remote.key,el.querySelector('[data-exam-answers]').value.trim().split(/[\s,;]+/)).map(r=>`${r.subject}: ${r.correct}/${r.total}`).join(' · ');}catch(e){el.querySelector('[data-exam-score]').textContent=e.message;}});
    updateAbsentOptions(); updateReadiness(); rendered = JSON.stringify(remote);
    host.querySelectorAll('[data-exam-confirm],[data-exam-absent]').forEach(el => el.onchange = updateReadiness);
    host.querySelectorAll('[data-exam-student]').forEach(el => el.onchange = updateAbsentOptions);
    host.querySelectorAll('[data-exam-answers]').forEach(el => el.oninput = () => {
      const output = el.closest('[data-exam-item]').querySelector('[data-exam-score]');
      try { output.textContent = Core.score(remote.key, el.value.toUpperCase().trim().split(/[\s,;]+/)).map(r => `${r.subject}: ${r.correct}/${r.total}`).join(' · '); }
      catch(e) { output.textContent = e.message; }
      updateReadiness();
    });
  }
  function selectionForm() {
    const ranges = remote.key.ranges;
    return `<p>${ranges.length === 1 ? 'Disciplina identificada. Confira a seleção no SIAP.' : 'Este gabarito tem várias disciplinas. Escolha qual lançar primeiro; as fotos servirão para todas.'}</p>${ranges.map(r => `<button class="cm-btn" type="button" data-exam-subject="${escape(r.subject)}">${escape(r.subject)} · questões ${r.from}–${r.to}</button>`).join('')}<p>Depois selecione o bimestre e abra a avaliação correspondente no SIAP. O Carômetro conferirá a disciplina e a quantidade de questões antes do preenchimento.</p>`;
  }
  async function chooseSubject(subject) {
    const now = assertContext();
    if (now.mode !== 'selection') throw new Error('Abra a seleção de disciplinas.');
    const options = now.subjects.filter(o => Core.normalize(o.subject) === Core.normalize(subject));
    if (options.length !== 1) throw new Error('O nome da disciplina não corresponde a uma opção única do SIAP. Ajuste o nome no gabarito e confirme novamente.');
    await save(); // Persist pairing before the native Web Forms change/postback.
    const select = document.getElementById('cphFuncionalidade_cphCampos_ddlDisciplina');
    message = `Disciplina selecionada: ${options[0].subject}. Escolha o bimestre e abra a avaliação.`;
    if (select.value !== options[0].value) { select.value = options[0].value; select.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function keyForm(item) {
    const key = remote.key || item.result;
    const first=key.firstQuestion;
    const printed=Number.isInteger(first)&&first>0;
    return `<section><p><strong>${remote.key ? 'Gabarito confirmado' : 'Confira o gabarito uma vez'}</strong> · ${key.answers.length} questões</p><p>${printed?escape(key.ranges.map(r=>`${r.subject}: questões impressas ${first+r.from-1}–${first+r.to-1}`).join(' · ')):'Confira o número inicial impresso antes de usar o gabarito.'}</p><details><summary>Ver foto e ajustar leitura</summary><p>${escape(item.result.title)} ${escape(item.result.warning)}</p>
      <button class="cm-btn" type="button" data-exam-image="${item.id}">Ver foto</button><img class="cm-exam-photo" alt="Gabarito oficial fotografado" hidden>
      <label>Número da primeira questão impressa <input data-exam-first-question type="number" min="1" max="200" value="${printed?first:''}" placeholder="Ex.: 21"></label><p>O total indica a quantidade de questões; a numeração impressa pode começar em outro número.</p>
      <label>Alternativas <select data-exam-alphabet><option ${key.alphabet === 'ABCD' ? 'selected' : ''}>ABCD</option><option ${key.alphabet === 'ABCDE' ? 'selected' : ''}>ABCDE</option></select></label>
      <label>Respostas, na ordem das questões<textarea data-exam-key>${escape(key.answers.join(' '))}</textarea></label>
      <label>Uma disciplina por linha: nome; primeira posição; última posição no gabarito<textarea data-exam-ranges>${escape(key.ranges.map(r => `${r.subject}; ${r.from}; ${r.to}`).join('\n'))}</textarea></label>
      </details><button class="cm-btn" type="button" data-exam="key">${remote.key ? 'Atualizar gabarito' : 'Usar este gabarito'}</button></section>`;
  }
  function studentForm(item) {
    const guessed = remote.mobileWorkflow ? {id:''} : Core.matchName(item.result.name, snapshot.roster);
    const selected = item.review?.studentId || item.selectedStudentId || guessed.id;
    const response = item.review?.answers || item.result.answers;
    let result = '';
    try { result = Core.score(remote.key, response).map(r => `${r.subject}: ${r.correct}/${r.total}`).join(' · '); } catch { result = 'Revise as respostas e a quantidade de questões.'; }
    const number = (remote.items || []).filter(i=>i.kind==='student' && !i.discarded).findIndex(i=>i.id===item.id)+1;
    const first=remote.key?.firstQuestion;
    const uncertain = response.flatMap((a,i)=>a==='?'?[Number.isInteger(first)&&first>0?first+i:`posição ${i+1}`]:[]);
    return `<fieldset data-exam-item="${item.id}"><legend>Prova ${number} — ${escape(selected ? snapshot.roster.find(r=>r.id===selected)?.name : 'Nome ilegível / não identificado')}</legend><p data-exam-score>${escape(result)}</p>${uncertain.length ? `<p>Conferir questões: ${uncertain.join(', ')}.</p>` : ''}${!selected ? '<p>Fica pendente para identificação manual. Os demais podem seguir.</p>' : ''}<details><summary>Foto e ajustes manuais</summary><p>${escape(item.result.title)} ${escape(item.result.warning)}</p>
      <label>Aluno<select data-exam-student><option value="">Selecione o aluno correto</option>${snapshot.roster.filter(r => !r.unavailable).map(r => `<option value="${escape(r.id)}" ${r.id === selected ? 'selected' : ''}>${escape(r.name)}</option>`).join('')}</select></label>
      <details><summary>Foto e respostas reconhecidas</summary><button class="cm-btn" type="button" data-exam-image="${item.id}">Ver foto</button><img class="cm-exam-photo" alt="Cartão do aluno" hidden><label>Respostas em ordem<textarea data-exam-answers>${escape(response.join(' '))}</textarea></label><p>- branco · * múltipla · ? revisar</p></details>
      <button class="cm-btn" type="button" data-exam-discard="${item.id}">Descartar captura duplicada ou incorreta</button></details></fieldset>`;
  }
  function pendingStudents(items) {
    const call = Number(host.querySelector('[data-exam-call]')?.value || 1);
    return snapshot.roster.filter(row => {
      if (row.unavailable) return false;
      const controls = Dom.controls(snapshot, row.id, call);
      return !controls.present.checked && !controls.absent.checked && !controls.field?.value.trim() && !controls.questions?.some(box => box.checked);
    });
  }
  function updateAbsentOptions() {
    const mapped = new Set([...host.querySelectorAll('[data-exam-student]')].map(el => el.value));
    host.querySelectorAll('[data-exam-absent]').forEach(el => {
      el.disabled = mapped.has(el.dataset.examAbsent); el.closest('label').hidden = el.disabled;
      if (el.disabled) el.checked = false;
    });
    updateReadiness();
  }
  function batchState(includeApplied = false) {
    const pending = [], ready = [], seen = new Map();
    const call = Number(host.querySelector('[data-exam-call]')?.value || 1);
    const already = new Set(appliedIds(snapshot.signature, call)), preserved = [];
    for (const el of host.querySelectorAll('[data-exam-item]')) {
      const id = el.querySelector('[data-exam-student]').value;
      if(remote.mobileWorkflow && !remote.items.find(i=>i.id===el.dataset.examItem)?.review?.reviewed) {pending.push(el.dataset.examItem);continue;}
      if (!includeApplied && already.has(id)) continue;
      try {
        if (!id) throw new Error('Nome ilegível');
        // A score field is shared by the two calls in SIAP. Never replace a
        // result already marked as present in the other call.
        if (Dom.controls(snapshot, id, call).otherPresent.checked) { preserved.push(id); continue; }
        const answers = Core.answers(el.querySelector('[data-exam-answers]').value, remote.key.answers.length, remote.key.alphabet);
        Core.score(remote.key, answers);
        const item = { id: el.dataset.examItem, studentId: id, answers, reviewed: true };
        ready.push(item); seen.set(id, (seen.get(id)||0)+1);
      } catch { pending.push(el.dataset.examItem); }
    }
    const unique = ready.filter(i=>seen.get(i.studentId)===1);
    pending.push(...ready.filter(i=>seen.get(i.studentId)>1).map(i=>i.id));
    pending.push(...(remote?.items||[]).filter(i=>i.kind==='student'&&!i.discarded&&i.status!=='ready').map(i=>i.id));
    return { ready: unique, pending, preserved };
  }
  function readiness(includeApplied = false) {
    if(connectionLost || blocked) return 'Conexão indisponível. Aguarde a reconexão antes de enviar.';
    if (!remote?.key || snapshot.mode !== 'entry') return '';
    if(state.appliedKeySignature && state.appliedKeySignature!==JSON.stringify(remote.key) && Object.values(state.applied||{}).some(ids=>ids.length)) return 'O gabarito mudou após um preenchimento. Confira e ajuste os campos já lançados manualmente antes de salvar.';
    const range = remote.key.ranges.find(r => Core.normalize(r.subject) === Core.normalize(snapshot.context.subject));
    if (!range) return `O gabarito não contém ${snapshot.context.subject}. Confira as disciplinas.`;
    const total = range.to-range.from+1;
    if (total !== snapshot.context.total) return `O gabarito tem ${total} questões, mas o SIAP tem ${snapshot.context.total}. Confira a avaliação e os intervalos.`;
    if (state.queue && state.queue.phase !== 'done') return state.queue.paused ? 'Lote pausado. Confira os acertos no SIAP e clique em Enviar para continuar.' : 'Lançamento em andamento. O botão Enviar continua disponível até o lote terminar.';
    const batch = batchState(includeApplied);
    if (includeApplied && !batch.ready.some(i => appliedIds(snapshot.signature, Number(host.querySelector('[data-exam-call]')?.value || 1)).includes(i.studentId))) return 'Não há resultados já conferidos e sem duplicidade para reenviar nesta chamada.';
    if (!batch.ready.length && !host.querySelector('[data-exam-absent]:checked')) return batch.preserved.length ? `Há ${batch.preserved.length} aluno(s) já marcado(s) como presente na outra chamada. Esses resultados foram preservados.` : batch.pending.length ? 'Há somente exceções. Confira nomes e marcações duvidosas; os campos ficam para preenchimento manual.' : 'Aguardando provas dos alunos. Até agora há apenas o gabarito ou resultados já preenchidos.';
    return '';
  }
  function updateReadiness() {
    const button=host?.querySelector('[data-exam=prepare]'), resend=host?.querySelector('[data-exam=resend]'), hint=host?.querySelector('[data-exam-ready]');
    if(!button||!hint)return;
    const batch=batchState(), reason=readiness();
    const queue = state?.queue && state.queue.phase !== 'done' ? state.queue : null;
    button.disabled=queue ? connectionLost || blocked || snapshot.mode !== 'entry' || queue.signature !== snapshot.signature : !!reason;
    if(resend) {
      const already=new Set(appliedIds(snapshot.signature,Number(host.querySelector('[data-exam-call]')?.value||1)));
      const count=batchState(true).ready.filter(item=>already.has(item.studentId)).length;
      resend.textContent=`Reenviar ${count} resultado(s) já conferido(s) para o SIAP`;
      resend.disabled=!!queue || !!readiness(true) || !count;
    }
    button.textContent=queue ? queue.paused ? `Enviar novamente ${queue.entries.length} aluno(s) ao SIAP` : `Enviando ${queue.entries.length - queue.index} restante(s) ao SIAP` : `Enviar ${batch.ready.length} identificado(s) para o SIAP`;
    host.querySelector('[data-exam-summary]').textContent=`${batch.ready.length} prova(s) pronta(s) · ${batch.pending.length} pendência(s) · ${batch.preserved.length} preservada(s) de outra chamada · ${appliedIds(snapshot.signature,Number(host.querySelector('[data-exam-call]')?.value||1)).length} aluno(s) preenchido(s).`;
    hint.textContent=reason || (batch.pending.length ? 'Os identificados substituirão os valores já marcados nesta chamada. As exceções permanecem pendentes. Confira e salve no SIAP.' : batch.preserved.length ? 'Os resultados da outra chamada permanecerão intactos. Envie somente os alunos prontos desta chamada.' : 'Confira os resultados acima e envie em um clique. Eles substituirão os valores desta chamada.');
  }
  const operations = {
    async resend() { await operations.prepare(true); },
    async start() {
      const snapshot = current();
      if(snapshot.mode!=='entry'||!snapshot.roster.some(r=>!r.unavailable)) throw new Error('Abra a avaliação com a lista de alunos antes de gerar o QR Code.');
      attemptedContext = snapshot.signature;
      const previousSessions = [...(state?.previousSessions || [])];
      if (state && state.signature !== snapshot.signature) {
        await api('pause', {paused:true});
        const {previousSessions:ignored, ...previous} = state;
        if(previous.queue) previous.queue={...previous.queue,paused:true};
        const index = previousSessions.findIndex(item=>item.signature===previous.signature);
        if(index>=0) previousSessions.splice(index,1);
        previousSessions.push(previous);
      }
      const reusable = previousSessions.find(item=>item.signature===snapshot.signature && item.room.expires>Date.now());
      if(reusable) {
        state={...reusable,previousSessions:previousSessions.filter(item=>item!==reusable)};
        remote=null;blocked=false;contextPaused=false;drafts.clear();await save();await api('pause',{paused:false});await refresh();
        message='Sessão da avaliação atual retomada. Leia o QR Code correspondente.';return;
      }
      const room = await api('create', { block:snapshot.block, context: `${snapshot.label} · ${snapshot.context.subject} · ${snapshot.context.total} questões`, mobileWorkflow: true, assessment: {subject:snapshot.context.subject,total:snapshot.context.total} });
      state = { room, mobileWorkflow:true, previousSessions:previousSessions.filter(item=>item.room.expires>Date.now()), scope: snapshot.scope, awaitingEvaluation: snapshot.mode === 'selection', base: snapshot.base, signature: snapshot.signature, queue: null }; blocked = false; contextPaused=false; drafts.clear();
      await save(); heartbeatAt = 0; await refresh(); message = 'Leia o QR Code no celular para iniciar.';
    },
    async close() {
      for(const session of [...(state?.previousSessions||[]),state].filter(Boolean)) {
        const result=await send({type:'SIAP_EXAM_API',action:'close',room:session.room.id,token:session.room.desktop,body:{}});
        if(!result?.ok && result?.status!==410) throw new Error('Não foi possível confirmar o encerramento de todas as sessões. Tente novamente.');
      }
      state=null;remote=null;blocked=false;connectionLost=false;drafts.clear();host.replaceChildren();await save();message='Sessões encerradas e capturas apagadas.';
    },
    async reconnect() { assertContext();await api('heartbeat');await api('pause',{paused:false});blocked=false;contextPaused=false;await refresh();message='Conexão verificada. Confira os resultados antes de retomar qualquer lote.'; },
    async continueCapture() {
      assertContext();
      await api('heartbeat'); await api('pause',{paused:false});
      blocked=false; contextPaused=false; await refresh();
      const count=(remote?.items || []).filter(item => item.kind==='student' && !item.discarded).length;
      message=`Sessão retomada. ${count} prova(s) permanecem preservada(s); continue a leitura no celular.`;
    },
    async cancelBatch() { if(state?.queue) {state.queue=null;await save();message='Restante do lote cancelado. Confira os campos já preenchidos no SIAP.';} },
    async pauseBatch() { if (state.queue) { state.queue.paused = true; await save(); message = 'Lote pausado. Confira os campos já preenchidos antes de retomar.'; } },
    async resume() {
      const now = assertContext(), q = state.queue;
      if (!q || q.phase === 'done' || !q.paused) return;
      if (now.mode !== 'entry' || q.signature !== now.signature) throw new Error('Abra a mesma avaliação no SIAP antes de retomar.');
      await api('heartbeat'); await refresh(); assertContext();
      if (!q.revision || q.revision !== revision(remote)) throw new Error('O gabarito ou as capturas mudaram. Cancele o lote e confira os resultados antes de enviar novamente.');
      Dom.preflight(now, q.entries, q.call);
      // SIAP may have saved or reset fields during its idle reload. Replay only
      // after the teacher requests it, using the same reviewed batch and call.
      q.index = 0; q.phase = 'presence'; q.attempts = 0; q.paused = false;
      await save(); message = 'Reaplicando o lote revisado. Confira os campos e salve no SIAP ao terminar.';
      if (!await fillBulk()) await advance();
      scheduleBatch();
    },
    async adopt() {
      const now = current(); if (!canAdopt(now)) throw new Error('Outra turma ou avaliação. Inicie uma nova sessão.');
      if (!remote?.key?.ranges.some(r => Core.normalize(r.subject) === Core.normalize(now.context.subject) && r.to - r.from + 1 === now.context.total)) throw new Error(`Esta avaliação exige ${now.context.total} questões de ${now.context.subject}. Gabarito: ${(remote?.key?.ranges || []).map(r => `${r.subject}: ${r.to-r.from+1} questões`).join('; ') || 'ainda não confirmado'}. Confira o gabarito abaixo ou abra a avaliação correspondente.`);
      state.signature = now.signature; state.base = now.base; state.awaitingEvaluation = false; state.queue = null; await save(); await api('pause', { paused: false }); blocked = false; await refresh(); message = 'Resultados associados à disciplina aberta.';
    },
    async key() {
      const now = current(); if (!matches(now) && !canAdopt(now)) throw new Error('Outra turma ou avaliação. Inicie uma nova sessão.');
      const values = host.querySelector('[data-exam-key]').value.trim().toUpperCase().split(/[\s,;]+/);
      const ranges = host.querySelector('[data-exam-ranges]').value.trim().split('\n').map(line => { const [subject, from, to, extra] = line.split(';'); if (extra !== undefined) throw new Error('Use nome; início; fim.'); return { subject, from: Number(from), to: Number(to) }; });
      const first=Number(host.querySelector('[data-exam-first-question]')?.value);
      if(!Number.isInteger(first)||first<1||first>200)throw new Error('Informe o número da primeira questão impressa no gabarito.');
      const key = Core.validateKey({ firstQuestion:first, alphabet: host.querySelector('[data-exam-alphabet]').value, answers: values, ranges });
      await api('key', { key }); await refresh(); message = 'Gabarito confirmado. O celular já pode enviar as provas.';
      if (!matches(now) && canAdopt(now)) await operations.adopt();
      if (current().mode === 'selection' && key.ranges.length === 1) await chooseSubject(key.ranges[0].subject);
    },
    async whatsapp() {
      const now=assertContext(), batch=batchState(true);
      const entries=Core.batch(remote.key,batch.ready,now.roster,now.context.subject,now.context.total);
      const summary=[`Correção de Provas — ${now.label} — ${now.context.subject}`, ...entries.map(e=>`${now.roster.find(r=>r.id===e.id)?.name}: ${e.correct}/${now.context.total}`), `${batch.pending.length} pendência(s); confira antes de compartilhar.`].join('\n');
      window.open('https://wa.me/?text='+encodeURIComponent(summary),'_blank','noopener,noreferrer');
    },
    async prepare(reapply = false) {
      if (state?.queue && state.queue.phase !== 'done') {
        if (state.queue.paused) await operations.resume();
        else message = 'O envio já está em andamento. Aguarde a conclusão do lote.';
        return;
      }
      const now = assertContext();
      if (now.mode !== 'entry') throw new Error('Abra a avaliação antes de preencher.');
      const reason = readiness(reapply); if (reason) throw new Error(reason);
      const expected=revision(remote), batch = batchState(reapply);
      const already=new Set(appliedIds(now.signature,Number(host.querySelector('[data-exam-call]').value)));
      const items = reapply ? batch.ready.filter(item=>already.has(item.studentId)) : batch.ready;
      const expectedReviews=new Map((remote.items||[]).map(i=>[i.id,i.review||null]));
      const entries = Core.batch(remote.key, items, now.roster, now.context.subject, now.context.total);
      if (now.questionMode) {
        const range = remote.key.ranges.find(r => Core.normalize(r.subject) === Core.normalize(now.context.subject));
        if (!range || range.to - range.from + 1 !== now.context.total) throw new Error('A divisão do gabarito não coincide com as questões do SIAP.');
        for (const entry of entries) {
          const reviewed = items.find(item => item.studentId === entry.id);
          entry.marks = reviewed.answers.slice(range.from - 1, range.to).map((answer, i) => answer === remote.key.answers[range.from - 1 + i]);
        }
      }
      for (const el of host.querySelectorAll('[data-exam-absent]:checked')) {
        if (entries.some(e => e.id === el.dataset.examAbsent)) throw new Error('Um aluno com prova também foi marcado como ausente.');
        entries.push({ id: el.dataset.examAbsent, present: false });
      }
      const call = Number(host.querySelector('[data-exam-call]').value);
      Dom.preflight(now, entries, call);
      await api('heartbeat');
      await refresh();assertContext();
      if(expected!==revision(remote)) throw new Error('Os resultados mudaram. Confira a lista atualizada e envie novamente.');
      const reviewed=JSON.parse(JSON.stringify(remote));
      for(const item of items)reviewed.items.find(i=>i.id===item.id).review={studentId:item.studentId,answers:item.answers,reviewed:true};
      for (const item of items) {
        const previous=expectedReviews.get(item.id), next={studentId:item.studentId,answers:item.answers,reviewed:true};
        if(JSON.stringify(previous)!==JSON.stringify(next))await api('review', {...item,key:remote.key,expectedReview:previous});
      }
      await refresh();assertContext();
      if(revision(remote)!==revision(reviewed)) throw new Error('Os resultados mudaram durante a confirmação. Confira novamente.');
      for(const item of items){const actual=remote.items.find(i=>i.id===item.id);if(!actual || actual.discarded || (actual.review && JSON.stringify(actual.review)!==JSON.stringify({studentId:item.studentId,answers:item.answers,reviewed:true}))) throw new Error('A conferência mudou. Confira os resultados novamente.');}
      Dom.preflight(assertContext(),entries,call);
      const autoSave = false;
      state.queue = { entries, call, index: 0, phase: 'presence', attempts: 0, paused: false, signature: now.signature, revision:revision(remote), autoSave, keySignature: JSON.stringify(remote.key), itemIds: (remote.items||[]).filter(i=>!i.discarded).map(i=>i.id) };
      await save(); message = 'Preenchendo o lote revisado…';
      if (!await fillBulk()) await advance();
      scheduleBatch();
    }
  };
  async function refresh() {
    if (!state) return;
    const previous=remote; remote = await api('status');
    if(connectionLost){connectionLost=false;rendered='';message='Conexão recuperada. Lotes pausados exigem sua conferência para retomar.';}
    for(const item of remote.items||[]) if(JSON.stringify(previous?.items?.find(i=>i.id===item.id)?.review)!==JSON.stringify(item.review)) {
      for(const k of drafts.keys()) if(k.startsWith(item.id+':')) drafts.delete(k);
      host?.querySelector(`[data-exam-item="${item.id}"]`)?.querySelectorAll('[data-exam-student],[data-exam-answers]').forEach(el=>{if(item.review)el.value=el.hasAttribute('data-exam-student')?item.review.studentId:item.review.answers.join(' ');});
    }
    if(previous && JSON.stringify(previous.key)!==JSON.stringify(remote.key)) {
      for(const key of drafts.keys())if(key.startsWith(':data-exam-key')||key.startsWith(':data-exam-ranges')||key.startsWith(':data-exam-alphabet'))drafts.delete(key);
      const key=remote.key;
      if(key){const fields={'[data-exam-key]':key.answers.join(' '),'[data-exam-ranges]':key.ranges.map(r=>r.subject+'; '+r.from+'; '+r.to).join('\n'),'[data-exam-alphabet]':key.alphabet};for(const [selector,value] of Object.entries(fields)){const el=host?.querySelector(selector);if(el)el.value=value;}}
    }
    const now=current();
    if(remote.mobileWorkflow && now.mode==='entry' && matches(now)) {
      const roster=now.roster.filter(r=>!r.unavailable).map(r=>({id:r.id,name:r.name}));
      if(JSON.stringify(remote.roster)!==JSON.stringify(roster)) {
        await api('roster',{roster,binding:now.base}); remote.roster=roster;
      }
    }
  }
  async function fillBulk() {
    const q=state?.queue, now=assertContext();
    if (!q || now.questionMode || q.entries.some(entry=>!entry.present)) return false;
    const controls=q.entries.map(entry=>({entry,control:Dom.controls(now,entry.id,q.call)}));
    if (controls.some(({control:c})=>!c.present.checked || c.absent.checked || c.otherPresent.checked || !c.field || c.field.disabled || /__doPostBack|WebForm_DoPostBackWithOptions/i.test([c.field.getAttribute('oninput'),c.field.getAttribute('onchange'),c.field.oninput,c.field.onchange].join(' ')))) return false;
    q.phase='bulk-verify'; await save();
    try {
      for (const {entry,control:c} of controls) {
        c.field.value=String(entry.correct);
        c.field.dispatchEvent(new Event('input',{bubbles:true}));
        c.field.dispatchEvent(new Event('change',{bubbles:true}));
        assertContext();
      }
      notify(`Acertos de ${q.entries.length} aluno(s) preenchidos. Conferindo o lote antes de salvar no SIAP.`);
    } catch(e) { q.paused=true; await save(); throw e; }
    return true;
  }
  function recordApplied(now,q,entry) {
    state.appliedByCall ||= {};state.appliedByCall[now.signature] ||= {};state.appliedByCall[now.signature][q.call] ||= [];
    if(!state.appliedByCall[now.signature][q.call].includes(entry.id))state.appliedByCall[now.signature][q.call].push(entry.id);
    state.appliedKeySignature ||= JSON.stringify(remote.key);
    state.applied ||= {}; state.applied[now.signature] ||= []; if (!state.applied[now.signature].includes(entry.id)) state.applied[now.signature].push(entry.id);
  }
  async function advance() {
    const q = state?.queue;
    if (applying || !q || q.paused || q.phase === 'done') return;
    applying = true;
    try {
      let now = assertContext();
      if (now.mode !== 'entry') throw new Error('Retorne à avaliação para continuar o lote.');
      if (q.signature !== now.signature || blocked) throw new Error('Lote pausado por mudança de contexto ou acesso.');
      await refresh();now=assertContext();
      if(!q.revision || q.revision!==revision(remote)) throw new Error('O gabarito ou as capturas mudaram. Cancele o restante do lote e confira os resultados antes de enviar novamente.');
      if(rendered!==JSON.stringify(remote)) draw();
      if (q.phase==='bulk-verify') {
        for (const entry of q.entries) {
          const c=Dom.controls(now,entry.id,q.call);
          if (!c.present.checked || c.absent.checked || c.otherPresent.checked || !c.field || c.field.disabled || c.field.value.trim()==='' || Number(c.field.value)!==entry.correct) throw new Error(`O SIAP não manteve os acertos de ${entry.name || entry.id}. Confira o lote.`);
        }
        for (const entry of q.entries) recordApplied(now,q,entry);
        q.index=q.entries.length; q.phase='done'; await save();draw();
        notify('Identificados preenchidos. Confira os campos, complete manualmente as pendências e clique em Salvar no SIAP.');
        return;
      }
      const entry = q.entries[q.index];
      if (!entry) {
        await refresh();
        q.phase='done';await save();draw();
        notify('Identificados preenchidos. Confira os campos, complete manualmente as pendências e clique em Salvar no SIAP.');
        return;
      }
      const c = Dom.controls(now, entry.id, q.call);
      if (entry.present && c.otherPresent.checked) throw new Error('Aluno já presente na outra chamada. Confira as duas chamadas antes de continuar.');
      const wanted = entry.present ? c.present : c.absent, other = entry.present ? c.absent : c.present;
      if (q.phase === 'presence') {
        q.phase = 'wait'; q.attempts = 0; await save();
        if (!wanted.checked) wanted.click();
        return;
      }
      if (!wanted.checked || other.checked || (entry.present && (c.questions ? c.questions.some(box => box.disabled) : !c.field || c.field.disabled))) {
        q.attempts++; if (q.attempts > 8) throw new Error(`O SIAP não liberou os campos de ${entry.name || entry.id}. Confira presença e chamada antes de continuar.`); await save(); return;
      }
      if (entry.present) {
        if (c.questions) {
          if (!Array.isArray(entry.marks) || entry.marks.length !== c.questions.length || entry.marks.filter(Boolean).length !== entry.correct) throw new Error('Acertos por questão diferentes do gabarito. Lote pausado.');
          if (q.phase === 'wait') {
            q.phase = 'verify'; await save();
            for (let i = 0; i < c.questions.length; i++) if (c.questions[i].checked !== entry.marks[i]) c.questions[i].click();
            return;
          }
          if (c.questions.some((box, i) => box.checked !== entry.marks[i])) throw new Error('O SIAP não manteve os acertos por questão. Confira este aluno.');
        } else {
          if (q.phase === 'wait') {
            // Persist before events: Web Forms may navigate in response to a change.
            q.phase = 'verify'; await save();
            c.field.value = String(entry.correct); c.field.dispatchEvent(new Event('input', { bubbles: true })); c.field.dispatchEvent(new Event('change', { bubbles: true })); return;
          }
          if (c.field.value.trim() === '' || Number(c.field.value) !== entry.correct) throw new Error('O SIAP não manteve o valor preenchido. Confira este aluno.');
        }
      } else if (c.field?.value.trim() !== '') {
        // A confirmed absence must not retain an earlier score in this call.
        if (q.phase === 'wait') {
          q.phase = 'clear-absent-score'; await save();
          c.field.value = ''; c.field.dispatchEvent(new Event('input', { bubbles: true })); c.field.dispatchEvent(new Event('change', { bubbles: true })); return;
        }
        if (c.field.value.trim() !== '') throw new Error('O SIAP não limpou o acerto do aluno marcado como ausente. Confira este aluno.');
      }
      recordApplied(now,q,entry);
      q.index++; q.phase = 'presence'; q.attempts = 0; await save();
      updateReadiness();
      notify(`Preenchidos ${q.index} de ${q.entries.length}. Aguarde antes de salvar.`);
    } catch (e) { q.paused = true; await save(); notify(e.message + ' O lote foi pausado; confira os campos já alterados antes de salvar no SIAP.');draw(); }
    finally { applying = false; }
  }
  function scheduleBatch() {
    if (!state?.queue || state.queue.phase === 'done' || state.queue.paused) return;
    clearTimeout(timer);
    timer = setTimeout(tick, batchDelay());
  }
  function batchDelay() {
    const q=state?.queue;
    return q?.attempts ? 500 : q?.phase==='wait' || q?.phase==='verify' || q?.phase==='clear-absent-score' || q?.phase==='bulk-verify' ? 100 : 0;
  }
  async function tick() {
    clearTimeout(timer);
    if (!host?.isConnected) return;
    if(processing || applying){timer=setTimeout(tick,1000);return;}
    processing=true;
    try {
      if (state) {
        const now = current();
        if (!matches(now)) {
          if (!blocked) { blocked = true; contextPaused=true; draw(); await api('pause', { paused: true }); }
          if(now.mode==='entry' && attemptedContext!==now.signature) { await operations.start();draw(); }
        } else if (!blocked || contextPaused) {
          if(contextPaused){await api('pause',{paused:false});blocked=false;contextPaused=false;draw();}
          if (Date.now() - heartbeatAt > 45000) {
            await api('heartbeat'); heartbeatAt = Date.now();
          }
          if (state.queue && state.queue.phase !== 'done' && !state.queue.paused) await advance();
          else {
            await refresh();
            // Do not erase teacher edits when polling or the SIAP observer rerenders.
            if (rendered !== JSON.stringify(remote)) draw();
          }
        }
      }
    } catch (e) {
      connectionLost=true;if(state?.queue){state.queue.paused=true;try{await save();}catch{}}
      notify(e.message+(blocked?' Verifique a conexão e o acesso para continuar.':' Tentando reconectar; nenhum novo lote será iniciado.'));draw();
    } finally {processing=false;}
    clearTimeout(timer);
    const awaitingResult=remote?.items?.some(i=>!i.discarded && (['queued','processing'].includes(i.status) || i.kind==='student' && i.status==='ready' && !i.review?.reviewed));
    timer = setTimeout(tick, state?.queue && state.queue.phase !== 'done' && !state.queue.paused ? batchDelay() : awaitingResult ? 1000 : 3500);
  }
  window.SiapExamPanel = {
    isBusy() { return processing || applying; },
    resetAccount() {
      clearTimeout(timer); blocked=true;
      if (state?.room) api('pause',{paused:true}).catch(()=>{});
      state=null;remote=null;host=null;loading=true;drafts.clear();rendered='';
    },
    mount(container) {
      if (host?.isConnected && host.parentElement === container) return;
      host = document.createElement('div'); host.className = 'cm-exam'; container.replaceChildren(host);
      host.textContent = 'Preparando a correção…';
      if (loading) send({ type: 'SIAP_EXAM_STATE_GET' }).then(async result => {
        state = result?.value || null;
        if (state?.room.expires <= Date.now()) { state = null; save(); }
        if (state) {
          if(state.queue && state.queue.phase!=='done'){state.queue.paused=true;await save();message='O SIAP recarregou. Confira os campos e clique em Enviar para continuar o lote revisado.';}
          try { await refresh(); if (matches(current())) await api('pause', { paused: false }); }
          catch(e) { message = e.message; }
        }
        loading = false; draw();
        // Class filters may still be empty when the selection page opens.
        let entryReady = false;
        try { entryReady = !state && current().mode === 'entry'; } catch {}
        if (entryReady) await action(() => operations.start());
        tick();
      }); else { draw(); tick(); }
    }
  };
})();
