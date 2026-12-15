(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.hash.slice(1));
  const session = params.get('session'), token = params.get('token');
  // The capability stays in this tab's memory, never in URLs sent to a server or analytics.
  history.replaceState(null, '', location.pathname);
  let stream, pendingImage = '', active = false, keyReady = false, uploading = false, stopped = false, opening = false, connectedOnce = false, cameraAttempt = 0;
  let scanWorker=null,scanTimer=null,autoFallbackTimer=null,assessment=null;
  const outbox = []; let capturedStudentId = '', capturedCardCode = '', mobileWorkflow = false, currentKey = null, roster = [], keyDraftId = '', resultItem = null, focusedCapture = '', dismissed = new Set(); let capturedKind = '', sessionKnown = false, studentAutoSend = false, lastRemote = [];
  let cardQrAvailable=false, cardQuestionCount=0, studentMode='name', identifiedCard=null, qrBusy=false, qrScanning=false, barcodeDetector=null;
  const readingCardQr=()=>mobileWorkflow&&$('kind').value==='student'&&studentMode==='qr'&&!identifiedCard;
  const tell = message => { $('notice').textContent = message; };
  const canCapture = () => sessionKnown && !stopped;
  const setEnabled = () => {
    const disabled = !canCapture();
    const needsStudent = mobileWorkflow && $('kind').value==='student' && studentMode==='name' && !roster.some(r=>r.id===$('student-select').value);
    $('send').disabled = disabled || uploading; $('send').textContent = active ? 'Enviar esta foto' : 'Guardar foto e aguardar conexão';
    $('snap').disabled = disabled || needsStudent || document.body.classList.contains('camera-complete') || (mobileWorkflow && outbox.some(i=>i.id===focusedCapture && ['waiting','sending','received','queued','processing'].includes(i.status))); $('camera').disabled = disabled || needsStudent || opening;
    for (const id of ['file','native-file','native-camera','gallery']) $(id).disabled = disabled || needsStudent;
    $('students').disabled = disabled || !keyReady || !!pendingImage; $('students').hidden = !keyReady || $('kind').value === 'student';
    $('kind').disabled = !!pendingImage;
  };
  async function api(action, body = {}) {
    const response = await fetch(`/api/${session}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Exam-Token': token }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const data = await response.json();
    if (!response.ok) { if ([401, 410].includes(response.status)) { stopped = true; active = false; stopCamera(); setEnabled(); } throw new Error(data.error || 'Não foi possível enviar.'); }
    return data;
  }
  function showCamera(show) { $('camera-view').hidden = !show; document.body.classList.toggle('camera-open', show); document.body.classList.toggle('qr-camera',show&&readingCardQr()); if(show){$('camera-view').setAttribute('aria-label',readingCardQr()?'Ler QR Code do cartão':'Ler cartão-resposta');if($('camera-instructions'))$('camera-instructions').textContent=readingCardQr()?'Centralize o QR Code no quadrado. A leitura é automática.':'Enquadre todas as marcações e mantenha o celular parado. A captura é automática.';} }
  function stopCamera() { clearTimeout(scanTimer);clearTimeout(autoFallbackTimer);scanWorker?.terminate();scanWorker=null; cameraAttempt++; opening = false; stream?.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; $('video').hidden = true; $('snap').hidden = true; showCamera(false); document.body.classList.remove('camera-complete','read-success');$('camera-result').hidden=true;if($('camera-manual'))$('camera-manual').hidden=true;$('camera-photo').hidden=true;$('camera-photo').removeAttribute('src');$('camera-summary').textContent='';if($('reading-percent'))$('reading-percent').textContent='0%';if($('reading-label'))$('reading-label').textContent='Lendo a folha…';setEnabled(); }
  async function deadline(promise) {
    let timer;
    try { return await Promise.race([promise, new Promise((_,reject) => { timer = setTimeout(function cameraDeadline() { reject(Object.assign(new Error(), { name: 'CameraTimeout' })); }, 15000); })]); }
    finally { clearTimeout(timer); }
  }
  async function camera() {
    if (!canCapture() || opening) return;
    if(mobileWorkflow && $('kind').value==='student' && studentMode==='name' && !$('student-select').value){tell('Escolha o aluno antes de abrir a câmera.');$('student-select').focus();return;}
    if(mobileWorkflow && $('kind').value==='student' && studentMode==='qr' && !cardQrAvailable){tell('Esta sessão não aceita leitura por QR Code do cartão.');return;}
    stopCamera(); const attempt = cameraAttempt; opening = true; setEnabled();
    $('native-camera').hidden = true; $('camera-status').textContent = 'Abrindo câmera… Autorize o acesso se solicitado.'; showCamera(true);
    tell('Aguardando a câmera. Se aparecer um pedido de permissão, toque em Permitir.');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'UnsupportedCamera' });
      const opened = await deadline(navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(result => {
        if (attempt !== cameraAttempt || !canCapture()) { result.getTracks().forEach(t => t.stop()); return null; }
        return result;
      }));
      if (!opened) return;
      if (attempt !== cameraAttempt || !canCapture()) { opened.getTracks().forEach(t => t.stop()); return; }
      stream = opened; const video = $('video'); video.srcObject = stream; video.muted = true; video.playsInline = true; video.hidden = false;
      await deadline(video.play());
      if (!video.videoWidth) {
        let onReady;
        try { await deadline(new Promise(resolve => { onReady = () => { if(video.videoWidth) resolve(); }; video.addEventListener('loadeddata', onReady); video.addEventListener('resize', onReady); onReady(); })); }
        finally { video.removeEventListener('loadeddata', onReady); video.removeEventListener('resize', onReady); }
      }
      if (attempt !== cameraAttempt) return;
      $('camera-status').textContent = readingCardQr()?'Enquadre o QR Code do cartão. A leitura começa automaticamente.':mobileWorkflow?'Enquadre as marcações e mantenha o celular parado. A leitura começará automaticamente.':'Câmera pronta';$('snap').hidden = readingCardQr();startAutomaticScan();tell(readingCardQr()?'Aponte para o QR Code no cabeçalho do cartão.':mobileWorkflow?'Enquadre as marcações. A foto será capturada automaticamente quando o cartão estiver estável.':'Câmera aberta. Enquadre a folha e toque em Fotografar folha.');
    } catch (error) {
      if (attempt !== cameraAttempt) return;
      stopCamera();
      const reason = { NotAllowedError: 'O navegador bloqueou a câmera. Permita o acesso à câmera nas configurações deste site.', NotFoundError: 'O navegador não encontrou uma câmera.', NotReadableError: 'A câmera está ocupada. Feche outros aplicativos que usam a câmera.', UnsupportedCamera: 'Este navegador não oferece câmera dentro da página. Abra o QR no Chrome ou Safari.' }[error.name] || 'Não foi possível iniciar a câmera neste navegador.';
      $('native-camera').hidden = false;
      tell((error.name === 'CameraTimeout' ? 'A câmera não apresentou imagem. Feche outros aplicativos ou vídeos que estejam usando a câmera e tente novamente.' : reason) + ' Se continuar, toque em “Tentar pelo aplicativo de câmera”.');
    } finally { if (attempt === cameraAttempt) opening = false; setEnabled(); }
  }
  function startAutomaticScan(){
    if(readingCardQr()){startQrScan();return;}
    if(!mobileWorkflow)return;
    if(!window.Worker){$('snap').hidden=false;$('camera-status').textContent='Leitura automática indisponível. Toque em Ler agora.';return;}
    try { scanWorker?.terminate();scanWorker=new Worker('card-detector.js'); }
    catch { scanWorker=null;$('snap').hidden=false;$('camera-status').textContent='Câmera pronta. Toque em Ler agora para fotografar.';return; }
    const detectorFailed=()=>{clearTimeout(scanTimer);scanWorker?.terminate();scanWorker=null;$('camera-status').textContent='Câmera pronta. Toque em Ler agora para fotografar.';$('snap').hidden=false;};
    const attempt=cameraAttempt;
    autoFallbackTimer=setTimeout(()=>{if(attempt===cameraAttempt&&stream&&$('camera-photo').hidden&&scanWorker){$('snap').hidden=false;$('camera-status').textContent='A leitura automática continua. Se precisar, toque em Ler agora.';}},9000);
    const takeFrame=()=>{if(!stream||$('camera-view').hidden||!$('camera-photo').hidden||$('snap').disabled||!scanWorker)return;
      try {const video=$('video'),scale=Math.min(640/video.videoWidth,960/video.videoHeight),canvas=document.createElement('canvas');canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
        const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(video,0,0,canvas.width,canvas.height);const pixels=context.getImageData(0,0,canvas.width,canvas.height);
        const expected=studentMode==='qr'&&identifiedCard?(cardQuestionCount||0):(currentKey?.answers.length||assessment?.total||0);
        scanWorker.postMessage({buffer:pixels.data.buffer,width:canvas.width,height:canvas.height,expected},[pixels.data.buffer]);
      } catch { detectorFailed(); }
    };
    scanWorker.onmessage=({data})=>{if(!stream||!$('camera-photo').hidden)return;$('camera-status').textContent=data.reason;
      if(data.capture&&!$('snap').disabled){clearTimeout(scanTimer);$('snap').click();return;}scanTimer=setTimeout(takeFrame,450);
    };
    scanWorker.onerror=detectorFailed;
    scanTimer=setTimeout(takeFrame,450);
  }
  async function decodeCardQr(canvas){
    if('BarcodeDetector' in window){
      try{
        barcodeDetector ||= new BarcodeDetector({formats:['qr_code']});
        const found=await barcodeDetector.detect(canvas);
        if(found[0]?.rawValue)return found[0].rawValue;
      }catch{barcodeDetector=null;}
    }
    if(typeof window.jsQR==='function'){
      const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height);
      return window.jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'})?.data||'';
    }
    return '';
  }
  async function verifyCardQr(code){
    if(qrBusy)return;
    qrBusy=true;const attempt=cameraAttempt;
    try{
      if(!code.startsWith('CM1.'))throw new Error('Este não é um QR Code de cartão-resposta do Meu CEPI.');
      const result=await api('card-student',{code});
      if(attempt!==cameraAttempt||studentMode!=='qr')return;
      identifiedCard={code,student:result.student};
      $('student-select').value=result.student.id;
      stopCamera();
      $('identified-student').textContent=result.student.name;
      $('identified-card').hidden=false;
      $('read-card-qr').hidden=false;
      updateStep();setEnabled();
      tell(`${result.student.name} identificado. Agora leia as bolinhas deste mesmo cartão.`);
      $('identified-card').scrollIntoView?.({block:'center',behavior:'smooth'});
    }catch(error){
      tell(error.message);
      if(!$('camera-view').hidden)$('camera-status').textContent=error.message;
    }finally{qrBusy=false;}
  }
  async function scanQrFrame(){
    if(qrScanning||qrBusy||!stream||!readingCardQr()||!$('video').videoWidth)return;
    qrScanning=true;const attempt=cameraAttempt;
    try{
      const video=$('video'),scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
      const canvas=document.createElement('canvas');canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
      canvas.getContext('2d',{willReadFrequently:true}).drawImage(video,0,0,canvas.width,canvas.height);
      const code=await decodeCardQr(canvas);
      if(code&&attempt===cameraAttempt)await verifyCardQr(code);
    }catch(error){if(attempt===cameraAttempt)tell(error.message||'Não foi possível ler o QR Code.');}
    finally{qrScanning=false;}
  }
  function startQrScan(){
    const attempt=cameraAttempt;
    autoFallbackTimer=setTimeout(()=>{if(attempt===cameraAttempt&&stream&&readingCardQr()){$('snap').hidden=false;$('camera-status').textContent='Centralize o QR Code. Se precisar, toque em Ler QR agora.';}},9000);
    const loop=async()=>{
      if(attempt!==cameraAttempt||!stream||!readingCardQr())return;
      await scanQrFrame();
      if(attempt===cameraAttempt&&stream&&readingCardQr())scanTimer=setTimeout(loop,350);
    };
    scanTimer=setTimeout(loop,350);
  }
  async function readQrImage(image){
    try{
      const photo=new Image();photo.src=image;await photo.decode();
      const scale=Math.min(1,1600/Math.max(photo.naturalWidth,photo.naturalHeight));
      const canvas=document.createElement('canvas');canvas.width=Math.round(photo.naturalWidth*scale);canvas.height=Math.round(photo.naturalHeight*scale);
      canvas.getContext('2d',{willReadFrequently:true}).drawImage(photo,0,0,canvas.width,canvas.height);
      const code=await decodeCardQr(canvas);
      if(!code)throw new Error('QR Code não encontrado. Aproxime o celular do cabeçalho e tente novamente.');
      await verifyCardQr(code);
    }catch(error){tell(error.message||'Não foi possível ler o QR Code.');}
  }
  function resize(source, width, height) {
    const canvas = document.createElement('canvas'), scale = Math.min(1, 2200 / Math.max(width, height));
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    let quality = .88, image = canvas.toDataURL('image/jpeg', quality);
    while (image.length > 1400000 && quality > .5) { quality -= .08; image = canvas.toDataURL('image/jpeg', quality); }
    if (image.length > 1400000) throw new Error('Foto muito grande. Aproxime e fotografe novamente.');
    return image;
  }
  function preview(image) {
    if(mobileWorkflow && $('kind').value==='student' && studentMode==='name' && !$('student-select').value){tell('Escolha o aluno antes de fotografar.');return;}
    if(readingCardQr()){readQrImage(image);return;}
    if (outbox.filter(i => i.image).length >= 5) { tell('Há cinco fotos aguardando envio. Aguarde a conexão antes da próxima foto.'); $('camera-status').textContent = 'Fila cheia — aguarde o envio'; return; }
    pendingImage = image; capturedKind = $('kind').value; capturedStudentId = studentMode==='qr'&&identifiedCard?identifiedCard.student.id:$('student-select').value; capturedCardCode=studentMode==='qr'&&identifiedCard?identifiedCard.code:'';
    if (mobileWorkflow) { $('camera-photo').src=image;$('camera-photo').hidden=false;enqueue(); return; }
    if (capturedKind === 'student' && studentAutoSend) { enqueue(); return; }
    showCamera(false); $('preview').src = image; $('preview').hidden = false; $('confirm').hidden = false; $('snap').hidden = true; setEnabled(); $('confirm').scrollIntoView?.({block:'center',behavior:'smooth'});
  }
  function reset() { pendingImage = ''; capturedKind = ''; capturedStudentId = ''; capturedCardCode=''; $('preview').removeAttribute('src'); $('preview').hidden = true; $('confirm').hidden = true; $('snap').hidden = !stream; showCamera(!!stream); $('file').value = ''; $('native-file').value = ''; updateStep(); setEnabled(); }
  function updateStep() {
    const student = $('kind').value === 'student';
    if(mobileWorkflow) {
      $('step').textContent=student?(studentMode==='qr'?'Identifique o cartão pelo QR Code':'Primeiro, selecione o aluno'):'Comece pelo gabarito oficial';
      $('help').textContent=student?(studentMode==='qr'?'Leia o QR Code no cabeçalho; depois leia as bolinhas do mesmo cartão.':'Escolha o aluno e enquadre somente as questões da disciplina aberta.'):`Enquadre somente o gabarito de ${assessment?.subject||'sua disciplina'}${assessment?' — '+assessment.total+' questões':''}.`;
      $('snap').textContent=readingCardQr()?'Ler QR agora':'Ler agora';
      $('camera').textContent=student?(readingCardQr()?'Ler QR Code do cartão':'Fotografar prova do aluno'):'Fotografar gabarito oficial';
      $('camera').hidden=student&&studentMode==='qr'&&!!identifiedCard;
      $('camera-student').textContent=student?(readingCardQr()?'Aponte para o QR Code':studentMode==='qr'?identifiedCard?.student.name:(roster.find(r=>r.id===$('student-select').value)?.name||'Escolha o aluno')):`Gabarito oficial${assessment?' · '+assessment.subject+' · '+assessment.total+' questões':''}`;
      $('stage-key').classList.toggle('active',!keyReady); $('stage-students').classList.toggle('active',keyReady);
      return;
    }
    $('camera').hidden=false;
    $('step').textContent = student ? '2. Provas dos alunos' : '1. Gabarito oficial';
    $('help').textContent = student ? 'Fotografe uma prova por vez, incluindo o nome do aluno. Envie e fotografe o próximo aluno.' : keyReady ? 'Gabarito confirmado. Toque em Fotografar provas dos alunos para continuar.' : 'Envie o gabarito e confirme a leitura no computador para liberar as provas dos alunos.';
    $('snap').textContent = student ? (studentAutoSend ? 'Fotografar próxima e enviar' : 'Fotografar primeira prova') : 'Fotografar gabarito oficial';
  }
  async function flush() {
    if (uploading || !active) return;
    const item = outbox.find(i => i.status === 'waiting'); if (!item) return;
    uploading = true; const uploadStarted=Date.now(); setEnabled(); item.status = 'sending'; render();
    try { await api('upload', { id: item.id, kind: item.kind, image: item.image, studentId: item.studentId || '',cardCode:item.cardCode||'' }); item.uploadMs=Date.now()-uploadStarted; item.status = 'received'; item.image = ''; tell(mobileWorkflow ? 'Foto enviada. Lendo a folha… O resultado aparecerá neste celular.' : item.kind === 'official' ? 'Gabarito recebido. Confirme a leitura no computador e depois toque em Fotografar provas dos alunos.' : 'Foto recebida no computador. Pode fotografar a próxima.'); }
    catch (error) { item.status = 'failed'; tell(error.message + ' A foto continua nesta aba para tentar novamente.'); }
    finally { uploading = false; setEnabled(); render(); if (mobileWorkflow && item.status === 'failed') renderMobile({items:lastRemote}); if (outbox.some(i => i.status === 'waiting')) flush(); }
  }
  function render(remote = lastRemote) {
    lastRemote = remote;
    for (const item of remote) if (!outbox.some(i=>i.id===item.id)) outbox.push({id:item.id,kind:item.kind,status:item.status,image:''});
    $('queue').replaceChildren();
    const labels = { waiting: 'aguardando envio', sending: 'enviando', received: 'recebida', queued: 'na fila de leitura', processing: 'lendo', ready: mobileWorkflow ? 'leitura concluída no celular' : 'disponível para revisão no computador', error: mobileWorkflow ? 'não foi possível ler — tente outra foto' : 'revisão necessária no computador', failed: 'falha no envio', discarded: 'descartada pelo professor' };
    for (const [index, item] of outbox.entries()) {
      const server = remote.find(r => r.id === item.id), li = document.createElement('li');
      if (server) { item.status = server.status; item.image = ''; }
      li.textContent = `${item.kind === 'official' ? 'Gabarito' : 'Prova '+outbox.slice(0,index+1).filter(i=>i.kind==='student').length} — ${labels[item.status] || item.status}`;
      if (item.status === 'failed') { const b = document.createElement('button'); b.textContent = 'Tentar enviar novamente'; b.onclick = () => { item.status = 'waiting'; flush(); }; li.append(b); }
      if(mobileWorkflow && item.status==='error') {
        for(const [label,action] of [['Tentar ler novamente','mobile-retry'],['Descartar esta foto','mobile-discard']]) {
          const button=document.createElement('button');button.textContent=label;button.className='secondary';button.onclick=async()=>{button.disabled=true;try{await api(action,{id:item.id});tell(action==='mobile-retry'?'Nova leitura solicitada.':'Foto descartada. Você pode fotografar outra.');}catch(e){tell(e.message);}finally{button.disabled=false;}};li.append(button);
        }
      }
      $('queue').append(li);
    }
    const reading = outbox.filter(i=>['received','queued','processing'].includes(i.status)).length;
    const ready = remote.filter(i=>i.status==='ready').length;
    const failed = outbox.filter(i=>['error','failed'].includes(i.status)).length;
    $('progress').textContent = `${ready} leitura(s) pronta(s) · ${reading} aguardando ou em leitura · ${outbox.filter(i=>i.image).length} aguardando envio${failed ? ` · ${failed} com falha` : ''}`;
    $('camera-progress').textContent = $('progress').textContent;
    const focused=outbox.find(i=>i.id===focusedCapture),status=focused?.status;document.body.dataset.readStage=document.body.classList.contains('camera-complete')?'ready':status||'idle';
    if($('reading-percent'))$('reading-percent').textContent=String(({waiting:20,sending:20,received:45,queued:45,processing:70,ready:100})[document.body.dataset.readStage]||0)+'%';
    if(mobileWorkflow) document.body.classList.toggle('reading',!document.body.classList.contains('camera-complete')&&(reading>0||outbox.some(i=>['waiting','sending','received'].includes(i.status))));
  }
  async function poll() {
    if (stopped) return;
    try {
      const status = await api('status'); const justReady = !keyReady && !!status.key; active = status.active; keyReady = !!status.key; sessionKnown = true; mobileWorkflow=!!status.mobileWorkflow; cardQrAvailable=!!status.cardQrAvailable; const printedCount=Number(String(status.context||'').match(/·\s*(\d{1,3})\s+questões\b/i)?.[1]||0);const total=Number(status.cardQuestionCount)||printedCount;cardQuestionCount=Number.isInteger(total)&&total>0&&total<=100?total:0; currentKey=typeof status.key==='object'?status.key:null; roster=status.roster||[];assessment=status.assessment||null;
      $('context').textContent = status.context; $('capture').hidden = false;
      $('kind').options[1].disabled = !keyReady;
      if (justReady && !pendingImage) { $('kind').value = 'student'; tell(mobileWorkflow ? 'Gabarito oficial pronto. Escolha o aluno pelo nome ou, nas provas de bloco, pelo QR Code do cartão.' : 'Agora fotografe as provas dos alunos. A primeira foto será conferida; as seguintes serão enviadas automaticamente.'); }
      updateStep();
      $('connection').textContent = active ? 'Conectado ao computador. Envio liberado.' : status.block && status.scanRequested && !status.activated ? 'Vinculando seu acesso a este bloco… Mantenha o Assistente aberto no computador.' : status.pauseReason === 'context' ? 'Envio pausado: confira o gabarito e vincule a avaliação no computador. Você pode fotografar; as fotos aguardam nesta aba.' : 'Computador sem conexão recente. Deixe o SIAP e o Assistente abertos. Você pode fotografar; as fotos aguardam nesta aba.';
      if (active && !connectedOnce) { tell('Celular conectado. O QR Code não precisa ser lido novamente nesta sessão.'); connectedOnce = true; }
      render(status.items); renderMobile(status); setEnabled(); flush();
    } catch (error) { active = false; $('connection').textContent = 'Envio indisponível. As fotos não enviadas permanecem nesta aba.'; setEnabled(); tell(error.message); if(!$('camera-view').hidden) $('camera-status').textContent = `Não foi possível consultar a leitura: ${error.message}`; }
    if (!stopped) setTimeout(poll, outbox.some(i=>['waiting','sending','received','queued','processing'].includes(i.status))?1000:3500);
  }
  $('camera').onclick = camera; $('stop').onclick = stopCamera;
  $('snap').onclick = () => { try { if (!$('video').videoWidth) throw new Error('Aguarde a câmera.'); if(readingCardQr()){scanQrFrame();return;} preview(resize($('video'), $('video').videoWidth, $('video').videoHeight)); } catch (e) { tell(e.message); } };
  async function selectFile(event) {
    const file = event.target.files[0]; if (!file) return;
    try {
      if (file.size > 20000000) throw new Error('Selecione uma foto menor que 20 MB.');
      const url = URL.createObjectURL(file);
      try { const image = new Image(); image.src = url; await image.decode(); preview(resize(image, image.naturalWidth, image.naturalHeight)); }
      finally { URL.revokeObjectURL(url); }
    } catch { tell('Não foi possível ler esta foto. Tire outra foto ou selecione uma imagem JPEG/PNG da galeria.'); }
  }
  $('file').onchange = selectFile; $('native-file').onchange = selectFile;
  $('native-camera').onclick = () => { if (canCapture()) { stopCamera(); $('native-file').click(); } };
  $('gallery').onclick = () => { if (canCapture()) { stopCamera(); $('file').click(); } };
  $('students').onclick = () => { if (!keyReady || pendingImage) return; $('kind').value = 'student'; updateStep(); setEnabled(); camera(); };
  $('kind').onchange = ()=>{updateStep();setEnabled();};
  function setStudentMode(mode){
    if(mode==='qr'&&!cardQrAvailable)return;
    stopCamera();identifiedCard=null;studentMode=mode;$('student-select').value='';
    $('identified-card').hidden=true;$('read-card-qr').hidden=true;
    $('mode-name').setAttribute('aria-pressed',String(mode==='name'));
    $('mode-qr').setAttribute('aria-pressed',String(mode==='qr'));
    $('student-name-choice').hidden=mode!=='name';$('student-qr-choice').hidden=mode!=='qr';
    updateStep();setEnabled();
  }
  $('mode-name').onclick=()=>setStudentMode('name');
  $('mode-qr').onclick=()=>setStudentMode('qr');
  $('read-card-qr').onclick=()=>{identifiedCard=null;$('student-select').value='';$('identified-card').hidden=true;$('read-card-qr').hidden=true;updateStep();camera();};
  $('read-card-answers').onclick=()=>{if(identifiedCard)camera();};
  $('retake').onclick = reset;
  function enqueue() {
    if (!pendingImage || !canCapture()) return;
    if (outbox.filter(i => i.image).length >= 5) { tell('Aguarde o envio das fotos pendentes antes de capturar outras.'); return; }
    const official = capturedKind === 'official';
    if (!official) studentAutoSend = true;
    const id=crypto.randomUUID(); focusedCapture=id;
    outbox.push({ id, kind: capturedKind, studentId:capturedStudentId, cardCode:capturedCardCode, image: pendingImage, status: 'waiting' }); reset(); if (official && !mobileWorkflow) stopCamera(); render();
    $('camera-status').textContent = mobileWorkflow ? 'Foto capturada. Enviando para leitura…' : `Foto ${outbox.filter(i=>i.kind==='student').length} capturada — ${active ? 'enviando' : 'aguardando conexão'}. Pode enquadrar a próxima.`;
    if (!active) tell('Foto guardada nesta aba. O envio acontecerá quando a sessão do computador for liberada. Não feche esta página.');
    flush();
  }
  $('send').onclick = enqueue;
  const Core=window.SiapExamCore;
  function fillStudents(select, value='', available=roster) {
    select.replaceChildren();
    const blank=document.createElement('option');blank.value='';blank.textContent='Selecione o aluno';select.append(blank);
    for(const r of available){const option=document.createElement('option');option.value=r.id;option.textContent=r.name;select.append(option);}
    select.value=value;
  }
  function answerGrid(target, values, alphabet, onChange, key=null) {
    target.replaceChildren();
    values.forEach((answer,index)=>{
      const label=document.createElement('label');label.textContent=String(index+((key?currentKey?.firstQuestion:keyDraft?.firstQuestion)||1)).padStart(2,'0');
      const select=document.createElement('select');select.setAttribute('aria-label',`Questão ${index+((key?currentKey?.firstQuestion:keyDraft?.firstQuestion)||1)}`);
      for(const letter of [...alphabet,...(key?['-','*','?']:['?'])]){const option=document.createElement('option');option.value=letter;option.textContent=letter;select.append(option);}
      select.value=answer; const color=()=>{label.className=key?(select.value==='?'?'uncertain':select.value===key[index]?'right':'wrong'):'';};color();
      select.onchange=()=>{color();onChange(index,select.value);};label.append(select);target.append(label);
    });
  }
  let keyDraft=null, resultAnswers=[], resultKey=null, confirming=false;
  function showKeyDraft(id,draft,manual=false) {
    keyDraftId=id;keyDraft=JSON.parse(JSON.stringify(draft));
    $('key-review').hidden=false;document.body.classList.add('mobile-reviewing');
    if($('key-photo-area'))$('key-photo-area').hidden=manual;
    if($('key-cancel-manual'))$('key-cancel-manual').hidden=!manual;
    $('key-alphabet').value=keyDraft.alphabet;
    if($('key-first-question'))$('key-first-question').value=String(keyDraft.firstQuestion||1);
    $('key-photo').hidden=true;
    answerGrid($('key-grid'),keyDraft.answers,keyDraft.alphabet,(i,v)=>keyDraft.answers[i]=v);
    $('key-summary').textContent=keyDraft.ranges.map(r=>`${r.subject}: questões ${r.from+(keyDraft.firstQuestion||1)-1} a ${r.to+(keyDraft.firstQuestion||1)-1}`).join(' · ');
    $('key-ranges').replaceChildren();
    for(const range of keyDraft.ranges){const row=document.createElement('div');row.className='range-row';
      for(const field of ['subject','from','to']){const input=document.createElement('input');input.type=field==='subject'?'text':'number';input.value=range[field];input.setAttribute('aria-label',field==='subject'?'Disciplina':field==='from'?'Primeira questão':'Última questão');input.oninput=()=>range[field]=field==='subject'?input.value:Number(input.value);row.append(input);} $('key-ranges').append(row);}
  }
  function renderMobile(status) {
    $('mobile-workflow').hidden=!mobileWorkflow;if(!mobileWorkflow)return;
    if($('manual-key'))$('manual-key').hidden=keyReady||!assessment||keyDraftId==='manual';
    if($('camera-manual'))$('camera-manual').hidden=true;
    const selected=$('student-select').value;
    const reviewed=new Set(status.items.filter(i=>i.kind==='student'&&!i.discarded&&i.review?.reviewed).map(i=>i.review.studentId));
    const remaining=roster.filter(r=>!reviewed.has(r.id));
    const selectionKey=JSON.stringify(remaining);
    if($('student-select').dataset.roster!==selectionKey) {fillStudents($('student-select'),remaining.some(r=>r.id===selected)?selected:'',remaining);$('student-select').dataset.roster=selectionKey;}
    $('student-choice').hidden=!keyReady;
    $('student-modes').hidden=!keyReady||!cardQrAvailable;
    if(!cardQrAvailable&&studentMode==='qr')setStudentMode('name');
    $('student-name-choice').hidden=studentMode!=='name';$('student-qr-choice').hidden=studentMode!=='qr';
    document.body.classList.toggle('mobile-reviewing',!$('key-review').hidden||!$('mobile-result').hidden);
    if(keyReady && !roster.length) $('mobile-summary').textContent='Abra a avaliação da turma no SIAP para trazer os nomes. Você pode continuar fotografando.';
    const official=status.items.filter(i=>i.kind==='official'&&i.status==='ready'&&!i.discarded).at(-1);
    const focused=status.items.find(i=>i.id===focusedCapture);
    const focusedLocal=outbox.find(i=>i.id===focusedCapture);
    if(!$('camera-view').hidden && focusedLocal?.status==='failed') {
      document.body.classList.remove('reading');
      $('snap').hidden=true;
      $('camera-status').textContent='Falha ao enviar a foto. Confira a conexão e tente novamente.';
      $('camera-summary').textContent='A foto continua guardada nesta aba.';
      $('camera-result').hidden=false;
      $('camera-result').textContent='Tentar enviar novamente';
      $('camera-result').onclick=()=>{focusedLocal.status='waiting';$('camera-result').hidden=true;$('camera-summary').textContent='';flush();};
    }
    if(!$('camera-view').hidden && focused?.status==='error') {
      document.body.classList.remove('reading');
      $('snap').hidden=true;
      $('camera-status').textContent=focused.error||'Não foi possível ler esta foto com segurança.';
      $('camera-summary').textContent=/serviço|tempo de resposta|limite temporário/i.test(focused.error||'')
        ? 'A foto chegou ao serviço. Alterar a iluminação não resolve esta falha.'
        : 'Confira se todas as questões da disciplina estão legíveis. Você pode solicitar outra leitura ou fotografar novamente.';
      $('camera-result').hidden=false;
      if($('camera-manual'))$('camera-manual').hidden=focused.kind!=='official'||!assessment;
      const retryUnavailable=focusedLocal?.retryExhausted||/ajuste técnico/.test(focused.error||'');
      $('camera-result').textContent=retryUnavailable?'Fechar e fotografar novamente':'Tentar ler novamente';
      $('camera-result').onclick=async()=>{
        if(retryUnavailable){stopCamera();return;}
        $('camera-result').disabled=true;
        try { await api('mobile-retry',{id:focused.id}); $('camera-result').hidden=true; $('camera-status').textContent='Nova leitura solicitada. Aguarde o resultado…'; $('camera-summary').textContent=''; }
        catch(e) { if(focusedLocal)focusedLocal.retryExhausted=true; $('camera-status').textContent=e.message; $('camera-result').textContent='Fechar e fotografar novamente'; $('camera-result').onclick=stopCamera; }
        finally { $('camera-result').disabled=false; }
      };
    }
    if(official && !keyReady && keyDraftId!==official.id && keyDraftId!=='manual'){
      showKeyDraft(official.id,official.result);
      if(!$('camera-view').hidden) completeCamera(()=>{stopCamera();$('key-review').scrollIntoView?.({block:'start',behavior:'smooth'});},'Conferir gabarito');
      else $('key-review').scrollIntoView?.({block:'start',behavior:'smooth'});tell('Gabarito lido. Confira as alternativas e confirme para começar.');
    }
    if(keyReady)$('key-review').hidden=true;
    const latest=status.items.find(i=>i.id===focusedCapture&&i.kind==='student'&&i.status==='ready'&&!i.discarded);
    if(resultItem)resultScore();
    if(latest && !dismissed.has(latest.id) && resultItem?.id!==latest.id) {if(!$('camera-view').hidden) cameraResult(latest);else showResult(latest);}
    const students=status.items.filter(i=>i.kind==='student'&&!i.discarded);
    const complete=students.filter(i=>i.review?.reviewed).length;
    $('mobile-summary').textContent=`${!roster.length?'Abra a avaliação no SIAP para trazer os nomes da turma. ':''}${complete} prova(s) conferida(s) · ${students.filter(i=>i.status==='ready'&&!i.review?.reviewed).length} para conferir. No computador, use Enviar identificados para o SIAP ao terminar.`;
    const reading=status.items.some(i=>['queued','processing'].includes(i.status)) || outbox.some(i=>['waiting','sending','received'].includes(i.status));
    document.body.classList.toggle('reading',reading&&focused?.status!=='error'&&focusedLocal?.status!=='failed'&&!document.body.classList.contains('camera-complete'));
    if(reading && !document.body.classList.contains('camera-complete') && focused?.status!=='error' && focusedLocal?.status!=='failed'){
      const stage=focusedLocal?.status;
      $('camera-status').textContent=stage==='waiting'?'Foto capturada. Aguardando envio…':stage==='sending'?'Enviando foto…':stage==='received'?'Foto recebida. Aguardando início da leitura…':stage==='queued'?'Foto na fila de leitura…':'Lendo a prova… Aguarde o resultado neste celular.';
    }
    $('students').hidden=true;
    for(const [index,item] of outbox.entries()){
      const server=status.items.find(i=>i.id===item.id);if(server?.kind!=='student'||server.status!=='ready')continue;
      const li=$('queue').children[index];if(!li)continue;
      const name=roster.find(r=>r.id===(server.review?.studentId||server.selectedStudentId))?.name || 'Aluno não selecionado';
      li.textContent=`${name} — ${server.review?.reviewed?'conferida':'conferir resultado'}${server.timing ? (item.uploadMs!==undefined?' · envio '+(item.uploadMs/1000).toFixed(1)+' s':'')+' · fila '+(server.timing.queueMs/1000).toFixed(1)+' s · leitura '+((server.timing.readMs||0)/1000).toFixed(1)+' s' : ''}`;li.classList.add('student-row');
      const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Ver resultado';button.onclick=()=>showResult(server);li.append(button);
    }
  }
  function cameraResult(item){
    const reviewedKey=JSON.parse(JSON.stringify(currentKey));
    const studentId=item.review?.studentId||item.selectedStudentId,student=roster.find(r=>r.id===studentId),answers=item.review?.answers||item.result.answers;
    try {
      const scores=Core.score(currentKey,answers);if(item.result.warning?.trim())throw new Error(item.result.warning);if(!student)throw new Error('Selecione o aluno.');
      $('camera-summary').textContent=student.name+' — '+scores.map(r=>`${r.subject}: ${r.correct}/${r.total} acertos`).join(' · ');
      completeCamera(async()=>{
        $('camera-result').disabled=true;
        try{await api('mobile-review',{id:item.id,studentId,answers,key:reviewedKey});const row=lastRemote.find(i=>i.id===item.id);if(row)row.review={studentId,answers,reviewed:true};resultItem=item;stopCamera();nextStudent();render();renderMobile({items:lastRemote});}
        catch(e){$('camera-status').textContent=e.message;tell(e.message);}finally{$('camera-result').disabled=false;}
      },'Enviar resultado e próximo aluno',true);
    }catch(e){$('camera-summary').textContent=e.message;completeCamera(()=>showResult(item),'Conferir marcações');}
  }
  function completeCamera(next,label,success=false){document.body.classList.add('camera-complete');document.body.classList.toggle('read-success',success);document.body.dataset.readStage='ready';document.body.classList.remove('reading');$('camera-status').textContent=success?'Cartão corrigido. Confira os acertos e envie o resultado.':'Leitura concluída. Confira o resultado.';if($('reading-percent'))$('reading-percent').textContent='100%';if($('reading-label'))$('reading-label').textContent=success?'Cartão corrigido':'Leitura concluída';$('camera-result').hidden=false;$('camera-result').textContent=label;$('camera-result').onclick=next;$('snap').hidden=true;}
  function showResult(item){
    resultKey=JSON.parse(JSON.stringify(currentKey));resultItem=item;resultAnswers=[...(item.review?.answers||item.result.answers)];
    const id=item.review?.studentId||item.selectedStudentId||'';
    fillStudents($('result-student'),id);$('result-student').options[0].textContent='Selecione o aluno desta prova';
    $('result-student').disabled=!!item.cardIdentified;
    $('result-photo').hidden=true;$('result-photo').removeAttribute('src');
    answerGrid($('result-answers'),resultAnswers,currentKey.alphabet,(i,v)=>{resultAnswers[i]=v;resultScore();},currentKey.answers);
    $('mobile-result').hidden=false;document.body.classList.add('mobile-reviewing');stopCamera();resultScore();tell('Prova lida. Confira o resultado abaixo.');$('mobile-result').scrollIntoView?.({block:'start',behavior:'smooth'});
  }
  function resultScore(){
    const id=$('result-student').value, student=roster.find(r=>r.id===id);
    $('result-name').textContent=student?.name||'Selecione o aluno';
    $('result-score').replaceChildren();
    let valid=false;
    try {const scores=Core.score(resultKey,resultAnswers),total=scores.reduce((a,r)=>a+r.total,0),correct=scores.reduce((a,r)=>a+r.correct,0);
      const big=document.createElement('div');big.className='score-big';big.textContent=`${correct} / ${total}`;const small=document.createElement('small');small.textContent=' acertos';big.append(small);$('result-score').append(big);
      for(const score of scores){const row=document.createElement('div');row.className='subject-score';row.textContent=`${score.subject}: ${score.correct} de ${score.total}`;$('result-score').append(row);}valid=true;
    }catch(e){$('result-score').textContent=e.message;}
    const different=false;
    $('result-warning').textContent=different?'O nome lido difere do aluno escolhido. Confira a foto antes de confirmar.':!student?'Escolha o aluno com a prova em mãos ou deixe pendente para preencher manualmente.':resultItem.result.warning|| (resultItem.cardIdentified?'Aluno confirmado pelo QR Code. Confira as bolinhas e os acertos.':'Confira o aluno e os acertos antes de confirmar.');
    const changed=JSON.stringify(resultKey)!==JSON.stringify(currentKey);
    if(changed)$('result-warning').textContent='O gabarito mudou. Reabra este resultado para conferir novamente.';
    $('result-confirm').disabled=confirming||changed||!student||!valid||!active;
  }
  if($('camera-manual'))$('camera-manual').onclick=()=>{stopCamera();$('manual-key')?.click();};
  if($('manual-key'))$('manual-key').onclick=()=>{
    if(!mobileWorkflow||!assessment||keyReady)return;
    stopCamera();
    showKeyDraft('manual',{firstQuestion:1,alphabet:'ABCDE',answers:Array(assessment.total).fill('?'),ranges:[{subject:assessment.subject,from:1,to:assessment.total}]},true);
    $('manual-key').hidden=true;$('key-review').scrollIntoView?.({block:'start',behavior:'smooth'});
    tell('Selecione a alternativa correta em cada questão e confira com o gabarito impresso.');
  };
  if($('key-cancel-manual'))$('key-cancel-manual').onclick=()=>{$('key-review').hidden=true;keyDraftId='';keyDraft=null;document.body.classList.remove('mobile-reviewing');$('manual-key').hidden=false;camera();};
  if($('key-first-question'))$('key-first-question').onchange=()=>{if(!keyDraft)return;keyDraft.firstQuestion=Number($('key-first-question').value);answerGrid($('key-grid'),keyDraft.answers,keyDraft.alphabet,(i,v)=>keyDraft.answers[i]=v);$('key-summary').textContent=keyDraft.ranges.map(r=>`${r.subject}: questões ${r.from+keyDraft.firstQuestion-1} a ${r.to+keyDraft.firstQuestion-1}`).join(' · ');};
  $('key-retake').onclick=async()=>{try{await api('mobile-discard',{id:keyDraftId});$('key-review').hidden=true;document.body.classList.remove('mobile-reviewing');keyDraftId='';focusedCapture='';camera();}catch(e){tell(e.message);}};
  $('key-photo-button').onclick=async()=>{try{const data=await api('mobile-image',{id:keyDraftId});$('key-photo').src=data.image;$('key-photo').hidden=false;}catch(e){tell(e.message);}};
  $('key-alphabet').onchange=()=>{if(!keyDraft)return;keyDraft.alphabet=$('key-alphabet').value;answerGrid($('key-grid'),keyDraft.answers,keyDraft.alphabet,(i,v)=>keyDraft.answers[i]=v);};
  $('key-confirm').onclick=async()=>{
    $('key-confirm').disabled=true;$('key-confirm').textContent='Enviando gabarito…';
    try{const key=Core.validateKey(keyDraft);await api('mobile-key',{key});currentKey=key;keyReady=true;$('key-review').hidden=true;document.body.classList.remove('mobile-reviewing');$('kind').value='student';$('student-choice').hidden=false;updateStep();setEnabled();$('student-choice').scrollIntoView?.({block:'start',behavior:'smooth'});tell('Agora escolha o aluno abaixo. A câmera abrirá para ler a prova dele.');}
    catch(e){tell(e.message);}finally{$('key-confirm').disabled=false;$('key-confirm').textContent='Usar gabarito e escolher aluno';}
  };
  $('student-select').onchange=()=>{updateStep();setEnabled();if($('student-select').value)camera();};
  $('result-student').onchange=resultScore;
  $('result-photo-button').onclick=async()=>{try{const id=resultItem.id,data=await api('mobile-image',{id});if(resultItem.id===id){$('result-photo').src=data.image;$('result-photo').hidden=false;}}catch(e){tell(e.message);}};
  function nextStudent(){dismissed.add(resultItem.id);resultItem=null;$('mobile-result').hidden=true;document.body.classList.remove('mobile-reviewing');focusedCapture='';$('student-select').value='';identifiedCard=null;$('identified-card').hidden=true;$('read-card-qr').hidden=true;updateStep();setEnabled();$('student-choice').scrollIntoView?.({block:'center',behavior:'smooth'});tell(studentMode==='qr'?'Próximo cartão: leia o QR Code do cabeçalho.':'Próximo aluno: escolha o nome para abrir a câmera.');}
  $('result-confirm').onclick=async()=>{
    if(confirming)return;confirming=true;
    $('result-confirm').disabled=true;
    try{await api('mobile-review',{id:resultItem.id,studentId:$('result-student').value,answers:resultAnswers,key:resultKey});const item=lastRemote.find(i=>i.id===resultItem.id);if(item)item.review={studentId:$('result-student').value,answers:[...resultAnswers],reviewed:true};nextStudent();render();renderMobile({items:lastRemote});}
    catch(e){tell(e.message);}finally{confirming=false;if(resultItem)resultScore();}
  };
  $('result-skip').onclick=nextStudent;

  window.addEventListener('pagehide', stopCamera);
  window.addEventListener('keydown', event => { if (event.key === 'Escape') stopCamera(); });
  window.addEventListener('beforeunload', event => { if (pendingImage || outbox.some(i => i.image)) { event.preventDefault(); event.returnValue = ''; } });
  if (!/^[0-9a-f-]{36}$/.test(session || '') || !/^[0-9a-f]{64}$/.test(token || '')) { stopped = true; tell('Abra esta página pelo QR Code exibido no Assistente SIAP.'); }
  else poll();
})();
