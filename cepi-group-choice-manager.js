document.addEventListener('DOMContentLoaded',()=>{
  const esc=value=>{const node=document.createElement('span');node.textContent=String(value??'');return node.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;');};
  const schoolId=()=>window.getActiveSchoolId?.();
  const stageName=stage=>stage==='medio'?'Ensino Médio':'Ensino Fundamental';
  const linkUrl=token=>`${location.origin}/escolha-atividades/${encodeURIComponent(token)}`;
  const style=document.createElement('style');
  style.textContent=`
    .cepi-group-choice-launch,.cgc-button{position:relative;overflow:hidden;border:0;border-radius:11px;padding:11px 16px;color:#fff;font-weight:800;background:linear-gradient(120deg,#246dce,#6840d9);box-shadow:0 8px 18px #14284d58;cursor:pointer}
    .cepi-group-choice-launch{margin:0 0 17px}.cgc-button:after,.cepi-group-choice-launch:after{content:"";position:absolute;inset:0 auto 0 -70%;width:38%;transform:skewX(-24deg);background:linear-gradient(90deg,transparent,#ffffff75,transparent);animation:cgc-shine 4s ease-in-out infinite;pointer-events:none}
    @keyframes cgc-shine{0%,55%{left:-70%}85%,100%{left:130%}}@media(prefers-reduced-motion:reduce){.cgc-button:after,.cepi-group-choice-launch:after{display:none}}
    .cgc-button:disabled{opacity:.5;cursor:not-allowed}.cgc-button.green{background:linear-gradient(120deg,#089a70,#1680ae)}.cgc-button.yellow{background:linear-gradient(120deg,#ffdc63,#f1a72d);color:#362908}.cgc-button.red{background:linear-gradient(120deg,#f3686a,#c82e48)}
    .cepi-group-choice-mode{display:grid;gap:10px;padding:15px;border:1px solid #cbd9ee;border-radius:12px;background:linear-gradient(120deg,#f4f8ff,#f7f4ff)}
    .cepi-group-choice-mode label{display:flex!important;align-items:center;gap:9px;padding:10px;border-radius:9px;background:#fff}.cepi-group-choice-mode input{width:18px!important;min-height:18px!important;accent-color:#366bd0}
    .cepi-group-choice-mode small{color:#425675;font-weight:500}
    #cepiGroupChoiceModal{z-index:450!important}#cepiGroupChoiceModal .cgc-dialog{width:min(900px,calc(100vw - 22px));max-height:92dvh;display:flex;flex-direction:column}
    #cepiGroupChoiceModal .cgc-body{padding:18px;overflow:auto;display:grid;gap:17px}.cgc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    .cgc-field{display:grid;gap:6px;font-weight:750;color:#21395b}.cgc-field input,.cgc-field select{width:100%;min-height:42px;padding:8px 10px;border:1px solid #b9cae8;border-radius:10px;background:#fff;color:#182f50}
    .cgc-picker{border:1px solid #cbd9ee;border-radius:12px;overflow:hidden;background:#fff}.cgc-picker summary{cursor:pointer;padding:12px 15px;background:linear-gradient(120deg,#1e4d82,#5154a9);color:#fff;font-weight:800}
    .cgc-picker>div{max-height:240px;overflow:auto;padding:10px;display:grid;gap:7px}.cgc-option{display:flex;align-items:center;gap:9px;padding:9px;border-radius:9px;background:#f3f7ff;font-weight:650}.cgc-option input[type=checkbox]{width:18px;height:18px;flex:none;accent-color:#346bd5}
    .cgc-option.unavailable{background:#f8f9fc;color:#65758a}.cgc-option small{margin-left:auto;color:#aa3340;font-weight:700;text-align:right}.cgc-option input:disabled{cursor:not-allowed}
    .cgc-activity{display:grid;grid-template-columns:auto 1fr 110px;align-items:center;gap:8px;padding:10px;border-radius:10px;background:#f3f7ff}.cgc-activity input[type=checkbox]{width:18px;height:18px;accent-color:#346bd5}.cgc-activity input[type=number]{width:100%;min-height:36px;border:1px solid #c4d2e8;border-radius:8px;text-align:center}.cgc-activity b,.cgc-activity small{display:block}.cgc-activity small{color:#617187;font-weight:500}
    .cgc-actions{display:flex;flex-wrap:wrap;gap:10px}.cgc-link{border:1px solid #d2dcf0;border-radius:13px;padding:14px;background:#f8faff;display:grid;gap:8px}.cgc-link strong{color:#193b66}.cgc-link small{color:#596c87}.cgc-link .cgc-actions{margin-top:4px}
    .cgc-qr{padding:12px;background:#fff;border-radius:10px;width:max-content;max-width:100%}.cgc-qr svg{max-width:100%;height:auto}
    .cgc-status{min-height:20px;color:#9e2635;font-weight:700}.cgc-hint{margin:0;color:#516783;line-height:1.5}
    @media(max-width:650px){.cgc-grid{grid-template-columns:1fr}.cgc-activity{grid-template-columns:auto 1fr}.cgc-activity label{grid-column:2}.cgc-actions .cgc-button{flex:1 1 42%}}
  `;
  document.head.appendChild(style);
  const modal=document.createElement('div');modal.id='cepiGroupChoiceModal';modal.className='modal-bg cepi-modal hidden';
  modal.innerHTML=`<section class="modal cgc-dialog"><div class="modal-head"><div><h3>Escolha de Eletiva e Clube</h3><div class="meta">Um link para as duas escolhas do aluno.</div></div><button class="close" type="button" data-close aria-label="Fechar">×</button></div><div class="cgc-body"><div class="cgc-grid"><label class="cgc-field">Etapa<select id="cgcStage"><option value="fundamental_ii">Ensino Fundamental</option><option value="medio">Ensino Médio</option></select></label><label class="cgc-field">Ano letivo<input id="cgcYear" type="number" min="2000" max="2100"></label><label class="cgc-field">Semestre<select id="cgcSemester"><option value="1">1º semestre</option><option value="2">2º semestre</option></select></label></div><details class="cgc-picker" open><summary>Turmas que receberão este link</summary><div id="cgcClasses"></div></details><div class="cgc-grid"><details class="cgc-picker" open><summary>Eletivas disponíveis</summary><div id="cgcElectives"></div></details><details class="cgc-picker" open><summary>Clubes disponíveis</summary><div id="cgcClubs"></div></details></div><p class="cgc-hint">O sistema sugere vagas pelas turmas escolhidas. Você pode alterar cada número antes de gerar o link. Alunos incluídos manualmente já ocupam vagas.</p><div class="cgc-actions"><button class="cgc-button green" type="button" id="cgcCreate">Gerar link e QR Code</button></div><p class="cgc-status" id="cgcStatus" role="status"></p><div id="cgcLinks"></div></div></section>`;
  document.body.appendChild(modal);
  const by=id=>document.getElementById(id);
  let catalog={classes:[],groups:[],links:[]};
  const status=text=>{by('cgcStatus').textContent=text||'';};
  const selectedClasses=()=>[...by('cgcClasses').querySelectorAll('input:checked')].map(input=>input.value);
  const groupsForClass=(classId,kind)=>catalog.groups.filter(g=>g.kind===kind&&g.choice_mode==='student'&&g.year===Number(by('cgcYear').value)&&g.semester===Number(by('cgcSemester').value)&&g.class_ids?.includes(classId));
  const eligibleGroups=kind=>catalog.groups.filter(g=>g.kind===kind&&g.choice_mode==='student'&&g.year===Number(by('cgcYear').value)&&g.semester===Number(by('cgcSemester').value)&&g.class_ids?.some(id=>selectedClasses().includes(id)));
  function renderActivities(){
    for(const [kind,id] of [['eletiva','cgcElectives'],['clube','cgcClubs']]){
      const groups=eligibleGroups(kind);
      const classIds=selectedClasses();
      const allocation=new Map(groups.map(group=>[group.id,0]));
      for(const cls of catalog.classes.filter(item=>classIds.includes(item.id))){
        const choices=groups.filter(group=>group.class_ids?.includes(cls.id));
        if(!choices.length)continue;
        const count=Number(cls.students)||0,base=Math.floor(count/choices.length);
        choices.forEach((group,index)=>allocation.set(group.id,allocation.get(group.id)+base+(index<count%choices.length?1:0)));
      }
      by(id).innerHTML=groups.length?groups.map(g=>{
        const suggested=Math.max(Number(g.occupied)||0,allocation.get(g.id)||0,1);
        return `<div class="cgc-activity"><input type="checkbox" data-group="${esc(g.id)}" checked aria-label="Selecionar ${esc(g.title)}"><div><b>${esc(g.title)}</b><small>${g.occupied} participante(s) atual(is)${g.seats?' · '+g.seats+' vaga(s) cadastrada(s)':''}</small></div><label class="cgc-field">Vagas<input type="number" min="${Math.max(1,Number(g.occupied)||0)}" max="999" step="1" value="${g.seats||suggested}" data-seats="${esc(g.id)}" data-auto="${g.seats?'false':'true'}" aria-label="Vagas de ${esc(g.title)}"></label></div>`;
      }).join(''):'<p class="cgc-hint">Cadastre uma atividade deste semestre, marque “Os alunos escolhem pelo link” e vincule uma turma desta etapa.</p>';
    }
  }
  function recalcSuggestions(){
    const classes=selectedClasses();
    for(const kind of ['eletiva','clube']){
      const groups=eligibleGroups(kind).filter(group=>modal.querySelector(`[data-group="${group.id}"]`)?.checked);
      const seats=new Map(groups.map(group=>[group.id,0]));
      for(const cls of catalog.classes.filter(item=>classes.includes(item.id))){
        const choices=groups.filter(group=>group.class_ids?.includes(cls.id));
        if(!choices.length)continue;
        const count=Number(cls.students)||0,base=Math.floor(count/choices.length);
        choices.forEach((group,index)=>seats.set(group.id,seats.get(group.id)+base+(index<count%choices.length?1:0)));
      }
      groups.forEach(group=>{
        const input=modal.querySelector(`[data-seats="${group.id}"]`);
        if(input?.dataset.auto==='true')input.value=Math.max(Number(group.occupied)||0,seats.get(group.id)||0,1);
      });
    }
  }
  function renderClasses(){
    const stage=by('cgcStage').value;
    const classes=catalog.classes.filter(item=>item.stage===stage);
    by('cgcClasses').innerHTML=classes.map(item=>{
      const elective=groupsForClass(item.id,'eletiva').length>0;
      const club=groupsForClass(item.id,'clube').length>0;
      const ready=elective&&club;
      const missing=[!elective?'Eletiva':null,!club?'Clube':null].filter(Boolean).join(' e ');
      return `<label class="cgc-option ${ready?'':'unavailable'}"><input type="checkbox" value="${esc(item.id)}" ${ready?'checked':'disabled'}> ${esc(item.name)} · ${Number(item.students)||0} aluno(s)${ready?'':`<small>Falta ${missing} para esta turma</small>`}</label>`;
    }).join('')||'<p class="cgc-hint">Nenhuma turma ativa nesta etapa.</p>';
    if(classes.length&&!classes.some(item=>groupsForClass(item.id,'eletiva').length&&groupsForClass(item.id,'clube').length)){
      by('cgcClasses').insertAdjacentHTML('beforeend','<p class="cgc-hint">Cadastre ao menos uma Eletiva e um Clube no modo “Os alunos escolhem pelo link” para a mesma turma, ano e semestre.</p>');
    }
    renderActivities();
  }
  function renderLinks(){
    by('cgcLinks').innerHTML=(catalog.links||[]).map(link=>`<article class="cgc-link" data-link="${esc(link.id)}"><strong>${stageName(link.stage)} · ${link.semester}º semestre de ${link.year} · ${link.active?'Ativo':'Pausado'}</strong><small>${(link.class_ids||[]).length} turma(s) · ${(link.group_ids||[]).length} atividade(s)</small><div class="cgc-actions"><button class="cgc-button" type="button" data-copy="${esc(link.id)}">Copiar link</button><button class="cgc-button yellow" type="button" data-qr="${esc(link.id)}">Mostrar QR Code</button><button class="cgc-button ${link.active?'yellow':'green'}" type="button" data-toggle="${esc(link.id)}">${link.active?'Pausar':'Ativar'} link</button><button class="cgc-button red" type="button" data-delete="${esc(link.id)}">Excluir link</button></div><div class="cgc-qr hidden" data-qr-box="${esc(link.id)}"></div></article>`).join('')||'<p class="cgc-hint">Nenhum link criado. Cadastre atividades e escolha as turmas acima.</p>';
  }
  async function load(initial=false){
    status('Carregando atividades...');
    const {data,error}=await db.rpc('cepi_group_choice_catalog',{p_school_id:schoolId()});
    if(error){status(error.message);return;}
    catalog=data||{classes:[],groups:[],links:[]};
    if(initial){
      const periods=[...new Set(catalog.groups.filter(group=>group.choice_mode==='student'&&group.semester).map(group=>`${group.year}:${group.semester}`))]
        .sort((a,b)=>Number(b.split(':')[0])-Number(a.split(':')[0])||Number(b.split(':')[1])-Number(a.split(':')[1]));
      const readyPeriod=periods.find(period=>{
        const [groupYear,semester]=period.split(':').map(Number);
        return catalog.classes.some(cls=>cls.stage===by('cgcStage').value&&['eletiva','clube'].every(kind=>catalog.groups.some(group=>group.kind===kind&&group.choice_mode==='student'&&group.year===groupYear&&group.semester===semester&&group.class_ids?.includes(cls.id))));
      });
      if(readyPeriod){const [groupYear,semester]=readyPeriod.split(':');by('cgcYear').value=groupYear;by('cgcSemester').value=semester;}
    }
    renderClasses();renderLinks();status('');
  }
  document.addEventListener('carometro:open-group-choice',()=>{
    if(!schoolId())return;
    by('cgcYear').value=new Date().getFullYear();
    modal.classList.remove('hidden');load(true);
  });
  modal.querySelector('[data-close]').onclick=()=>modal.classList.add('hidden');
  modal.onclick=event=>{if(event.target===modal)modal.classList.add('hidden');};
  by('cgcStage').onchange=renderClasses;
  by('cgcYear').onchange=renderClasses;
  by('cgcSemester').onchange=renderClasses;
  by('cgcClasses').onchange=renderActivities;
  for(const id of ['cgcElectives','cgcClubs']){
    by(id).addEventListener('change',event=>{if(event.target.matches('[data-group]'))recalcSuggestions();});
    by(id).addEventListener('input',event=>{if(event.target.matches('[data-seats]'))event.target.dataset.auto='false';});
  }
  by('cgcCreate').onclick=async()=>{
    const classIds=selectedClasses();
    const chosen=[...modal.querySelectorAll('[data-group]:checked')].map(input=>input.dataset.group);
    const selectedGroups=catalog.groups.filter(g=>chosen.includes(g.id));
    if(!classIds.length){status('Selecione ao menos uma turma com Eletiva e Clube disponíveis.');return;}
    const uncovered=classIds.filter(classId=>!['eletiva','clube'].every(kind=>selectedGroups.some(group=>group.kind===kind&&group.class_ids?.includes(classId))));
    if(uncovered.length){status(`Confira as atividades marcadas para ${uncovered.map(id=>catalog.classes.find(item=>item.id===id)?.name||'uma turma').join(', ')}. Cada turma do link precisa de uma Eletiva e um Clube.`);return;}
    const seats={};
    for(const group of selectedGroups){
      const value=Number(modal.querySelector(`[data-seats="${group.id}"]`)?.value);
      if(!Number.isInteger(value)||value<Math.max(1,Number(group.occupied)||0)||value>999){status(`Confira as vagas de ${group.title}.`);return;}
      seats[group.id]=value;
    }
    const button=by('cgcCreate');button.disabled=true;status('Criando link...');
    const {error}=await db.rpc('cepi_group_choice_create_link',{p_school_id:schoolId(),p_stage:by('cgcStage').value,p_year:Number(by('cgcYear').value),p_semester:Number(by('cgcSemester').value),p_class_ids:classIds,p_group_ids:chosen,p_seats:seats});
    button.disabled=false;
    if(error){status(error.message);return;}
    await load();status('Link criado. Copie o endereço ou mostre o QR Code abaixo.');
  };
  by('cgcLinks').onclick=async event=>{
    const button=event.target.closest('button');if(!button)return;
    const id=button.dataset.copy||button.dataset.qr||button.dataset.toggle||button.dataset.delete||button.dataset.download||button.dataset.print;
    const link=catalog.links.find(item=>item.id===id);if(!link)return;
    if(button.dataset.copy){try{await navigator.clipboard.writeText(linkUrl(link.token));status('Link copiado.');}catch{status('Não foi possível copiar.');}return;}
    if(button.dataset.qr){
      const box=by('cgcLinks').querySelector(`[data-qr-box="${id}"]`);
      box.classList.toggle('hidden');button.textContent=box.classList.contains('hidden')?'Mostrar QR Code':'Ocultar QR Code';
      if(!box.classList.contains('hidden')){
        if(typeof window.qrcode!=='function'){box.textContent='QR Code indisponível.';return;}
        const qr=window.qrcode(0,'M');qr.addData(linkUrl(link.token));qr.make();
        box.innerHTML=qr.createSvgTag(4,2)+`<div class="cgc-actions"><button class="cgc-button" type="button" data-download="${esc(id)}">Baixar QR Code</button><button class="cgc-button green" type="button" data-print="${esc(id)}">Imprimir QR Code</button></div>`;
      }return;
    }
    if(button.dataset.download){
      const qr=window.qrcode(0,'M');qr.addData(linkUrl(link.token));qr.make();
      const a=document.createElement('a');a.href=qr.createDataURL(5,4);a.download='qr-eletiva-clube.gif';a.click();return;
    }
    if(button.dataset.print){
      const box=by('cgcLinks').querySelector(`[data-qr-box="${id}"]`);
      const svg=box?.querySelector('svg')?.outerHTML;if(!svg){status('Mostre o QR Code antes de imprimir.');return;}
      const popup=window.open('','_blank');if(!popup){status('Permita a abertura da janela de impressão.');return;}
      popup.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Escolha de Eletiva e Clube</title><style>body{font:18px Arial,sans-serif;text-align:center;color:#183b66;padding:25px}svg{width:360px;max-width:80vw;height:auto}h1{font-size:30px}p{margin:14px}</style><p>${esc(catalog.school||'Escola')}</p><h1>Escolha sua Eletiva e seu Clube</h1><p>${esc(stageName(link.stage))} · ${link.semester}º semestre de ${link.year}</p>${svg}<p>Escaneie o QR Code para fazer suas escolhas.</p><p>${esc(linkUrl(link.token))}</p></html>`);
      popup.document.close();popup.focus();popup.print();return;
    }
    if(button.dataset.delete&&!confirm('Excluir este link? O endereço deixará de funcionar. As participações já registradas serão preservadas.'))return;
    button.disabled=true;
    const {error}=await db.rpc('cepi_group_choice_link_status',{p_school_id:schoolId(),p_link_id:id,p_active:!link.active,p_delete:!!button.dataset.delete});
    button.disabled=false;if(error){status(error.message);return;}
    await load();status(button.dataset.delete?'Link excluído.':link.active?'Link pausado.':'Link ativado.');
  };
});
