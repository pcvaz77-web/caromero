(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const rich = () => window.CepiRichText;
  let context = null;
  let versions = [];
  let modal = null;
  const $ = selector => modal?.querySelector(selector);
  const status = text => { const node=$('[data-adapt-status]'); if(node) node.textContent=text || ''; };
  const sourceRows = () => [...context.questions].sort((a,b)=>a.number-b.number);
  const allowedStudents = () => context.students.filter(item => item.enrollment_status==='active' && context.test.class_ids.includes(item.class_id) && context.setup?.student_ids?.includes(item.id));
  const studentName = id => allowedStudents().find(item=>item.id===id)?.full_name || 'Aluno não encontrado';
  const className = id => context.classes.find(item=>item.id===id)?.name || 'Turma';
  const sameSchool = () => context && window.getActiveSchoolId?.()===context.schoolId;

  function setup() {
    if(modal) return;
    modal=document.createElement('div');
    modal.className='cepi-adapt-backdrop hidden';
    modal.innerHTML='<section class="cepi-adapt-dialog" role="dialog" aria-modal="true" aria-labelledby="cepiAdaptTitle"><header><div><small>MEU CEPI · PROVAS</small><h2 id="cepiAdaptTitle">Prova adaptada escrita</h2></div><button type="button" data-adapt-close aria-label="Fechar">×</button></header><div class="cepi-adapt-body"><p data-adapt-status role="status" aria-live="polite"></p><div data-adapt-content></div></div></section>';
    document.body.append(modal);
    $('[data-adapt-close]').onclick=close;
    modal.addEventListener('click',event=>{if(event.target===modal)close();});
    modal.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
  }
  function close() { modal?.classList.add('hidden'); context=null; }
  async function refresh() {
    if(!sameSchool()) throw new Error('A escola ativa mudou. Abra Meu CEPI novamente.');
    const result=await db.from('cepi_written_adaptations').select('*').eq('school_id',context.schoolId).eq('test_id',context.test.id).is('archived_at',null).order('created_at',{ascending:false});
    if(result.error) throw result.error;
    if(!sameSchool()) throw new Error('A escola ativa mudou. Abra Meu CEPI novamente.');
    versions=result.data || [];
  }
  function list() {
    const content=$('[data-adapt-content]');
    content.innerHTML=`<div class="cepi-adapt-intro"><p>Versão escrita vinculada a <strong>${esc(window.CepiBlocks.displayTitle(context.test.title))}</strong>. Respostas feitas à mão e corrigidas pelo professor. Não usa gabarito nem cartão-resposta.</p><button class="btn primary" type="button" data-adapt-new>＋ Criar versão adaptada</button></div><div class="cepi-adapt-list">${versions.map(item=>`<article><h3>${esc(item.title)}</h3><p>${item.questions.length} questão(ões) · ${item.student_id?`Aluno: ${esc(studentName(item.student_id))}`:'Sem aluno definido'} · fonte ${item.font_size} pt</p><div class="cepi-adapt-actions"><button class="btn secondary" type="button" data-adapt-edit="${esc(item.id)}">Editar</button><button class="btn primary" type="button" data-adapt-print="${esc(item.id)}">Imprimir / salvar PDF</button></div></article>`).join('') || '<p class="cepi-adapt-empty">Nenhuma versão adaptada foi criada para esta prova.</p>'}</div>`;
    content.querySelector('[data-adapt-new]').onclick=()=>form();
    content.querySelectorAll('[data-adapt-edit]').forEach(button=>button.onclick=()=>form(versions.find(item=>item.id===button.dataset.adaptEdit)));
    content.querySelectorAll('[data-adapt-print]').forEach(button=>button.onclick=()=>printVersion(versions.find(item=>item.id===button.dataset.adaptPrint)));
  }
  function originalPrompt(question) {
    const text=rich().plain(question.statement || '');
    return String(text).replace(/\r/g,'').trim();
  }
  const allowedColor=value=>{
    const raw=String(value||'').trim().toLowerCase();
    if(/^#[0-9a-f]{6}$/.test(raw))return raw;
    const rgb=raw.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
    return rgb&&rgb.slice(1).every(part=>Number(part)<=255)?'#'+rgb.slice(1).map(part=>Number(part).toString(16).padStart(2,'0')).join(''):'';
  };
  function cleanPromptHtml(value) {
    const source=new DOMParser().parseFromString(String(value||''),'text/html');
    const output=document.createElement('div');
    const clean=(node,parent)=>{
      if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.textContent));return;}
      if(node.nodeType!==Node.ELEMENT_NODE)return;
      const tag=node.tagName;
      if(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','IMG','FORM','INPUT','BUTTON','LINK'].includes(tag))return;
      if(tag==='BR'){parent.append(document.createElement('br'));return;}
      const allowed={B:'strong',STRONG:'strong',I:'em',EM:'em',U:'u',SPAN:'span',FONT:'span',DIV:'div',P:'p',UL:'ul',OL:'ol',LI:'li'};
      const element=allowed[tag]?document.createElement(allowed[tag]):document.createDocumentFragment();
      if(element.nodeType===Node.ELEMENT_NODE){
        const size=node.style.fontSize.match(/^(1[2-9]|2[0-8])(px|pt)$/);
        const color=allowedColor(node.style.color || (tag==='FONT'?node.getAttribute('color'):''));
        const highlight=allowedColor(node.style.backgroundColor);
        const family=({Arial:'Arial',Calibri:'Calibri',Verdana:'Verdana','Times New Roman':'Times New Roman'})[node.style.fontFamily.replace(/["']/g,'')];
        const alignValue=node.style.textAlign||node.getAttribute('align')||'';
        const align=['left','center','right','justify'].includes(alignValue)?alignValue:'';
        if(size)element.style.fontSize=`${size[1]}${size[2]}`;
        if(color)element.style.color=color;
        if(highlight)element.style.backgroundColor=highlight;
        if(family)element.style.fontFamily=family;
        if(align)element.style.textAlign=align;
      }
      [...node.childNodes].forEach(child=>clean(child,element));
      parent.append(element);
    };
    [...source.body.childNodes].forEach(node=>clean(node,output));
    return output.innerHTML;
  }
  function installQuestionEditors(form,selected) {
    const palette=[['#111111','Preto'],['#2563eb','Azul'],['#dc2626','Vermelho'],['#15803d','Verde'],['#7c3aed','Roxo'],['#ea580c','Laranja']];
    const highlights=[['#fff176','Amarelo'],['#bbf7d0','Verde'],['#bfdbfe','Azul'],['#fecaca','Rosa'],['#e9d5ff','Lilás']];
    const colorMenu=(kind,label,choices,reset)=>`<details class="cepi-adapt-color-menu" data-color-menu="${kind}"><summary><span class="cepi-adapt-color-icon" data-color-preview="${kind}" style="--chosen:${kind==='color'?'#111111':'#ffffff'}">${kind==='color'?'A':'▰'}</span><span>${label}<small data-color-name="${kind}">${reset}</small></span>⌄</summary><div class="cepi-adapt-palette"><button type="button" data-color-choice="${kind}" data-value="reset">${reset}</button>${choices.map(([hex,name])=>`<button type="button" data-color-choice="${kind}" data-value="${hex}"><span class="cepi-adapt-swatch" style="background:${hex}"></span>${name}</button>`).join('')}<label>Outra cor <input type="color" data-custom-color="${kind}" value="${kind==='color'?'#2563eb':'#fff176'}"></label></div></details>`;
    let savedRange=null;
    const remember=editor=>{
      const selection=window.getSelection();
      if(!selection?.rangeCount)return;
      const range=selection.getRangeAt(0);
      if(editor.contains(range.commonAncestorContainer))savedRange=range.cloneRange();
    };
    const apply=(editor,tag,property,value)=>{
      if(!savedRange || savedRange.collapsed || !editor.contains(savedRange.commonAncestorContainer)){
        status('Digite o enunciado e selecione o trecho que deseja formatar.');return;
      }
      const selection=window.getSelection(),wrapper=document.createElement(tag);
      if(property)wrapper.style[property]=value;
      wrapper.append(savedRange.extractContents());savedRange.insertNode(wrapper);
      selection.removeAllRanges();const range=document.createRange();range.selectNodeContents(wrapper);selection.addRange(range);savedRange=range.cloneRange();
      editor.focus();status('');
    };
    const command=(editor,name)=>{
      if(!savedRange || !editor.contains(savedRange.commonAncestorContainer)){status('Clique no enunciado antes de formatar.');return;}
      editor.focus();const selection=window.getSelection();selection.removeAllRanges();selection.addRange(savedRange);
      document.execCommand(name,false,null);remember(editor);status('');
    };
    form.querySelectorAll('[data-adapt-question]:not([data-editor-ready])').forEach(row=>{
      row.setAttribute('data-editor-ready','');
      const textarea=row.querySelector('[name="prompt"]');
      const existing=row.hasAttribute('data-own-index')?selected.own[Number(row.dataset.ownIndex)]:selected.bySource.get(row.dataset.sourceId);
      const wrapper=document.createElement('div');wrapper.className='cepi-adapt-editor-wrap';
      wrapper.innerHTML=`<div class="cepi-adapt-editor-title">Enunciado para esta versão</div><div class="cepi-adapt-toolbar" role="toolbar" aria-label="Formatar enunciado"><select data-format="family" aria-label="Fonte"><option>Arial</option><option>Calibri</option><option>Verdana</option><option>Times New Roman</option></select><button type="button" data-format="smaller" aria-label="Diminuir fonte">A−</button><select data-format="size" aria-label="Tamanho da fonte"><option value="">Tamanho</option>${[12,14,16,18,20,24,28].map(size=>`<option value="${size}">${size} pt</option>`).join('')}</select><button type="button" data-format="larger" aria-label="Aumentar fonte">A＋</button><span class="cepi-adapt-toolbar-divider"></span><button type="button" data-format="bold" aria-label="Negrito"><b>B</b></button><button type="button" data-format="italic" aria-label="Itálico"><i>I</i></button><button type="button" data-format="underline" aria-label="Sublinhado"><u>S</u></button><span class="cepi-adapt-toolbar-divider"></span>${colorMenu('color','Cor das letras',palette,'Cor original')}${colorMenu('highlight','Marca-texto',highlights,'Sem cor')}<span class="cepi-adapt-toolbar-divider"></span><button type="button" data-format="justifyLeft" aria-label="Alinhar à esquerda">☰</button><button type="button" data-format="justifyCenter" aria-label="Centralizar">≡</button><button type="button" data-format="justifyRight" aria-label="Alinhar à direita">☷</button><button type="button" data-format="insertUnorderedList" aria-label="Lista com marcadores">• ≡</button></div><div class="cepi-adapt-editor" data-prompt-editor contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="Enunciado adaptado" data-placeholder="Digite o enunciado adaptado aqui"></div><small class="cepi-adapt-editor-hint">Digite normalmente. Selecione uma palavra ou trecho para mudar a fonte, a cor ou o marca-texto. Use “Cor original” e “Sem cor” para desfazer essas cores.</small>`;
      textarea.closest('label').replaceWith(wrapper);
      const editor=wrapper.querySelector('[data-prompt-editor]');
      editor.innerHTML=cleanPromptHtml(existing?.prompt_html||esc(existing?.prompt||'').replace(/\n/g,'<br>'));
      editor.addEventListener('mouseup',()=>remember(editor));
      editor.addEventListener('keyup',()=>remember(editor));
      editor.addEventListener('paste',event=>{
        event.preventDefault();
        document.execCommand('insertText',false,event.clipboardData?.getData('text/plain')||'');
      });
      wrapper.querySelectorAll('[data-format]').forEach(control=>{
        control.addEventListener('pointerdown',()=>remember(editor));
        if(control.tagName==='BUTTON'){
          control.addEventListener('mousedown',event=>event.preventDefault());
          control.onclick=()=>{
            const kind=control.dataset.format;
            if(['justifyLeft','justifyCenter','justifyRight','insertUnorderedList'].includes(kind)){command(editor,kind);return;}
            if(kind==='smaller'||kind==='larger'){
              const sizes=[12,14,16,18,20,24,28],select=wrapper.querySelector('[data-format="size"]');
              const current=Number(select.value)||14,next=sizes[Math.max(0,Math.min(sizes.length-1,sizes.indexOf(current)+(kind==='larger'?1:-1)))];
              select.value=String(next);apply(editor,'span','fontSize',`${next}pt`);return;
            }
            apply(editor,{bold:'strong',italic:'em',underline:'u'}[kind]);
          };
        }else control.onchange=()=>{
          const kind=control.dataset.format;
          if(kind==='size'&&!control.value)return;
          apply(editor,'span',kind==='size'?'fontSize':'fontFamily',kind==='size'?`${control.value}pt`:control.value);
        };
      });
      const chooseColor=(kind,value,name)=>{
        const reset=value==='reset',color=reset?(kind==='color'?'#111111':'#ffffff'):value;
        const menu=wrapper.querySelector(`[data-color-menu="${kind}"]`);
        menu.querySelector(`[data-color-preview="${kind}"]`).style.setProperty('--chosen',color);
        menu.querySelector(`[data-color-name="${kind}"]`).textContent=name;
        menu.querySelectorAll('[data-color-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===value)));
        menu.open=false;
        apply(editor,'span',kind==='color'?'color':'backgroundColor',color);
      };
      wrapper.querySelectorAll('[data-color-choice]').forEach(button=>{
        button.addEventListener('pointerdown',()=>remember(editor));
        button.onclick=()=>chooseColor(button.dataset.colorChoice,button.dataset.value,button.textContent.trim());
      });
      wrapper.querySelectorAll('[data-custom-color]').forEach(input=>{
        input.addEventListener('pointerdown',()=>remember(editor));
        input.onchange=()=>chooseColor(input.dataset.customColor,input.value,input.value.toUpperCase());
      });
    });
  }
  function ownQuestionMarkup(saved,index) {
    return `<article data-adapt-question data-own-index="${index}"><div class="cepi-adapt-own-heading"><strong>Questão adaptada própria</strong><button class="btn secondary" type="button" data-adapt-remove-own>Remover questão</button></div><div class="cepi-adapt-question-fields"><label>Componente curricular<input name="subject" maxlength="120" required placeholder="Ex.: Língua Portuguesa" value="${esc(saved?.subject||'')}"></label><label>Enunciado para esta versão<textarea name="prompt" rows="5" maxlength="30000" placeholder="Digite o enunciado adaptado aqui">${esc(saved?.prompt||'')}</textarea></label><div class="cepi-adapt-question-options"><label>Linhas para resposta<input name="response_lines" type="number" min="2" max="20" value="${Number(saved?.response_lines||6)}"></label></div></div></article>`;
  }
  function form(version=null) {
    if(!sameSchool())return status('A escola ativa mudou. Abra Meu CEPI novamente.');
    const selected={bySource:new Map((version?.questions||[]).filter(item=>item.source_question_id).map(item=>[item.source_question_id,item])),own:(version?.questions||[]).filter(item=>!item.source_question_id)};
    const students=allowedStudents();
    const rows=sourceRows();
    const own=selected.own.length?selected.own:rows.length?[]:[null];
    $('[data-adapt-content]').innerHTML=`<form class="cepi-adapt-form"><div class="cepi-adapt-actions"><button class="btn secondary" type="button" data-adapt-back>← Versões da prova</button></div><p class="cepi-adapt-hint">Crie questões próprias para a prova adaptada ou aproveite questões da prova original. As alternativas e o gabarito da prova comum não são copiados. Você pode reduzir o número de questões e ajustar o espaço de resposta.</p><div class="cepi-adapt-fields"><label>Nome da versão<input name="title" maxlength="160" required value="${esc(version?.title||'Prova adaptada escrita')}"></label><label>Aluno (opcional)<select name="student_id"><option value="">Preencher nome à mão</option>${students.map(item=>`<option value="${esc(item.id)}" ${version?.student_id===item.id?'selected':''}>${esc(item.full_name)} · ${esc(className(item.class_id))}</option>`).join('')}</select></label><label>Tamanho da fonte<select name="font_size">${[12,14,16,18,20].map(size=>`<option value="${size}" ${Number(version?.font_size||14)===size?'selected':''}>${size} pt</option>`).join('')}</select></label><label class="cepi-adapt-wide">Orientações para o aluno<textarea name="instructions" maxlength="1500" rows="3" placeholder="Leia as questões e responda nos espaços indicados.">${esc(version?.instructions||'Leia as questões e responda nos espaços indicados.')}</textarea></label></div><div class="cepi-adapt-question-heading"><h3>Questões escritas</h3><div><button class="btn secondary" type="button" data-adapt-all>Selecionar todas da original</button><button class="btn secondary" type="button" data-adapt-none>Desmarcar todas da original</button></div></div><div class="cepi-adapt-questions">${rows.map(q=>{const saved=selected.bySource.get(q.id);return `<article data-source-id="${esc(q.id)}"><label class="cepi-adapt-include"><input type="checkbox" name="include" ${version?(saved?'checked':''):'checked'}> Usar questão ${q.number} · ${esc(q.subject)}</label><div class="cepi-adapt-question-fields"><details><summary>Ver questão original</summary><p>${esc(originalPrompt(q))}</p></details><label>Enunciado para esta versão<textarea name="prompt" rows="5" maxlength="30000" placeholder="Escreva a pergunta que o aluno responderá à mão">${esc(saved?.prompt||'')}</textarea></label><div class="cepi-adapt-question-options"><label>Linhas para resposta<input name="response_lines" type="number" min="2" max="20" value="${Number(saved?.response_lines||6)}"></label><label class="cepi-adapt-check"><input name="include_images" type="checkbox" ${saved?.include_images===false?'':'checked'}> Incluir imagens da questão original</label></div></div></article>`;}).join('')}</div><div class="cepi-adapt-actions"><button class="btn primary" type="submit">Salvar versão escrita</button></div></form>`;
    const form=$('.cepi-adapt-form');
    form.querySelectorAll('[data-source-id]').forEach(row=>row.setAttribute('data-adapt-question',''));
    const ownContainer=document.createElement('div');
    ownContainer.className='cepi-adapt-questions';
    ownContainer.dataset.adaptOwnQuestions='';
    ownContainer.innerHTML=own.map((item,index)=>ownQuestionMarkup(item,index)).join('');
    form.querySelector('.cepi-adapt-questions').after(ownContainer);
    const addOwn=document.createElement('button');
    addOwn.type='button';addOwn.className='btn secondary';addOwn.textContent='＋ Adicionar questão adaptada';
    ownContainer.after(addOwn);
    addOwn.onclick=()=>{
      const index=selected.own.length;
      selected.own.push(null);
      ownContainer.insertAdjacentHTML('beforeend',ownQuestionMarkup(null,index));
      installQuestionEditors(form,selected);
      ownContainer.lastElementChild.querySelector('[data-prompt-editor]')?.focus();
    };
    ownContainer.onclick=event=>{
      const button=event.target.closest('[data-adapt-remove-own]');
      if(button)button.closest('[data-adapt-question]').remove();
    };
    installQuestionEditors(form,selected);
    form.querySelector('[data-adapt-back]').onclick=list;
    form.querySelector('[data-adapt-all]').onclick=()=>form.querySelectorAll('[name="include"]').forEach(input=>input.checked=true);
    form.querySelector('[data-adapt-none]').onclick=()=>form.querySelectorAll('[name="include"]').forEach(input=>input.checked=false);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!sameSchool())return status('A escola ativa mudou. Abra Meu CEPI novamente.');
      const fields=new FormData(form);
      const questionRows=[...form.querySelectorAll('[data-adapt-question]')].filter(node=>!node.hasAttribute('data-source-id')||node.querySelector('[name="include"]').checked).map(node=>({
        source_question_id:node.dataset.sourceId||null,
        ...(node.hasAttribute('data-own-index')?{subject:node.querySelector('[name="subject"]').value.trim()}:{}),
        prompt:node.querySelector('[data-prompt-editor]').innerText.trim(),
        prompt_html:cleanPromptHtml(node.querySelector('[data-prompt-editor]').innerHTML),
        response_lines:Number(node.querySelector('[name="response_lines"]').value),
        include_images:node.querySelector('[name="include_images"]')?.checked||false
      }));
      if(!questionRows.length)return status('Selecione pelo menos uma questão.');
      if(questionRows.length>99)return status('A versão escrita pode ter até 99 questões.');
      if(questionRows.some(item=>!item.source_question_id && (item.subject.length<2||item.subject.length>120)))return status('Informe o componente curricular das questões próprias.');
      if(questionRows.some(item=>item.prompt.length<3 || item.prompt.length>30000 || !Number.isInteger(item.response_lines) || item.response_lines<2 || item.response_lines>20))return status('Confira os enunciados e o número de linhas de cada questão selecionada.');
      const submit=form.querySelector('[type="submit"]');submit.disabled=true;status('Salvando versão escrita…');
      const payload={school_id:context.schoolId,test_id:context.test.id,student_id:fields.get('student_id')||null,title:String(fields.get('title')).trim(),instructions:String(fields.get('instructions')||'').trim(),font_size:Number(fields.get('font_size')),questions:questionRows};
      try{
        const result=version
          ? await db.from('cepi_written_adaptations').update(payload).eq('school_id',context.schoolId).eq('id',version.id).select('*').single()
          : await db.from('cepi_written_adaptations').insert({...payload,created_by:context.userId}).select('*').single();
        if(result.error)throw result.error;
        await refresh();list();status('Versão escrita salva. Confira a prévia antes de imprimir.');
      }catch(error){status(error.message||'Não foi possível salvar.');submit.disabled=false;}
    };
  }
  async function printVersion(version) {
    if(!version || !sameSchool())return status('Reabra Meu CEPI para imprimir a versão.');
    const header=context.header||{};
    if(!header.school_name)return status('Configure o cabeçalho da escola em Meu CEPI > Cabeçalho das provas antes de imprimir.');
    const popup=window.open('','_blank');
    if(!popup)return status('Permita a janela de impressão para esta ação.');
    const questionsById=new Map(sourceRows().map(item=>[item.id,item]));
    const missing=version.questions.some(item=>item.source_question_id&&!questionsById.has(item.source_question_id));
    if(missing){popup.close();return status('Uma questão original não está mais disponível. Confira a versão antes de imprimir.');}
    const student=allowedStudents().find(item=>item.id===version.student_id);
    if(version.student_id&&!student){popup.close();return status('O aluno vinculado não está ativo nesta turma. Edite a versão antes de imprimir.');}
    const logo=(value,label)=>value?`<img src="${esc(value)}" alt="${label}">`:'';
    const rows=version.questions.map((item,index)=>{
      const source=questionsById.get(item.source_question_id);
      const holder=document.createElement('div');holder.innerHTML=source?rich().render(source.statement,context.schoolId):'';
      const images=item.include_images?[...holder.querySelectorAll('img')].map(image=>image.outerHTML).join(''):'';
      const ruled=Array.from({length:item.response_lines},()=>'<div class="response-line"></div>').join('');
      return `<section class="question"><h2>Questão ${index+1} · ${esc(source?.subject||item.subject||"Componente curricular")}</h2><div class="prompt">${cleanPromptHtml(item.prompt_html||esc(item.prompt).replace(/\n/g,'<br>'))}</div>${images?`<div class="question-images">${images}</div>`:''}<div class="response-lines">${ruled}</div></section>`;
    }).join('');
    const studentLabel=student?esc(student.full_name):'________________________________________';
    const classLabel=student?esc(className(student.class_id)):'________________';
    const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(version.title)}</title><style>body{font-family:Arial,sans-serif;color:#111;margin:16mm;font-size:${version.font_size}pt;line-height:1.5}.print-actions{display:flex;justify-content:space-between;gap:12px;padding:10px;background:#eef3ff;font:14px Arial}.print-actions button{padding:9px 15px;border:0;border-radius:7px;background:#365ed3;color:#fff;font-weight:700;cursor:pointer}.logos{display:flex;justify-content:space-between;align-items:center;min-height:24mm}.logos img{max-height:23mm;max-width:38mm;object-fit:contain}.school{text-align:center;font-weight:700}.title{text-align:center;margin:7mm 0 5mm;font-size:1.2em}.meta{display:flex;flex-wrap:wrap;gap:10mm;border-bottom:1px solid #888;padding-bottom:5mm}.instructions{margin:7mm 0}.question{break-inside:avoid-page;margin:0 0 10mm}.question h2{font-size:1em;margin:0 0 3mm}.prompt{white-space:normal;margin:0 0 4mm;overflow-wrap:anywhere}.question-images img{display:block;max-width:100%;max-height:105mm;object-fit:contain;margin:4mm auto}.response-line{height:10mm;border-bottom:1px solid #aaa}.response-lines{margin-top:4mm}@page{size:A4;margin:16mm}@media print{body{margin:0}.print-actions{display:none}}</style></head><body><div class="print-actions"><strong>Prévia · versão adaptada escrita · correção manual</strong><button id="cepiAdaptPrint" type="button">Imprimir / salvar PDF</button></div><header class="logos">${logo(header.school_logo_data,'Logo da escola')}${logo(header.state_logo_data,'Logo do estado')}</header><div class="school">${esc(header.state_name||'')}<br>${esc(header.department_name||'')}<br>${esc(header.school_name)}</div><h1 class="title">${esc(window.CepiBlocks.displayTitle(context.test.title))} · ${esc(version.title)}</h1><div class="meta"><span>Aluno: ${studentLabel}</span><span>Turma: ${classLabel}</span><span>Data: ____/____/______</span></div><p class="instructions">${esc(version.instructions).replace(/\n/g,'<br>')}</p><main>${rows}</main></body></html>`;
    popup.document.write(html);popup.document.close();popup.document.getElementById('cepiAdaptPrint').onclick=()=>popup.print();popup.focus();
    try{
      await rich().hydrate(popup.document,db,context.schoolId);
      await Promise.all([...popup.document.images].map(image=>image.decode?.().catch(()=>{})||Promise.resolve()));
      if(!popup.closed)popup.print();
    }catch(error){status(`A prévia abriu, mas alguma imagem pode não ter carregado: ${error.message||error}`);}
  }
  async function open(options) {
    setup();context=options;modal.classList.remove('hidden');
    $('[data-adapt-content]').textContent='Carregando versões escritas…';status('');
    try{await refresh();if(versions.length)list();else form();$('[data-adapt-close]').focus();}
    catch(error){$('[data-adapt-content]').textContent='Não foi possível abrir as provas adaptadas.';status(error.message||'Tente novamente.');}
  }
  window.CepiWrittenAdaptations={open};
})();
