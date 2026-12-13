document.addEventListener('DOMContentLoaded', () => {
  const by = id => document.getElementById(id);
  const esc = value => { const node=document.createElement('span'); node.textContent=String(value??''); return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
  const schoolId = () => window.getActiveSchoolId?.();
  const choiceUrl = token => `${location.origin}/tutoria/${encodeURIComponent(token)}`;
  const roleName = role => ({teacher:'Professor(a)',coordinator:'Coordenador(a)',school_admin:'Administrador(a)',secretary:'Secretário(a)'})[role] || 'Usuário';
  const style=document.createElement('style');
  style.textContent=`
    .cepi-choice-dialog{width:min(920px,calc(100vw - 24px));max-height:90dvh;display:flex;flex-direction:column}
    .cepi-choice-dialog>.form{overflow:auto}.cepi-choice-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
    .cepi-choice-picks{max-height:290px;overflow:auto;border:1px solid #d8e1f1;border-radius:10px;padding:8px}
    .cepi-choice-picks label{display:flex;align-items:center;gap:10px;padding:7px;border-radius:8px;cursor:pointer}
    .cepi-choice-picks label:hover{background:#f3f7ff}.cepi-choice-picks input{width:18px;min-height:0;flex:none}
    .cepi-choice-member-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:3px 5px;border-radius:9px}
    .cepi-choice-member-row:hover{background:#f3f7ff}.cepi-choice-member-row>label{flex:1;min-width:0;margin:0}
    .cepi-choice-limit{display:flex;align-items:center;gap:4px;flex:none;color:#405472;font-size:11px;font-weight:800}
    .cepi-choice-limit input,.cepi-choice-link-limits input{width:62px;min-height:34px;height:34px;padding:4px;text-align:center;border:1px solid #c9d7ed;border-radius:8px;font-size:13px}
    .cepi-choice-limit button{width:28px;height:32px;padding:0;border:0;border-radius:7px;background:linear-gradient(125deg,#2379ce,#4948ba);color:#fff;font-size:17px;font-weight:800;box-shadow:0 5px 11px #142b5055}
    .cepi-choice-limit button:disabled,.cepi-choice-limit input:disabled{opacity:.45;cursor:not-allowed}
    .cepi-choice-help{font-size:12px;color:#536988;margin:8px 0 0}
    .cepi-choice-link-limits{display:grid;gap:8px;margin-top:12px;padding:12px;border:1px solid #cbdaf4;border-radius:10px;background:#fff}
    .cepi-choice-link-limit-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cepi-choice-link-limit-row b{flex:1;min-width:140px;font-size:12px}
    .cepi-choice-link-limit-row .cepi-auto{border:0;background:linear-gradient(125deg,#2379ce,#4948ba);color:#fff;padding:7px;border-radius:7px;font-size:11px;font-weight:800;box-shadow:0 5px 11px #142b5055}
    .cepi-choice-link-limits .cepi-save-limits{width:max-content;background:linear-gradient(125deg,#169f79,#1673bd);color:#fff;border:0;padding:9px 14px;border-radius:8px;font-weight:800;box-shadow:0 7px 14px #10244755}
    .cepi-distribution-dialog{width:min(700px,calc(100vw - 24px));max-height:90dvh;display:flex;flex-direction:column}
    .cepi-distribution-dialog>.form{display:flex;flex-direction:column;gap:18px;overflow:auto}.cepi-distribution-stages{display:flex;gap:16px;flex-wrap:wrap}
    .cepi-distribution-stages button,.cepi-distribute-button,#cepiChoiceDistributionButton,#cepiChoiceManagerButton{position:relative;overflow:hidden;border:0;border-radius:10px;color:#fff;font-weight:800;box-shadow:0 9px 18px #10244755}
    .cepi-distribution-stages button{padding:12px 16px;background:linear-gradient(120deg,#26476e,#415b88)}
    .cepi-distribution-stages button[aria-pressed="true"]{background:linear-gradient(120deg,#236cd3,#6940d8)}
    .cepi-distribution-count{padding:17px;border-radius:14px;background:linear-gradient(130deg,#132d55,#35579d);color:#fff;box-shadow:0 11px 24px #14294b55}
    .cepi-distribution-count strong{display:block;font-size:34px;line-height:1.1}.cepi-distribution-count span{font-size:12px;font-weight:700}
    .cepi-distribution-people{border:1px solid #cbd9f3;border-radius:12px;overflow:hidden;background:#fff}
    .cepi-distribution-people summary{cursor:pointer;padding:13px 16px;background:linear-gradient(120deg,#1f4e87,#4b55ac);color:#fff;font-weight:800}
    .cepi-distribution-people ul{list-style:none;margin:0;padding:9px 16px}.cepi-distribution-people li{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #e6ecf7}
    .cepi-distribution-people li:last-child{border:0}.cepi-distribution-people li span{color:#176b60;font-weight:800}
    .cepi-distribute-button{width:100%;padding:13px 18px;background:linear-gradient(120deg,#0b956e,#1b79cc)}
    .cepi-distribution-dialog #cepiDistributionStatus{margin:0}
    #cepiChoiceDistributionButton{background:linear-gradient(120deg,#145b9a,#5843ca);padding:10px 15px}
    #cepiChoiceManagerButton{background:linear-gradient(120deg,#145b9a,#5843ca);padding:10px 15px}
    .cepi-distribute-button:after,#cepiChoiceDistributionButton:after,#cepiChoiceManagerButton:after,.cepi-choice-limit button:after,.cepi-auto:after,.cepi-save-limits:after{content:"";position:absolute;inset:0 auto 0 -70%;width:38%;transform:skewX(-24deg);background:linear-gradient(90deg,transparent,#ffffff85,transparent);animation:cepi-choice-shine 4s ease-in-out infinite;pointer-events:none}
    .cepi-choice-limit button,.cepi-auto,.cepi-save-limits{position:relative;overflow:hidden}
    @keyframes cepi-choice-shine{0%,55%{left:-70%}85%,100%{left:130%}}
    @media(prefers-reduced-motion:reduce){.cepi-distribute-button:after,#cepiChoiceDistributionButton:after,#cepiChoiceManagerButton:after,.cepi-choice-limit button:after,.cepi-auto:after,.cepi-save-limits:after{animation:none;display:none}}
    .cepi-choice-person{display:flex;align-items:center;gap:11px;min-width:0}.cepi-choice-person>span:last-child{min-width:0;line-height:1.3}
    .cepi-choice-avatar{width:48px;height:48px;flex:none;border-radius:50%;display:grid;place-items:center;background:#dce9fb;color:#315dbb;font-weight:800;font-size:18px;overflow:hidden}
    .cepi-choice-avatar img{width:100%;height:100%;object-fit:cover}
    .cepi-choice-links{display:grid;gap:12px;margin-top:18px}.cepi-choice-link{padding:15px;border:1px solid #d8e1f1;border-radius:12px;background:#f8faff}
    .cepi-choice-link b,.cepi-choice-link small{display:block}.cepi-choice-link small{color:#667085;margin:5px 0 10px}
    .cepi-choice-link-actions{display:flex;flex-wrap:wrap;gap:8px}.cepi-choice-link-actions .btn{border:0;font-size:13px;color:#fff;min-height:38px}
    .cepi-choice-link-actions .cepi-copy{background:linear-gradient(125deg,#2877d9,#4957e8)}
    .cepi-choice-link-actions .cepi-qr{background:linear-gradient(125deg,#f9d55a,#f4a93b);color:#3d310f}
    .cepi-choice-link-actions .cepi-pause{background:linear-gradient(125deg,#ed9b39,#d97728)}
    .cepi-choice-link-actions .cepi-activate{background:linear-gradient(125deg,#1ab77c,#0a9569)}
    .cepi-choice-link-actions .cepi-delete{background:linear-gradient(125deg,#ee5c62,#c92c42)}
    .cepi-choice-link-actions .cepi-edit-limits{background:linear-gradient(125deg,#247ca8,#524fd7)}
    .cepi-choice-qr{padding:15px;background:white;display:inline-block;margin-top:12px;border-radius:10px}
    .cepi-choice-qr svg{max-width:100%;height:auto}
    .cepi-choice-qr-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:14px}
    .cepi-choice-qr-actions .btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin:0;padding:9px 14px;text-decoration:none;font-weight:700}
    .cepi-choice-qr-actions .cepi-qr-download{background:#e9f2ff;color:#245db8;border:1px solid #c9dcf9}
    .cepi-choice-qr-actions .cepi-qr-print{background:linear-gradient(125deg,#6455dd,#8739dc);color:#fff;border:0}
    @media(max-width:640px){.cepi-choice-grid{grid-template-columns:1fr}.cepi-choice-link-actions .btn{flex:1 1 42%}.cepi-choice-member-row{flex-wrap:wrap}.cepi-choice-member-row>label{flex-basis:100%}.cepi-choice-limit{margin-left:27px}}
  `;
  document.head.appendChild(style);
  const modal=document.createElement('div'); modal.className='modal-bg cepi-modal hidden'; modal.id='cepiChoiceManagerModal';
  modal.innerHTML=`<section class="modal cepi-choice-dialog"><div class="modal-head"><div><h3>Links para escolher tutor</h3><div class="meta">Crie um link para cada grupo de turmas e escolha quem aparecerá nele.</div></div><button class="close" type="button" data-close-choice aria-label="Fechar">×</button></div><div class="form"><form id="cepiChoiceCreateForm"><div class="field"><label for="cepiChoiceLabel">Nome do link</label><select id="cepiChoiceLabel" required><option value="">Selecione uma etapa</option><option value="Ensino Médio">Ensino Médio</option><option value="Ensino Fundamental">Ensino Fundamental</option></select></div><div class="cepi-choice-grid"><div><b>Turmas deste link</b><div id="cepiChoiceClasses" class="cepi-choice-picks"></div></div><div><b>Pessoas disponíveis como tutor</b><div id="cepiChoiceMembers" class="cepi-choice-picks"></div><p class="cepi-choice-help">O sistema sugere vagas iguais por tutor. Ajuste o número se precisar; deixe no cálculo automático para acompanhar novas matrículas.</p></div></div><div class="actions"><button id="cepiChoiceCreate" class="btn primary" type="submit">Gerar link e QR Code</button></div></form><p id="cepiChoiceManagerStatus" class="meta" role="status"></p><div id="cepiChoiceLinks" class="cepi-choice-links"></div></div></section>`;
  document.body.appendChild(modal);
  const distributionModal=document.createElement('div');distributionModal.className='modal-bg cepi-modal hidden';distributionModal.id='cepiChoiceDistributionModal';
  distributionModal.innerHTML=`<section class="modal cepi-distribution-dialog"><div class="modal-head"><div><h3>Alunos sem tutor</h3><div class="meta">Confira as vagas e distribua os alunos quando desejar.</div></div><button class="close" type="button" data-close-distribution aria-label="Fechar">×</button></div><div class="form"><div class="cepi-distribution-stages" role="group" aria-label="Etapa de ensino"><button type="button" data-distribution-stage="fundamental_ii" aria-pressed="false">Ensino Fundamental</button><button type="button" data-distribution-stage="medio" aria-pressed="false">Ensino Médio</button></div><div id="cepiDistributionCount" class="cepi-distribution-count"><strong>—</strong><span>Escolha uma etapa para conferir os alunos sem tutor.</span></div><details class="cepi-distribution-people"><summary>Profissionais com vagas</summary><ul id="cepiDistributionPeople"><li>Escolha uma etapa acima.</li></ul></details><button id="cepiDistributeNow" class="cepi-distribute-button" type="button" disabled>Distribuir alunos sem tutor</button><p id="cepiDistributionStatus" class="meta" role="status"></p></div></section>`;
  document.body.appendChild(distributionModal);
  distributionModal.querySelector('[data-close-distribution]').onclick=()=>distributionModal.classList.add('hidden');
  modal.querySelectorAll('[data-close-choice]').forEach(button=>button.onclick=()=>modal.classList.add('hidden'));
  let candidates=[],links=[],printBranding=null,autoLimit=0,previewRequest=0;
  const customLimits=new Map();
  const selectedIds=(container)=>[...by(container).querySelectorAll('input[type="checkbox"]:checked')].map(input=>input.value);
  const validLimit=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=9999;
  async function refreshAutoLimit(){
    const request=++previewRequest,classIds=selectedIds('cepiChoiceClasses'),memberIds=selectedIds('cepiChoiceMembers');
    if(!classIds.length||!memberIds.length){autoLimit=0;updateLimitInputs();return;}
    const limits=Object.fromEntries(memberIds.filter(id=>customLimits.has(id)&&validLimit(customLimits.get(id))).map(id=>[id,Number(customLimits.get(id))]));
    const {data,error}=await db.rpc('cepi_choice_capacity_preview',{p_school_id:schoolId(),p_class_ids:classIds,p_member_ids:memberIds,p_limits:limits});
    if(request!==previewRequest)return;
    if(error){managerStatus('Não foi possível calcular as vagas. Tente novamente.');return;}
    autoLimit=Number(data)||0;updateLimitInputs();
  }
  function updateLimitInputs(){
    by('cepiChoiceMembers').querySelectorAll('[data-member-row]').forEach(row=>{
      const id=row.dataset.memberRow,checked=row.querySelector('input[type="checkbox"]').checked;
      const input=row.querySelector('input[type="number"]');input.disabled=!checked;
      row.querySelectorAll('button').forEach(button=>button.disabled=!checked);
      if(!customLimits.has(id))input.value=autoLimit||'';
      else input.value=customLimits.get(id);
      input.title=customLimits.has(id)?'Limite ajustado pela escola':'Cálculo automático';
    });
  }
  const managerStatus = value => {by('cepiChoiceManagerStatus').textContent=value;};
  function printQr(link,svg){
    const printWindow=window.open('','_blank');
    if(!printWindow){managerStatus('Permita a janela de impressão no navegador e tente novamente.');return;}
    const membership=window.getActiveSchoolMembership?.();
    const schoolName=printBranding?.school_name||membership?.schools?.name||membership?.name||'Escola';
    const logo=(data,alt)=>/^data:image\/(?:png|jpeg|webp);base64,/i.test(data||'')?`<img src="${esc(data)}" alt="${alt}">`:'';
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code · ${esc(link.label)}</title><style>@page{size:A4;margin:18mm}body{font-family:Arial,sans-serif;color:#18304c;text-align:center;margin:0}.header{display:grid;grid-template-columns:80px 1fr 80px;align-items:center;gap:12px;border-bottom:2px solid #2f69ae;padding-bottom:18px}.header img{max-width:78px;max-height:75px;object-fit:contain}.header small{display:block;font-size:12px;margin:4px}.header strong{display:block;font-size:19px;margin-top:8px}h1{font-size:28px;margin:36px 0 10px}.subtitle{font-size:17px;color:#425b76}.qr{margin:28px auto}.qr svg{width:105mm;height:105mm}.instruction{font-size:20px;font-weight:700;margin:12px 0}.link{font-size:13px;overflow-wrap:anywhere;color:#2a5b92}.footer{font-size:11px;color:#72849a;margin-top:28px}</style></head><body><div class="header"><div>${logo(printBranding?.school_logo_data,'Logo da escola')}</div><div><small>${esc(printBranding?.state_name||'')}</small><small>${esc(printBranding?.department_name||'')}</small><strong>${esc(schoolName)}</strong></div><div>${logo(printBranding?.state_logo_data,'Logo do estado')}</div></div><h1>Escolha seu tutor</h1><p class="subtitle">${esc(link.label)}</p><div class="qr">${svg}</div><p class="instruction">Escaneie o QR Code para escolher seu tutor.</p><p class="link">${esc(choiceUrl(link.token))}</p><p class="footer">SISTEMA CARÔMETRO · TUTORIA</p></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }
  function showQr(container,url){
    container.innerHTML='';
    if(typeof window.qrcode!=='function'){container.textContent='QR Code indisponível neste momento.';return;}
    const qr=window.qrcode(0,'M');qr.addData(url);qr.make();
    container.innerHTML=qr.createSvgTag(5,4);
    container.querySelector('svg')?.setAttribute('aria-label','QR Code do link para escolher tutor');
    const actions=document.createElement('div');actions.className='cepi-choice-qr-actions';
    const download=document.createElement('a');download.href=qr.createDataURL(5,4);
    download.download='qr-escolha-tutor.gif';download.className='btn cepi-qr-download';download.textContent='Baixar QR Code';
    actions.appendChild(download);
    const print=document.createElement('button');print.className='btn cepi-qr-print';print.type='button';print.dataset.print=container.dataset.qrDisplay;
    print.textContent='Imprimir QR Code';actions.appendChild(print);container.appendChild(actions);
  }
  function renderLinks(){
    by('cepiChoiceLinks').innerHTML=links.length?links.map(link=>{
      const classNames=(link.class_ids||[]).map(id=>classes.find(item=>item.id===id)?.name).filter(Boolean);
      const suggested=Math.max(1,Number(link.suggested_limit)||1);
      const limits=(link.member_ids||[]).map(id=>{
        const person=candidates.find(item=>item.member_id===id),name=person?.full_name||person?.email||'Pessoa indisponível';
        const custom=link.tutor_limits?.[id];
        return `<div class="cepi-choice-link-limit-row" data-limit-member="${esc(id)}"><b>${esc(name)}</b><label>Vagas <input type="number" min="1" max="9999" step="1" value="${esc(custom??suggested)}" aria-label="Limite de ${esc(name)}" data-custom="${custom!==undefined?'true':'false'}"></label><button class="cepi-auto" type="button" data-auto-limit="${esc(id)}">Usar cálculo</button></div>`;
      }).join('');
      return `<article class="cepi-choice-link" data-link="${esc(link.id)}"><b>${esc(link.label)} ${link.active?'· Ativo':'· Pausado'}</b><small>${esc(classNames.join(', '))} · ${(link.member_ids||[]).length} pessoa(s) · sugestão: ${suggested} tutorando(s) por pessoa</small><div class="cepi-choice-link-actions"><button class="btn cepi-copy" type="button" data-copy="${esc(link.id)}">Copiar link</button><button class="btn cepi-qr" type="button" data-qr="${esc(link.id)}">Mostrar QR Code</button><button class="btn cepi-edit-limits" type="button" data-edit-limits="${esc(link.id)}">Ajustar limites</button><button class="btn ${link.active?'cepi-pause':'cepi-activate'}" type="button" data-toggle="${esc(link.id)}">${link.active?'Pausar link':'Ativar link'}</button><button class="btn cepi-delete" type="button" data-delete="${esc(link.id)}">Excluir link</button></div><div class="cepi-choice-link-limits hidden" data-limits-editor="${esc(link.id)}"><strong>Vagas por pessoa</strong>${limits}<button class="cepi-save-limits" type="button" data-save-limits="${esc(link.id)}">Salvar limites</button></div><div class="cepi-choice-qr hidden" data-qr-display="${esc(link.id)}"></div></article>`;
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
    const brandingPromise=window.CarometroPrintBranding?.load(db,schoolId());
    const {data,error}=await db.rpc('list_cepi_tutor_candidates_with_photos',{p_school_id:schoolId()});
    if(error){managerStatus(error.message);return;}
    candidates=data||[];
    by('cepiChoiceClasses').innerHTML=classes.map(item=>`<label><input type="checkbox" value="${esc(item.id)}">${esc(item.name)}</label>`).join('');
    customLimits.clear();autoLimit=0;previewRequest++;
    by('cepiChoiceMembers').innerHTML=candidates.map(item=>{
      const name=item.full_name||item.email||'Usuário';
      const photo=item.photo_path?db.storage.from(item.photo_bucket==='profile-photos'?'profile-photos':'cepi-tutor-photos').getPublicUrl(item.photo_path).data.publicUrl:null;
      const avatar=photo?`<img src="${esc(photo)}" alt="">`:esc(name.trim().charAt(0).toUpperCase());
      return `<div class="cepi-choice-member-row" data-member-row="${esc(item.member_id)}"><label><input type="checkbox" value="${esc(item.member_id)}"><span class="cepi-choice-person"><span class="cepi-choice-avatar">${avatar}</span><span>${esc(name)} <small>· ${esc(roleName(item.role))}</small></span></span></label><div class="cepi-choice-limit"><span>Vagas</span><button type="button" data-limit-step="-1" disabled aria-label="Diminuir vagas de ${esc(name)}">−</button><input type="number" min="1" max="9999" step="1" disabled aria-label="Limite de tutorandos de ${esc(name)}"><button type="button" data-limit-step="1" disabled aria-label="Aumentar vagas de ${esc(name)}">+</button></div></div>`;
    }).join('');
    printBranding=await brandingPromise?.catch(()=>null) || null;
    await loadLinks();managerStatus('Selecione as turmas e as pessoas que aparecerão neste link.');
  }
  by('cepiChoiceLabel').onchange=()=>{
    const stage=by('cepiChoiceLabel').value==='Ensino Médio'?'medio':by('cepiChoiceLabel').value==='Ensino Fundamental'?'fundamental_ii':null;
    by('cepiChoiceClasses').querySelectorAll('input').forEach(input=>{
      const className=classes.find(item=>item.id===input.value)?.name||'';
      input.checked=!!stage && window.CepiBlocks?.stageForClassName(className)===stage;
    });
    refreshAutoLimit();
  };
  by('cepiChoiceClasses').onchange=refreshAutoLimit;
  by('cepiChoiceMembers').onchange=event=>{if(event.target.matches('input[type="checkbox"]'))refreshAutoLimit();};
  by('cepiChoiceMembers').oninput=event=>{
    if(!event.target.matches('input[type="number"]'))return;
    const id=event.target.closest('[data-member-row]')?.dataset.memberRow;
    if(id){customLimits.set(id,event.target.value);refreshAutoLimit();}
  };
  by('cepiChoiceMembers').onclick=event=>{
    const button=event.target.closest('[data-limit-step]');if(!button)return;
    const input=button.closest('[data-member-row]').querySelector('input[type="number"]');
    input.value=Math.min(9999,Math.max(1,(Number(input.value)||0)+Number(button.dataset.limitStep)));
    input.dispatchEvent(new Event('input',{bubbles:true}));
  };
  by('cepiChoiceCreateForm').onsubmit=async event=>{
    event.preventDefault();
    const classIds=selectedIds('cepiChoiceClasses'),memberIds=selectedIds('cepiChoiceMembers');
    if(!classIds.length||!memberIds.length){managerStatus('Selecione ao menos uma turma e uma pessoa.');return;}
    const limits=Object.fromEntries(memberIds.filter(id=>customLimits.has(id)).map(id=>[id,customLimits.get(id)]));
    if(Object.values(limits).some(value=>!validLimit(value))){managerStatus('Informe um limite entre 1 e 9999 vagas.');return;}
    for(const id of Object.keys(limits))limits[id]=Number(limits[id]);
    const button=by('cepiChoiceCreate');button.disabled=true;managerStatus('Gerando link...');
    const {error}=await db.rpc('create_cepi_tutor_choice_link_with_limits',{p_school_id:schoolId(),p_label:by('cepiChoiceLabel').value.trim(),p_class_ids:classIds,p_member_ids:memberIds,p_limits:limits});
    button.disabled=false;
    if(error){managerStatus(error.message);return;}
    by('cepiChoiceCreateForm').reset();customLimits.clear();autoLimit=0;updateLimitInputs();await loadLinks();managerStatus('Link criado. Copie ou mostre o QR Code para compartilhar.');
  };
  by('cepiChoiceLinks').oninput=event=>{
    if(event.target.matches('[data-limit-member] input[type="number"]'))event.target.dataset.custom='true';
  };
  by('cepiChoiceLinks').onclick=async event=>{
    const button=event.target.closest('button');if(!button)return;
    const id=button.dataset.copy||button.dataset.qr||button.dataset.toggle||button.dataset.delete||button.dataset.print||button.dataset.editLimits||button.dataset.saveLimits||button.closest('[data-link]')?.dataset.link;
    const link=links.find(item=>item.id===id);if(!link)return;
    if(button.dataset.editLimits){by('cepiChoiceLinks').querySelector(`[data-limits-editor="${id}"]`)?.classList.toggle('hidden');return;}
    if(button.dataset.autoLimit){const row=button.closest('[data-limit-member]'),input=row?.querySelector('input[type="number"]');if(input){input.value=Math.max(1,Number(link.suggested_limit)||1);input.dataset.custom='false';}return;}
    if(button.dataset.saveLimits){
      const editor=button.closest('[data-limits-editor]'),limits={};
      for(const row of editor.querySelectorAll('[data-limit-member]')){
        const input=row.querySelector('input[type="number"]');
        if(input.dataset.custom!=='true')continue;
        if(!validLimit(input.value)){managerStatus('Informe um limite entre 1 e 9999 vagas.');input.focus();return;}
        limits[row.dataset.limitMember]=Number(input.value);
      }
      button.disabled=true;
      const {error}=await db.rpc('set_cepi_tutor_choice_limits',{p_school_id:schoolId(),p_link_id:id,p_limits:limits});
      button.disabled=false;
      if(error){managerStatus(error.message);return;}
      await loadLinks();managerStatus('Limites atualizados. Novas escolhas já seguem os números salvos.');return;
    }
    if(button.dataset.copy){try{await navigator.clipboard.writeText(choiceUrl(link.token));managerStatus('Link copiado.');}catch{managerStatus(`Copie este link: ${choiceUrl(link.token)}`);}return;}
    if(button.dataset.qr){const box=by('cepiChoiceLinks').querySelector(`[data-qr-display="${id}"]`);box.classList.toggle('hidden');if(!box.classList.contains('hidden'))showQr(box,choiceUrl(link.token));button.textContent=box.classList.contains('hidden')?'Mostrar QR Code':'Ocultar QR Code';return;}
    if(button.dataset.print){const svg=button.closest('.cepi-choice-qr')?.querySelector('svg')?.outerHTML;if(svg)printQr(link,svg);return;}
    if(button.dataset.delete){
      if(!confirm(`Excluir o link “${link.label}”? Ele deixará de abrir para os alunos. As escolhas já feitas serão preservadas.`))return;
      const {error}=await db.rpc('delete_cepi_tutor_choice_link',{p_school_id:schoolId(),p_link_id:id});
      if(error){managerStatus(error.message);return;}
      await loadLinks();managerStatus('Link excluído. O histórico das escolhas foi preservado.');return;
    }
    const {error}=await db.rpc('set_cepi_tutor_choice_link_active',{p_school_id:schoolId(),p_link_id:id,p_active:!link.active});
    if(error){managerStatus(error.message);return;}await loadLinks();managerStatus(link.active?'Link pausado. Os alunos não poderão abri-lo até a reativação.':'Link ativado. Os alunos já podem acessá-lo.');
  };
  const managerButton=document.createElement('button');managerButton.id='cepiChoiceManagerButton';managerButton.type='button';managerButton.className='btn secondary';managerButton.textContent='Links para escolha';
  by('cepiManagementActions')?.appendChild(managerButton);managerButton.onclick=openManager;
  let distributionStage='',distributionCount=0,distributionRequest=0;
  const distributionStatus=text=>{by('cepiDistributionStatus').textContent=text;};
  async function loadDistribution(){
    if(!distributionStage)return;
    const request=++distributionRequest;distributionStatus('Conferindo alunos e vagas...');
    const {data,error}=await db.rpc('cepi_choice_unassigned_preview',{p_school_id:schoolId(),p_stage:distributionStage});
    if(request!==distributionRequest)return;
    if(error){distributionStatus(error.message);by('cepiDistributeNow').disabled=true;return;}
    distributionCount=Number(data?.unassigned)||0;
    by('cepiDistributionCount').innerHTML=`<strong>${distributionCount}</strong><span>aluno(s) sem tutor nesta etapa</span>`;
    by('cepiDistributionPeople').innerHTML=(data?.tutors||[]).length
      ?data.tutors.map(person=>`<li><b>${esc(person.name)}</b><span>${Number(person.free)||0} vaga(s)</span></li>`).join('')
      :'<li>Nenhum profissional com vaga nesta etapa.</li>';
    by('cepiDistributeNow').disabled=!distributionCount||!data?.tutors?.length;
    distributionStatus(data?.tutors?.length?'Os limites configurados em links são respeitados, mesmo com o link pausado. Sem link, o sistema divide as vagas entre os tutores ativos.':'Cadastre tutores na Tutoria ou confira os limites configurados.');
  }
  distributionModal.querySelector('.cepi-distribution-stages').onclick=event=>{
    const button=event.target.closest('[data-distribution-stage]');if(!button)return;
    distributionStage=button.dataset.distributionStage;
    distributionModal.querySelectorAll('[data-distribution-stage]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
    loadDistribution();
  };
  by('cepiDistributeNow').onclick=async()=>{
    if(!distributionStage||!distributionCount)return;
    const label=distributionStage==='medio'?'Ensino Médio':'Ensino Fundamental';
    if(!confirm(`Distribuir os alunos sem tutor do ${label} entre os profissionais com vagas?`))return;
    const button=by('cepiDistributeNow'),stage=distributionStage;button.disabled=true;
    distributionModal.querySelectorAll('[data-distribution-stage]').forEach(item=>item.disabled=true);
    let assigned=0,remaining=distributionCount;
    try{
      for(let batch=0;batch<100;batch++){
        distributionStatus(`Distribuindo... ${assigned} aluno(s) encaminhado(s).`);
        const {data,error}=await db.rpc('cepi_choice_distribute_unassigned',{p_school_id:schoolId(),p_stage:stage});
        if(error)throw error;
        assigned+=Number(data?.assigned)||0;remaining=Number(data?.remaining)||0;
        if(!data?.assigned||!remaining)break;
      }
      document.dispatchEvent(new Event('carometro:cepi-tutoring-changed'));
      await loadDistribution();
      distributionStatus(remaining?`${assigned} aluno(s) distribuído(s). ${remaining} ainda sem tutor; confira as vagas e turmas disponíveis.`:`${assigned} aluno(s) distribuído(s). Todos desta etapa estão com tutor.`);
    }catch(error){await loadDistribution();distributionStatus(`${assigned} aluno(s) distribuído(s). A operação foi interrompida: ${error?.message||'tente novamente'}.`);}
    finally{distributionModal.querySelectorAll('[data-distribution-stage]').forEach(item=>item.disabled=false);}
  };
  const distributionButton=document.createElement('button');distributionButton.id='cepiChoiceDistributionButton';distributionButton.type='button';distributionButton.textContent='Alunos sem tutor';
  by('cepiManagementActions')?.appendChild(distributionButton);
  distributionButton.onclick=()=>{if(!schoolId())return;distributionModal.classList.remove('hidden');if(distributionStage)loadDistribution();};
});
