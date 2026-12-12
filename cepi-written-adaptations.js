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
    content.innerHTML=`<div class="cepi-adapt-intro"><p>Versão escrita vinculada a <strong>${esc(window.CepiBlocks.displayTitle(context.test.title))}</strong>. Respostas feitas à mão e corrigidas pelo professor. Não usa gabarito nem cartão-resposta.</p><button class="btn primary" type="button" data-adapt-new>＋ Criar versão adaptada</button></div><div class="cepi-adapt-list">${versions.map(item=>`<article><h3>${esc(item.title)}</h3><p>${item.questions.length} questão(ões) · ${item.student_id?`Aluno: ${esc(studentName(item.student_id))}`:'Sem aluno definido'} · fonte ${item.font_size} pt · <strong>${item.ready_at?'Pronta para impressão':'Em elaboração'}</strong></p><div class="cepi-adapt-actions"><button class="btn secondary" type="button" data-adapt-edit="${esc(item.id)}">${item.ready_at?'Ver / reabrir':'Continuar edição'}</button><button class="btn primary" type="button" data-adapt-print="${esc(item.id)}">Imprimir / salvar PDF</button></div></article>`).join('') || '<p class="cepi-adapt-empty">Nenhuma versão adaptada foi criada para esta prova.</p>'}</div>`;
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
    return `<article data-adapt-question data-own-index="${index}"><div class="cepi-adapt-question-fields"><label>Enunciado para esta versão<textarea name="prompt" rows="5" maxlength="30000" placeholder="Digite o enunciado adaptado aqui">${esc(saved?.prompt||'')}</textarea></label><div class="cepi-adapt-question-options"><label>Linhas para resposta<input name="response_lines" type="number" min="2" max="20" value="${Number(saved?.response_lines||6)}"></label></div></div></article>`;
  }
  function form(initialVersion=null) {
    if(!sameSchool())return status('A escola ativa mudou. Abra Meu CEPI novamente.');
    let version=initialVersion;
    let questions=(version?.questions||[]).map(item=>({...item}));
    let currentIndex=questions.length;
    let saving=false;
    const students=allowedStudents();
    const selectedStudentId=version?(version.student_id||'manual'):(students.length===1?students[0].id:'');
    const subjectChoices=[...new Set([...(context.test.subject_plan||[]).map(item=>item.subject),...(context.test.subjects||[])].map(item=>String(item||'').trim()).filter(Boolean))];
    const sourceById=new Map(sourceRows().map(item=>[item.id,item]));
    const lastQuestion=questions.at(-1);
    const initialSubject=lastQuestion?.subject||sourceById.get(lastQuestion?.source_question_id)?.subject||subjectChoices[0]||'';
    $('[data-adapt-content]').innerHTML=`<form class="cepi-adapt-form"><div class="cepi-adapt-actions"><button class="btn secondary" type="button" data-adapt-back>← Versões da prova</button></div><p class="cepi-adapt-hint">Escreva uma questão de cada vez. Salve para avançar; a quantidade por disciplina é livre. Ao terminar, finalize a prova para avisar que está pronta para impressão.</p><div class="cepi-adapt-fields"><label>Nome da versão<input name="title" maxlength="160" required value="${esc(version?.title||'Prova adaptada escrita')}"></label><label>Aluno desta versão<select name="student_id" required>${students.length>1?`<option value="" ${!selectedStudentId?'selected':''} disabled>Selecione um aluno</option>`:''}${students.map(item=>`<option value="${esc(item.id)}" ${selectedStudentId===item.id?'selected':''}>${esc(item.full_name)} · ${esc(className(item.class_id))}</option>`).join('')}<option value="manual" ${selectedStudentId==='manual'||!students.length?'selected':''}>Preencher nome à mão na impressão</option></select></label><label>Tamanho da fonte<select name="font_size">${[12,14,16,18,20].map(size=>`<option value="${size}" ${Number(version?.font_size||14)===size?'selected':''}>${size} pt</option>`).join('')}</select></label><label class="cepi-adapt-wide">Orientações para o aluno<textarea name="instructions" maxlength="1500" rows="3" placeholder="Leia as questões e responda nos espaços indicados.">${esc(version?.instructions||'Leia as questões e responda nos espaços indicados.')}</textarea></label></div><div class="cepi-adapt-step"><strong data-adapt-progress></strong><span data-adapt-counts></span><label>Disciplina<select name="subject" required>${subjectChoices.map(item=>`<option value="${esc(item)}" ${item===initialSubject?'selected':''}>${esc(item)}</option>`).join('')}</select></label></div><div class="cepi-adapt-questions" data-adapt-current></div><div class="cepi-adapt-actions"><button class="btn secondary" type="button" data-adapt-previous>← Questão anterior</button><button class="btn primary" type="submit" data-adapt-save>Salvar questão e ir para a próxima</button><button class="btn secondary" type="button" data-adapt-next-subject>Finalizar disciplina e ir para a próxima</button><button class="btn secondary" type="button" data-adapt-finish>Finalizar prova adaptada</button><button class="btn secondary" type="button" data-adapt-reopen hidden>Reabrir edição</button></div></form>`;
    const form=$('.cepi-adapt-form');
    const current=form.querySelector('[data-adapt-current]');
    const subject=form.elements.subject;
    const renderCurrent=()=>{
      const saved=questions[currentIndex]||null;
      const source=sourceById.get(saved?.source_question_id);
      if(saved?.subject||source?.subject)subject.value=saved.subject||source.subject;
      current.innerHTML=ownQuestionMarkup(saved,0);
      installQuestionEditors(form,{own:[saved],bySource:new Map()});
      const counts=new Map();
      questions.forEach(item=>{const name=item.subject||sourceById.get(item.source_question_id)?.subject||'Disciplina';counts.set(name,(counts.get(name)||0)+1);});
      form.querySelector('[data-adapt-progress]').textContent=`Questão ${currentIndex+1} · ${questions.length} salva(s)`;
      form.querySelector('[data-adapt-counts]').textContent=[...counts].map(([name,count])=>`${name}: ${count}`).join(' · ');
      form.querySelector('[data-adapt-previous]').disabled=currentIndex===0;
      const ready=!!version?.ready_at;
      const lastSubject=subject.selectedIndex>=subject.options.length-1;
      form.querySelector('[data-adapt-save]').disabled=ready;
      form.querySelector('[data-adapt-next-subject]').hidden=ready||lastSubject;
      form.querySelector('[data-adapt-finish]').hidden=ready||!lastSubject;
      form.querySelector('[data-adapt-reopen]').hidden=!ready;
      current.querySelector('[data-prompt-editor]').contentEditable=String(!ready);
      current.querySelector('[name="response_lines"]').disabled=ready;
      subject.disabled=ready;
    };
    form.querySelector('[data-adapt-back]').onclick=list;
    form.querySelector('[data-adapt-previous]').onclick=()=>{if(currentIndex>0){currentIndex--;renderCurrent();status('');}};
    subject.onchange=()=>{
      form.querySelector('[data-adapt-next-subject]').hidden=!!version?.ready_at||subject.selectedIndex>=subject.options.length-1;
      form.querySelector('[data-adapt-finish]').hidden=!!version?.ready_at||subject.selectedIndex<subject.options.length-1;
    };
    form.querySelector('[data-adapt-next-subject]').onclick=()=>{
      if(saving||subject.selectedIndex>=subject.options.length-1)return;
      if(current.querySelector('[data-prompt-editor]').innerText.trim())return status('Salve a questão atual antes de mudar de disciplina.');
      const next=subject.selectedIndex+1;
      currentIndex=questions.length;
      renderCurrent();subject.selectedIndex=next;subject.onchange();
      status(`Disciplina ${subject.value} selecionada. Continue lançando as questões.`);
      current.querySelector('[data-prompt-editor]').focus();
    };
    form.querySelector('[data-adapt-reopen]').onclick=async()=>{
      if(!version||saving)return;
      saving=true;status('Reabrindo edição…');
      const result=await db.from('cepi_written_adaptations').update({ready_at:null}).eq('school_id',context.schoolId).eq('id',version.id).select('*').single();
      saving=false;
      if(result.error)return status(result.error.message||'Não foi possível reabrir.');
      version=result.data;renderCurrent();status('Edição reaberta.');
    };
    form.querySelector('[data-adapt-finish]').onclick=async()=>{
      if(!version||!questions.length)return status('Salve ao menos uma questão antes de finalizar.');
      if(current.querySelector('[data-prompt-editor]').innerText.trim())return status('Salve a questão atual antes de finalizar.');
      if(subject.selectedIndex<subject.options.length-1)return status('Finalize as disciplinas do bloco antes de concluir a prova.');
      if(!sameSchool()||saving)return;
      if(!form.reportValidity())return;
      saving=true;status('Finalizando e avisando a coordenação…');
      const fields=new FormData(form);
      const result=await db.from('cepi_written_adaptations').update({title:String(fields.get('title')).trim(),student_id:fields.get('student_id')==='manual'?null:(fields.get('student_id')||null),font_size:Number(fields.get('font_size')),instructions:String(fields.get('instructions')||'').trim(),ready_at:new Date().toISOString()}).eq('school_id',context.schoolId).eq('id',version.id).eq('updated_at',version.updated_at).is('ready_at',null).select('*');
      saving=false;
      if(result.error)return status(result.error.message||'Não foi possível finalizar.');
      if(!result.data?.length)return status('Outra pessoa alterou a prova. Volte à lista, abra a versão atualizada e confira antes de finalizar.');
      version=result.data[0];await refresh();list();status('Prova adaptada pronta para impressão. A coordenação foi notificada.');
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!sameSchool()||saving||version?.ready_at)return;
      const editor=current.querySelector('[data-prompt-editor]');
      const prompt=editor.innerText.trim();
      const lines=Number(current.querySelector('[name="response_lines"]').value);
      if(prompt.length<3||prompt.length>30000||!Number.isInteger(lines)||lines<2||lines>20)return status('Confira o enunciado e as linhas para resposta.');
      if(!subject.value)return status('Selecione uma disciplina do bloco.');
      if(currentIndex>=300)return status('A versão escrita chegou ao limite técnico de 300 questões.');
      const fields=new FormData(form);
      const prior=questions[currentIndex];
      const item={source_question_id:prior?.source_question_id||null,subject:subject.value,prompt,prompt_html:cleanPromptHtml(editor.innerHTML),response_lines:lines,include_images:prior?.include_images||false};
      const metadata={student_id:fields.get('student_id')==='manual'?null:(fields.get('student_id')||null),title:String(fields.get('title')).trim(),instructions:String(fields.get('instructions')||'').trim(),font_size:Number(fields.get('font_size'))};
      saving=true;form.querySelector('[data-adapt-save]').disabled=true;status('Salvando questão…');
      try{
        let savedVersion,saveIndex=currentIndex;
        if(!version){
          const result=await db.from('cepi_written_adaptations').insert({school_id:context.schoolId,test_id:context.test.id,...metadata,questions:[item],created_by:context.userId}).select('*').single();
          if(result.error)throw result.error;
          savedVersion=result.data;saveIndex=0;
        }else{
          const original=version;
          const changedMetadata=Object.fromEntries(Object.entries(metadata).filter(([key,value])=>value!==original[key]));
          let base=version;
          for(let attempt=0;attempt<3;attempt++){
            if(base.ready_at)throw new Error('A prova foi finalizada por outra pessoa. Reabra a lista antes de editar.');
            if(Object.keys(changedMetadata).some(key=>base[key]!==original[key]))throw new Error('Os dados da prova mudaram em outra sessão. Reabra a versão antes de salvar.');
            const currentQuestions=[...(base.questions||[])];
            if(prior && JSON.stringify(currentQuestions[currentIndex])!==JSON.stringify(prior))throw new Error('Esta questão foi editada por outra pessoa. Reabra a versão antes de alterar.');
            saveIndex=prior?currentIndex:currentQuestions.length;
            currentQuestions[saveIndex]=item;
            if(currentQuestions.length>300)throw new Error('A versão escrita chegou ao limite técnico de 300 questões.');
            const result=await db.from('cepi_written_adaptations').update({questions:currentQuestions,...changedMetadata}).eq('school_id',context.schoolId).eq('id',base.id).eq('updated_at',base.updated_at).is('ready_at',null).select('*');
            if(result.error)throw result.error;
            if(result.data?.length){savedVersion=result.data[0];break;}
            const latest=await db.from('cepi_written_adaptations').select('*').eq('school_id',context.schoolId).eq('id',base.id).single();
            if(latest.error)throw latest.error;
            base=latest.data;
          }
          if(!savedVersion)throw new Error('A prova recebeu outras alterações. Tente salvar novamente.');
        }
        version=savedVersion;questions=savedVersion.questions.map(entry=>({...entry}));currentIndex=Math.min(saveIndex+1,questions.length);renderCurrent();status('Questão salva. Continue na próxima ou finalize a prova.');
      }catch(error){status(error.message||'Não foi possível salvar.');form.querySelector('[data-adapt-save]').disabled=false;}
      finally{saving=false;}
    };
    renderCurrent();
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
      return `<section class="question"><h2>Questão ${index+1}${source?.subject||item.subject?` · ${esc(item.subject||source?.subject)}`:''}</h2><div class="prompt">${cleanPromptHtml(item.prompt_html||esc(item.prompt).replace(/\n/g,'<br>'))}</div>${images?`<div class="question-images">${images}</div>`:''}<div class="response-lines">${ruled}</div></section>`;
    }).join('');
    const studentLabel=student?esc(student.full_name):'________________________________________';
    const classLabel=student?esc(className(student.class_id)):'________________';
    const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(version.title)}</title><style>body{font-family:Arial,sans-serif;color:#111;margin:16mm;font-size:${version.font_size}pt;line-height:1.5}.print-actions{display:flex;justify-content:space-between;gap:12px;padding:10px;background:#eef3ff;font:14px Arial}.print-actions button{padding:9px 15px;border:0;border-radius:7px;background:#365ed3;color:#fff;font-weight:700;cursor:pointer}.logos{display:flex;justify-content:space-between;align-items:center;min-height:24mm}.logos img{max-height:23mm;max-width:38mm;object-fit:contain}.school{text-align:center;font-weight:700}.adapted-stamp{text-align:center;margin:6mm 0 2mm;font-weight:900;letter-spacing:.1em;font-size:1.15em}.title{text-align:center;margin:7mm 0 5mm;font-size:1.2em}.meta{display:flex;flex-wrap:wrap;gap:10mm;border-bottom:1px solid #888;padding-bottom:5mm}.instructions{margin:7mm 0}.question{margin:0 0 10mm}.question h2{font-size:1em;margin:0 0 3mm;break-after:avoid-page}.prompt{white-space:normal;margin:0 0 4mm;overflow-wrap:anywhere}.question-images img{display:block;max-width:100%;max-height:220mm;object-fit:contain;margin:4mm auto}.response-line{height:10mm;border-bottom:1px solid #aaa}.response-lines{margin-top:4mm}@page{size:A4;margin:16mm}@media print{body{margin:0}.print-actions{display:none}}</style></head><body><div class="print-actions"><strong>Prévia · versão adaptada escrita · correção manual</strong><button id="cepiAdaptPrint" type="button">Imprimir / salvar PDF</button></div><header class="logos">${logo(header.school_logo_data,'Logo da escola')}${logo(header.state_logo_data,'Logo do estado')}</header><div class="school">${esc(header.state_name||'')}<br>${esc(header.department_name||'')}<br>${esc(header.school_name)}</div><p class="adapted-stamp">PROVA ADAPTADA</p><h1 class="title">${esc(window.CepiBlocks.displayTitle(context.test.title))} · ${esc(version.title)}</h1><div class="meta"><span>Aluno: ${studentLabel}</span><span>Turma: ${classLabel}</span><span>Data: ____/____/______</span></div><p class="instructions">${esc(version.instructions).replace(/\n/g,'<br>')}</p><main>${rows}</main></body></html>`;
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
