const {test} = require('node:test');
const assert = require('node:assert/strict');
const sheets = require('../cepi-answer-sheets.js');
const correction=require('../cepi-correction.js');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');

function fixture(count=15, alphabet='ABCDE') {
  const exam={id:'exam-1',title:'BLOCO 1 - PORTUGUÊS',question_count:count,answer_format:alphabet};
  const questions=Array.from({length:count},(_,i)=>({test_id:exam.id,number:i+1,correct_answer:alphabet[i%alphabet.length]}));
  return {exam,questions};
}

for (const count of [15,20,30]) test(`cartão do aluno imprime exatamente ${count} questões sem revelar o gabarito`,()=>{
  const {exam,questions}=fixture(count);
  const html=sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',4);
  assert.equal((html.match(/class="student-card format-/g)||[]).length,4);
  assert.equal((html.match(/class="answer-row"/g)||[]).length,count*4);
  assert.equal((html.match(/class="bubble"/g)||[]).length,count*5*4);
  assert.doesNotMatch(html,/bubble filled|GABARITO OFICIAL/);
  assert.equal((html.match(/Nome do aluno:/g)||[]).length,4);
  assert.doesNotMatch(html,/Turma:|Nº:|Data:|Assinatura:/);
  assert.match(html,/Escola Exemplo/);
  assert.match(html,/BLOCO 1 - PORTUGUÊS/);
  assert.match(html,/@page\{size:A4;margin:0/);
});

test('quantidade solicitada é exata e imprime até quatro cartões por folha',()=>{
  const {exam,questions}=fixture(20);
  const html=sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',7);
  assert.equal((html.match(/class="card-page"/g)||[]).length,2);
  assert.equal((html.match(/class="student-card format-/g)||[]).length,7);
});

test('cartões nominais mantêm quatro por folha e só avulsos têm assinatura',()=>{
  const {exam,questions}=fixture(30);
  const cards=[{name:'Ana Maria'},{name:'Bruno & Caio'},{name:'Dora'},{unnamed:true},{unnamed:true}];
  const html=sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',cards);
  assert.equal((html.match(/class="card-page"/g)||[]).length,2);
  assert.equal((html.match(/class="student-card format-/g)||[]).length,5);
  assert.equal((html.match(/class="signature-line"/g)||[]).length,2);
  assert.equal((html.match(/Nome do aluno: <span class="line"/g)||[]).length,2);
  assert.match(html,/Nome do aluno: <strong>Ana Maria<\/strong>/);
  assert.match(html,/Bruno &amp; Caio/);
  assert.doesNotMatch(html,/Bruno & Caio/);
  assert.equal((html.match(/class="answer-row"/g)||[]).length,150);
});

test('nomes vêm apenas dos alunos ativos da escola e turma selecionadas',()=>{
  const students=[
    {id:'2',school_id:'escola-1',class_id:'turma-1',full_name:'Bruno',enrollment_status:'active'},
    {id:'1',school_id:'escola-1',class_id:'turma-1',full_name:'Ana',enrollment_status:'active'},
    {id:'3',school_id:'escola-1',class_id:'turma-1',full_name:'Caio',enrollment_status:'transferred'},
    {id:'4',school_id:'escola-1',class_id:'turma-2',full_name:'Dora',enrollment_status:'active'},
    {id:'5',school_id:'escola-2',class_id:'turma-1',full_name:'Eva',enrollment_status:'active'}
  ];
  assert.deepEqual(sheets.nominalCards(students,{schoolId:'escola-1',classId:'turma-1',unnamedCount:1}),[
    {name:'Ana'},{name:'Bruno'},{unnamed:true}
  ]);
  assert.deepEqual(sheets.nominalCards([], {schoolId:'escola-1',classId:'turma-1',unnamedCount:1}),[{unnamed:true}]);
  assert.throws(()=>sheets.nominalCards([], {schoolId:'escola-1',classId:'turma-1',unnamedCount:0}),/1 a 600/);
});
test('cartões nominais têm QR individual da prova, turma e chamada; avulsos ficam sem QR',()=>{
  const schoolId='11111111-1111-4111-8111-111111111111';
  const classId='22222222-2222-4222-8222-222222222222';
  const testId='33333333-3333-4333-8333-333333333333';
  const versionId='44444444-4444-4444-8444-444444444444';
  const student={id:'55555555-5555-4555-8555-555555555555',school_id:schoolId,class_id:classId,full_name:'ANA TESTE',enrollment_status:'active'};
  const first=sheets.nominalCards([student],{schoolId,classId,testId,unnamedCount:1});
  const second=sheets.nominalCards([student],{schoolId,classId,testId,callNumber:2,versionId,unnamedCount:1});
  assert.match(first[0].cardCode,/^CM1\./);
  assert.notEqual(first[0].cardCode,second[0].cardCode);
  assert.equal(first[1].cardCode,undefined);
  const {exam,questions}=fixture();
  const html=sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',[{...first[0],qrSvg:'<svg aria-label="QR de teste"></svg>'},first[1]],'6A');
  assert.equal((html.match(/class="student-qr"/g)||[]).length,1);
  assert.equal((html.match(/class="answer-row"/g)||[]).length,30);
  assert.match(html,/Preencha uma bolinha em cada questão/);
});

test('gabarito oficial usa as respostas salvas, na ordem, com acesso separado',()=>{
  const {exam,questions}=fixture(15);
  const html=sheets.officialHtml(sheets.prepare(exam,questions),'Escola Exemplo');
  assert.equal((html.match(/bubble filled/g)||[]).length,15);
  assert.match(html,/GABARITO OFICIAL/);
});

test('cartão, gabarito oficial e QR da segunda chamada usam a mesma ordem',()=>{
  const exam={id:'exam-2',title:'BLOCO 5 · 2ª CHAMADA · VERSÃO 1',question_count:2,answer_format:'ABCD'};
  const rows=[
    {test_id:'exam-2',number:1,subject:'História',correct_answer:'B'},
    {test_id:'exam-2',number:2,subject:'História',correct_answer:'A'}
  ];
  const prepared=sheets.prepare(exam,rows);
  const cards=sheets.studentHtml(prepared,'Escola Exemplo',1);
  const official=sheets.officialHtml(prepared,'Escola Exemplo');
  const key=correction.key(prepared);
  assert.match(cards,/2ª CHAMADA · VERSÃO 1/);
  assert.match(official,/2ª CHAMADA · VERSÃO 1/);
  assert.deepEqual(key.answers,['B','A']);
  assert.equal((official.match(/bubble filled/g)||[]).length,2);
});

test('data opcional aparece no alto dos cartões e do gabarito oficial',()=>{
  const {exam,questions}=fixture(15);
  exam.scheduled_on='2026-10-26';
  const prepared=sheets.prepare(exam,questions);
  const cards=sheets.studentHtml(prepared,'Escola Exemplo',4);
  const key=sheets.officialHtml(prepared,'Escola Exemplo');
  assert.equal((cards.match(/Data de aplicação: 26\/10\/2026/g)||[]).length,4);
  assert.match(key,/Data de aplicação: 26\/10\/2026/);
  exam.scheduled_on=null;
  assert.doesNotMatch(sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',1),/Data de aplicação:/);
});

test('cartão não é impresso com questão ausente, repetida ou gabarito inválido',()=>{
  const {exam,questions}=fixture();
  assert.throws(()=>sheets.prepare(exam,questions.slice(1)),/Complete/);
  assert.throws(()=>sheets.prepare(exam,questions.map((q,i)=>({...q,number:i===1?1:q.number}))),/Complete/);
  assert.throws(()=>sheets.prepare(exam,questions.map((q,i)=>({...q,correct_answer:i===0?'Z':q.correct_answer}))),/Complete/);
});
test('todos os doze blocos usam as matérias e quantidades já configuradas no Carômetro',()=>{
  const context=vm.createContext({window:{}});
  vm.runInContext(readFileSync(require('node:path').join(__dirname,'..','cepi-blocks.js'),'utf8'),context);
  for(const stage of ['fundamental_ii','medio'])for(let block=1;block<=6;block++){
    const plan=context.window.CepiBlocks.plan(stage,block);
    const count=plan.reduce((sum,item)=>sum+item.count,0);
    const exam={id:`${stage}-${block}`,title:`BLOCO ${block}`,kind:'bloco',stage,block_number:block,question_count:count,subject_plan:plan,answer_format:'ABCDE'};
    const questions=plan.flatMap(item=>Array.from({length:item.count},()=>({test_id:exam.id,subject:item.subject,correct_answer:'A'}))).map((item,index)=>({...item,number:index+1}));
    const prepared=sheets.prepare(exam,questions),card=sheets.studentHtml(prepared,'Escola Exemplo',4);
    assert.equal(prepared.answers.length,count);
    assert.equal((card.match(/class="answer-row"/g)||[]).length,count*4);
    for(const item of plan)assert.match(card,new RegExp(`${item.subject}: ${item.count}`));
  }
});

test('bloco 5 do Ensino Médio usa as 15 questões de Física e 15 de Química configuradas',()=>{
  const context=vm.createContext({window:{}});
  vm.runInContext(readFileSync(require('node:path').join(__dirname,'..','cepi-blocks.js'),'utf8'),context);
  const plan=context.window.CepiBlocks.plan('medio',5);
  assert.deepEqual(Array.from(plan, item=>[item.subject,item.count]),[['Física',15],['Química',15]]);
  const exam={id:'medio-5',title:'BLOCO 5',kind:'bloco',question_count:30,subject_plan:plan,answer_format:'ABCDE'};
  const questions=plan.flatMap(item=>Array.from({length:item.count},()=>({test_id:exam.id,subject:item.subject,correct_answer:'A'}))).map((item,index)=>({...item,number:index+1}));
  const card=sheets.studentHtml(sheets.prepare(exam,questions),'Escola Exemplo',4);
  assert.match(card,/Física: 15 · Química: 15/);
  assert.throws(()=>sheets.prepare(exam,questions.map((item,index)=>index===29?{...item,subject:'Física'}:item)),/divisão/);
  assert.throws(()=>sheets.prepare({...exam,subject_plan:[]},questions),/divisão/);
});
