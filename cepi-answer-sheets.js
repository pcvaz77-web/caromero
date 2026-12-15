(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CepiAnswerSheets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const formatApplicationDate = value => {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  };
  const compactUuid = value => {
    const uuid=String(value||'').toLowerCase();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid))throw new Error('Identificador do cartão inválido.');
    const hex=uuid.replace(/-/g,'');
    return btoa(String.fromCharCode(...hex.match(/../g).map(byte=>parseInt(byte,16)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  };
  // O QR identifica o cartão dentro da sessão; não contém nome nem concede acesso.
  const cardCode = ({studentId,testId,classId,callNumber=1,versionId=null}) => {
    if(![1,2].includes(Number(callNumber)) || (Number(callNumber)===2)!==!!versionId)throw new Error('Chamada do cartão inválida.');
    return ['CM1',compactUuid(studentId),compactUuid(testId),compactUuid(classId),String(callNumber),versionId?compactUuid(versionId):'0'].join('.');
  };
  function prepare(test, allQuestions) {
    if (!test || !Number.isInteger(test.question_count) || test.question_count < 1 || test.question_count > 100) throw new Error('Total de questões inválido.');
    const rows = allQuestions.filter(q => q.test_id === test.id).sort((a,b) => a.number - b.number);
    const alphabet = test.answer_format === 'VF' ? ['V','F'] : [...String(test.answer_format || '')];
    if (!['ABCD','ABCDE','VF'].includes(test.answer_format) || rows.length !== test.question_count || rows.some((q,i) => q.number !== i + 1 || !alphabet.includes(q.correct_answer))) throw new Error('Complete e confira todas as questões e respostas antes de imprimir o cartão.');
    if (test.kind === 'bloco' && (!Array.isArray(test.subject_plan) || !test.subject_plan.length)) throw new Error('A divisão de matérias deste bloco não está configurada.');
    if (Array.isArray(test.subject_plan) && test.subject_plan.length && (test.subject_plan.reduce((total,item)=>total+Number(item.count||0),0)!==rows.length || test.subject_plan.some(item=>rows.filter(row=>row.subject===item.subject).length!==Number(item.count)))) throw new Error('A divisão das questões não corresponde aos componentes configurados para este bloco.');
    return { test, rows, alphabet, answers:rows.map(q => q.correct_answer) };
  }
  function base(title, body) {
    return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>
      @page{size:A5 portrait;margin:9mm}*{box-sizing:border-box}body{font:10pt Arial,sans-serif;color:#111;margin:0;background:#eef1f7}.toolbar{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px;background:#fff}.toolbar button{border:0;border-radius:8px;background:#5149dc;color:#fff;padding:10px 16px;font-weight:bold;cursor:pointer}.sheet{position:relative;width:148mm;min-height:210mm;margin:12px auto;padding:13mm 12mm 11mm;background:white;box-shadow:0 6px 24px #0002}.marker{position:absolute;width:4mm;height:4mm;background:#111}.tl{top:5mm;left:5mm}.tr{top:5mm;right:5mm}.bl{bottom:5mm;left:5mm}.br{bottom:5mm;right:5mm}header{text-align:center;border-bottom:1px solid #333;padding-bottom:4mm;margin-bottom:5mm}header b{display:block;font-size:12pt}header small{display:block;margin-top:2mm}.fields{display:grid;gap:4mm;margin-bottom:5mm}.line{border-bottom:1px solid #555;min-height:6mm}.signature{border:1px solid #333;height:18mm;padding:2mm;margin-top:3mm}.signature span{font-size:8pt}.columns{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}.column{display:grid;align-content:start;gap:2mm}.answer-row{display:flex;align-items:center;gap:1.4mm;white-space:nowrap;break-inside:avoid}.number{width:7mm;text-align:right;font-weight:900;-webkit-text-stroke:.15px #000}.bubble{display:inline-flex;align-items:center;justify-content:center;border:.45mm solid #000;border-radius:50%;width:5mm;height:5mm;font-size:7pt}.bubble.filled{background:#000!important;color:transparent!important;-webkit-text-fill-color:transparent;border-color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}footer{font-size:8pt;text-align:center;margin-top:5mm}.notice{font-size:8pt;margin:4mm 0}.key-label{font-weight:bold;text-align:center;margin-bottom:4mm;color:#7f1730}@media print{body{background:white}.toolbar{display:none}.sheet{margin:0;box-shadow:none;width:auto;min-height:0;page-break-after:always}}
    </style><div class="toolbar"><strong>${escape(title)}</strong><button type="button" id="printNow">Imprimir / salvar PDF</button></div>${body}<script>document.getElementById('printNow').onclick=()=>window.print()<\/script></html>`;
  }
  function identity(prepared, schoolName) {
    const {test} = prepared;
    const date=formatApplicationDate(test.scheduled_on);
    return `<header><b>${escape(schoolName || 'Escola')}</b><small>${escape(test.title)} · ${test.question_count} questões</small>${date?`<small>Data de aplicação: ${date}</small>`:''}</header>`;
  }
  function grid(prepared, official = false) {
    const {rows,alphabet} = prepared;
    const perColumn = Math.ceil(rows.length / 3);
    return `<div class="columns${rows.length > 15 ? ' columns-long' : ''}">${[0,1,2].map(column => `<div class="column">${rows.slice(column*perColumn,(column+1)*perColumn).map(q => `<div class="answer-row"><span class="number">${q.number}</span>${alphabet.map(letter => `<span class="bubble${official && q.correct_answer === letter ? ' filled' : ''}">${letter}</span>`).join('')}</div>`).join('')}</div>`).join('')}</div>`;
  }
  function nominalCards(students,{schoolId,classId,unnamedCount=0,testId=null,callNumber=1,versionId=null}) {
    if (!schoolId || !classId || !Number.isInteger(unnamedCount) || unnamedCount<0 || unnamedCount>600) throw new Error('Selecione a turma e confira a quantidade de cartões não nominais.');
    const cards=students.filter(student=>student.school_id===schoolId&&student.class_id===classId&&student.enrollment_status==='active'&&student.full_name?.trim())
      .sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR')||String(a.id).localeCompare(String(b.id)))
      .map(student=>({name:student.full_name.trim(),...(testId?{cardCode:cardCode({studentId:student.id,testId,classId,callNumber,versionId})}:{})}));
    cards.push(...Array.from({length:unnamedCount},()=>({unnamed:true})));
    if(!cards.length||cards.length>600)throw new Error('A quantidade total deve ser de 1 a 600 cartões.');
    return cards;
  }
  function studentHtml(prepared, schoolName, quantity = 4, className = '') {
    const studentCards = Array.isArray(quantity) ? quantity : null;
    quantity = studentCards ? studentCards.length : quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 600) throw new Error('Informe entre 1 e 600 cartões.');
    const subjects = (prepared.test.subject_plan?.length
      ? prepared.test.subject_plan.map(item=>`${item.subject}: ${item.count}`)
      : [...new Set(prepared.rows.map(q=>q.subject))].map(subject=>`${subject}: ${prepared.rows.filter(q=>q.subject===subject).length}`)).join(' · ');
    const date=formatApplicationDate(prepared.test.scheduled_on);
    const card = student => {
      const qr=student?.qrSvg?`<div class="student-qr">${student.qrSvg}<small>QR DO ALUNO</small></div>`:'';
      const heading=`<div class="student-heading"><b>${escape(schoolName || 'Escola')}</b><small>${escape(prepared.test.title)} · ${prepared.test.question_count} questões</small>${date||className?`<div class="date-class">${date?`<span>Data de aplicação: ${date}</span>`:''}${className?`<span>Turma: ${escape(className)}</span>`:''}</div>`:''}<small>${escape(subjects)}</small></div>`;
      return `<section class="student-card format-${escape(prepared.test.answer_format)}${qr?' has-student-qr':''}"><i class="marker tl"></i><i class="marker tr"></i><i class="marker bl"></i><i class="marker br"></i><header>${qr}${heading}</header><div class="student-fields"><div class="student-name">Nome do aluno: ${student?.name ? `<strong>${escape(student.name)}</strong>` : '<span class="line"></span>'}</div></div>${grid(prepared)}${student?.unnamed ? '<div class="signature-line">Assinatura: <span class="line"></span></div>' : ''}<footer>Preencha uma bolinha em cada questão.</footer></section>`;
    };
    const pages = Array.from({length:Math.ceil(quantity/4)},(_,page) => `<div class="card-page">${Array.from({length:Math.min(4,quantity-page*4)},(_,index)=>card(studentCards?.[page*4+index])).join('')}</div>`).join('');
    return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cartões-resposta · ${escape(prepared.test.title)}</title><style>
      @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#eef1f7;color:#111;font:8pt Arial,sans-serif}.toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px;background:#fff}.toolbar button{border:0;border-radius:8px;background:#5149dc;color:#fff;padding:10px 16px;font-weight:bold;cursor:pointer}.card-page{width:210mm;height:297mm;margin:10px auto;padding:6mm;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:2mm;background:#fff;box-shadow:0 6px 24px #0002;break-after:page}.student-card{position:relative;min-width:0;min-height:0;overflow:hidden;padding:5mm 4mm 3mm;border:1px dashed #333;display:flex;flex-direction:column}.marker{position:absolute;width:2.5mm;height:2.5mm;background:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}.tl{top:1mm;left:1mm}.tr{top:1mm;right:1mm}.bl{bottom:1mm;left:1mm}.br{bottom:1mm;right:1mm}header{text-align:center;border-bottom:1px solid #111;margin-bottom:3mm;padding-bottom:2mm}header b{display:block;font-size:9pt}header small{display:block;font-size:6.5pt;margin-top:.5mm}.date-class{display:flex;justify-content:center;gap:8mm;font-size:6.5pt;margin-top:.5mm}.student-fields{margin-bottom:3mm;font-size:7pt}.student-name{display:flex;align-items:flex-end;gap:1mm;min-height:5mm}.student-name strong{min-width:0;overflow-wrap:anywhere;font-size:7pt}.student-fields .line,.signature-line .line{flex:1;min-width:0;border-bottom:1px solid #111;height:4mm}.signature-line{display:flex;align-items:flex-end;gap:1mm;min-height:5mm;font-size:7pt;margin-top:auto}.columns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1mm;align-items:start}.column{display:grid;align-content:start;row-gap:6mm}.columns-long .column{row-gap:4mm}.answer-row{display:flex;align-items:center;gap:.3mm;white-space:nowrap;break-inside:avoid}.number{width:4.2mm;text-align:right;font-size:7.5pt;font-weight:900;-webkit-text-stroke:.15px #000}.bubble{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;width:4.3mm;height:4.3mm;border:.35mm solid #000;border-radius:50%;font-size:5.5pt}.student-card.format-ABCD .bubble{width:5mm;height:5mm;font-size:6pt}.student-card.format-VF .bubble{width:6.5mm;height:6.5mm;font-size:7pt}.bubble.filled{background:#000!important;color:transparent!important;-webkit-text-fill-color:transparent;border-color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}footer{text-align:center;font-size:6pt;margin-top:2mm}.has-student-qr header{min-height:24mm;display:grid;grid-template-columns:21mm minmax(0,1fr);gap:2mm;align-items:center}.student-qr{width:21mm;align-self:start;text-align:center}.student-qr svg{display:block;width:21mm;height:21mm;background:#fff}.student-qr small{display:block;font-size:4.4pt;line-height:1.1;margin:0}.has-student-qr .student-heading{min-width:0}.has-student-qr .student-heading b{font-size:11pt;line-height:1.15;overflow-wrap:anywhere}.has-student-qr .student-heading>small{font-size:8pt;line-height:1.2;font-weight:700;overflow-wrap:anywhere}.has-student-qr .date-class{font-size:7.5pt;gap:2mm;flex-wrap:wrap}.has-student-qr footer{font-size:7pt}@media print{body{background:white}.toolbar{display:none}.card-page{margin:0;box-shadow:none;page-break-after:always}.card-page:last-of-type{page-break-after:auto}.marker,.bubble.filled{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style><div class="toolbar"><strong>${quantity} cartão(ões) · 4 por folha A4</strong><button id="printNow" type="button">Imprimir / salvar PDF</button></div>${pages}<script>document.getElementById('printNow').onclick=()=>window.print()<\/script></html>`;
  }
  function officialHtml(prepared, schoolName) {
    return base('Gabarito oficial · uso interno', `<section class="sheet"><i class="marker tl"></i><i class="marker tr"></i><i class="marker bl"></i><i class="marker br"></i>${identity(prepared,schoolName)}<div class="key-label">GABARITO OFICIAL · USO DA COORDENAÇÃO</div>${grid(prepared,true)}<footer>As bolhas preenchidas são as respostas salvas nas questões.</footer></section>`);
  }
  return Object.freeze({prepare,nominalCards,studentHtml,officialHtml,formatApplicationDate,cardCode});
});
