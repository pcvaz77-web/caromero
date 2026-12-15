(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SiapEssayDom=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const prefix='cphFuncionalidade_cphCampos_';
  const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toUpperCase();
  const isProductionTitle=value=>/\bPROD(?:UCAO)?\.?\s*(?:DE\s+)?TEXT(?:O|UAL)\b/.test(norm(value));
  function supports(doc,pathname){return pathname==='/NotasModeloEdicao.aspx'&&!!doc.querySelector('.listaDeProducaoTexto .itens > .item[data-matricula]');}
  function snapshot(doc,pathname){
    if(!supports(doc,pathname))throw new Error('Abra Notas, com a coluna Produção Textual, no SIAP.');
    const read=key=>String(doc.getElementById(prefix+key)?.value||'').trim();
    const context={year:read('txtAnoLetivo'),composition:read('txtComposicao'),grade:read('txtSerie'),shift:read('txtTurno'),subject:read('txtDisciplina'),classroom:read('txtTurma'),term:read('txtBimestre')};
    if(Object.values(context).some(value=>!value))throw new Error('Confira a turma, disciplina e bimestre no SIAP.');
    const allLists=[...doc.querySelectorAll('.listaDeProducaoTexto')];
    const namedLists=allLists.filter(list=>isProductionTitle(list.querySelector('.titulo')?.textContent));
    const list=namedLists.length===1?namedLists[0]:!namedLists.length&&allLists.length===1?allLists[0]:null;
    if(!list)throw new Error('Não foi possível escolher uma única coluna Produção Textual. Confira o ciclo.');
    const cells=[...list.querySelectorAll('.itens > .item[data-matricula]')];
    const titleId=String(list.querySelector('.titulo')?.dataset.prodtexto||list.dataset.prodtexto||'').trim();
    const editableIds=[...new Set(cells.filter(cell=>[...cell.querySelectorAll('input:not([type=hidden])')].some(input=>['text','number','tel'].includes(input.type)&&!input.disabled)).map(cell=>String(cell.dataset.prodtexto||'').trim()).filter(Boolean))];
    if(!titleId&&editableIds.length>1)throw new Error('Não foi possível identificar um único ciclo de Produção Textual.');
    const productionId=titleId||editableIds[0]||'';
    const students=[...doc.querySelectorAll('.listaDeAlunos .itens > .item[data-matricula]')];
    if(!students.length||!cells.length)throw new Error('A lista de alunos ou a coluna Produção Textual está vazia.');
    const byId=new Map();
    for(const cell of cells){const id=String(cell.dataset.matricula||'').trim();if(!id)continue;const matches=byId.get(id)||[];matches.push(cell);byId.set(id,matches);}
    const roster=students.map(student=>{
      const id=String(student.dataset.matricula||'').trim(),matches=byId.get(id)||[],cell=matches.length===1?matches[0]:null,fields=[...(cell?.querySelectorAll('input:not([type=hidden])')||[])].filter(field=>['text','number','tel'].includes(field.type)),input=fields.length===1?fields[0]:null;
      const name=String(student.querySelector('.aluno')?.textContent||student.dataset.nome||student.textContent||'').replace(/^\s*\d+\s*[.:-]\s*/,'').replace(/\s+/g,' ').trim();
      const wrongColumn=!!(productionId&&cell?.dataset.prodtexto&&String(cell.dataset.prodtexto).trim()!==productionId);
      const unavailable=!id||!name;
      const canFill=!!cell&&!!input&&!input.disabled&&!wrongColumn;
      return {id,name,unavailable,canFill,cell,input,existing:String(input?.value||cell?.dataset.nota||'').trim()};
    });
    if(new Set(roster.map(r=>r.id)).size!==roster.length)throw new Error('Matrículas repetidas na lista da turma.');
    if(!roster.some(row=>!row.unavailable))throw new Error('Nenhum aluno identificado na lista da turma.');
    const cycle=list.querySelector('.titulo')?.textContent?.match(/Ciclo\s*\d+/i)?.[0]||'Ciclo 1';
    const signature=JSON.stringify({context,productionId,cycle,students:roster.map(r=>[r.id,r.unavailable,r.canFill])});
    return {context,productionId,cycle,signature,roster};
  }
  function preflight(snapshot,entries,overwrite=false){
    if(!entries.length)throw new Error('Nenhuma nota conferida para enviar.');
    const seen=new Set();
    for(const entry of entries){
      if(seen.has(entry.studentId))throw new Error('Aluno repetido no lote.');seen.add(entry.studentId);
      const row=snapshot.roster.find(r=>r.id===entry.studentId);
      if(!row||row.unavailable)throw new Error('Aluno indisponível na turma atual.');
      if(!row.canFill)throw new Error('O SIAP não oferece campo de nota utilizável para este aluno. As demais notas podem ser enviadas.');
      const max=Number(row.input.max||10);
      if(!Number.isFinite(entry.score)||entry.score<0||entry.score>Math.min(10,max)||Math.round(entry.score*10)!==entry.score*10)throw new Error('Nota fora do limite de 0 a 10.');
      if(row.existing && !overwrite && Number(row.existing.replace(',','.'))!==entry.score)throw new Error('Há notas já preenchidas. Marque a opção de substituir após conferir.');
    }
  }
  async function fill(snapshot,entries){
    const doc=snapshot.roster[0]?.input?.ownerDocument;
    if(!doc?.documentElement?.hasAttribute('data-assistente-siap-bridge'))throw new Error('A conexão com a página do SIAP não está pronta. Atualize a página e tente novamente.');
    for(const entry of entries){
      const row=snapshot.roster.find(r=>r.id===entry.studentId);
      const requestId=crypto.randomUUID();
      const value=entry.score.toFixed(1).replace('.',',');
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{cleanup();reject(new Error('O SIAP não confirmou a gravação da nota. Confira a grade antes de sair.'));},23000);
        const cleanup=()=>{clearTimeout(timeout);doc.removeEventListener('assistente-siap:essay-grade-result',onResult);};
        const onResult=event=>{
          let result;try{result=JSON.parse(String(event.detail||''));}catch{return;}
          if(result.requestId!==requestId)return;
          cleanup();
          if(result.ok)resolve();else reject(new Error(result.error||'O SIAP não confirmou a gravação da nota.'));
        };
        doc.addEventListener('assistente-siap:essay-grade-result',onResult);
        doc.dispatchEvent(new CustomEvent('assistente-siap:essay-grade',{
          detail:JSON.stringify({requestId,studentId:entry.studentId,productionId:snapshot.productionId,value})
        }));
      });
      if(Number(row.input.value.replace(',','.'))!==entry.score)throw new Error('O SIAP alterou uma nota durante a gravação. Confira a grade.');
    }
  }
  return Object.freeze({supports,snapshot,preflight,fill});
});
