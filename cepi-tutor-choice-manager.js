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
    .cepi-choice-qr{padding:15px;background:white;display:inline-block;margin-top:12px;border-radius:10px}
    .cepi-choice-qr svg{max-width:100%;height:auto}
    .cepi-choice-qr-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:14px}
    .cepi-choice-qr-actions .btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin:0;padding:9px 14px;text-decoration:none;font-weight:700}
    .cepi-choice-qr-actions .cepi-qr-download{background:#e9f2ff;color:#245db8;border:1px solid #c9dcf9}
    .cepi-choice-qr-actions .cepi-qr-print{background:linear-gradient(125deg,#6455dd,#8739dc);color:#fff;border:0}
    @media(max-width:640px){.cepi-choice-grid{grid-template-columns:1fr}.cepi-choice-link-actions .btn{flex:1 1 42%}}
  `;
  document.head.appendChild(style);
  const modal=document.createElement('div'); modal.className='modal-bg cepi-modal hidden'; modal.id='cepiChoiceManagerModal';
  modal.innerHTML=`<section class="modal cepi-choice-dialog"><div class="modal-head"><div><h3>Links para escolher tutor</h3><div class="meta">Crie um link para cada grupo de turmas e escolha quem aparecerá nele.</div></div><button class="close" type="button" data-close-choice aria-label="Fechar">×</button></div><div class="form"><form id="cepiChoiceCreateForm"><div class="field"><label for="cepiChoiceLabel">Nome do link</label><select id="cepiChoiceLabel" required><option value="">Selecione uma etapa</option><option value="Ensino Médio">Ensino Médio</option><option value="Ensino Fundamental">Ensino Fundamental</option></select></div><div class="cepi-choice-grid"><div><b>Turmas deste link</b><div id="cepiChoiceClasses" class="cepi-choice-picks"></div></div><div><b>Pessoas disponíveis como tutor</b><div id="cepiChoiceMembers" class="cepi-choice-picks"></div></div></div><div class="actions"><button id="cepiChoiceCreate" class="btn primary" type="submit">Gerar link e QR Code</button></div></form><p id="cepiChoiceManagerStatus" class="meta" role="status"></p><div id="cepiChoiceLinks" class="cepi-choice-links"></div></div></section>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-close-choice]').forEach(button=>button.onclick=()=>modal.classList.add('hidden'));
  let candidates=[],links=[],printBranding=null;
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
      return `<article class="cepi-choice-link" data-link="${esc(link.id)}"><b>${esc(link.label)} ${link.active?'· Ativo':'· Pausado'}</b><small>${esc(classNames.join(', '))} · ${(link.member_ids||[]).length} pessoa(s)</small><div class="cepi-choice-link-actions"><button class="btn cepi-copy" type="button" data-copy="${esc(link.id)}">Copiar link</button><button class="btn cepi-qr" type="button" data-qr="${esc(link.id)}">Mostrar QR Code</button><button class="btn ${link.active?'cepi-pause':'cepi-activate'}" type="button" data-toggle="${esc(link.id)}">${link.active?'Pausar link':'Ativar link'}</button><button class="btn cepi-delete" type="button" data-delete="${esc(link.id)}">Excluir link</button></div><div class="cepi-choice-qr hidden" data-qr-display="${esc(link.id)}"></div></article>`;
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
    by('cepiChoiceMembers').innerHTML=candidates.map(item=>{
      const name=item.full_name||item.email||'Usuário';
      const photo=item.photo_path?db.storage.from(item.photo_bucket==='profile-photos'?'profile-photos':'cepi-tutor-photos').getPublicUrl(item.photo_path).data.publicUrl:null;
      const avatar=photo?`<img src="${esc(photo)}" alt="">`:esc(name.trim().charAt(0).toUpperCase());
      return `<label><input type="checkbox" value="${esc(item.member_id)}"><span class="cepi-choice-person"><span class="cepi-choice-avatar">${avatar}</span><span>${esc(name)} <small>· ${esc(roleName(item.role))}</small></span></span></label>`;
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
  };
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
    const id=button.dataset.copy||button.dataset.qr||button.dataset.toggle||button.dataset.delete||button.dataset.print;
    const link=links.find(item=>item.id===id);if(!link)return;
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
});
