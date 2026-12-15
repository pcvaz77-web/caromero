import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { ExamSession, limitedJson, recognize, cepiCardCode } from '../worker.mjs';
import sheets from '../../../cepi-answer-sheets.js';
class Storage {
  map=new Map(); alarmTime=null;
  async get(k){return structuredClone(this.map.get(k));} async put(k,v){this.map.set(k,structuredClone(v));}
  async deleteAll(){this.map.clear();} async setAlarm(t){this.alarmTime=t;} async deleteAlarm(){this.alarmTime=null;}
}
function room() {
  const storage=new Storage(); const ctx={storage,blockConcurrencyWhile:fn=>fn()};
  const object=new ExamSession(ctx,{});
  const call=async(action,body={},token='')=>{const r=await object.fetch(new Request('https://internal/'+action,{method:'POST',headers:{'X-Exam-Token':token},body:JSON.stringify(body)}));return {status:r.status,...await r.json()};};
  return {storage,object,call};
}
const image='data:image/jpeg;base64,/9j/AAAA';
test('QR do cartão identifica somente aluno da prova, turma e chamada abertas',async()=>{
  const scope={schoolId:crypto.randomUUID(),testId:crypto.randomUUID(),classId:crypto.randomUUID(),callNumber:2,versionId:crypto.randomUUID()};
  const studentId=crypto.randomUUID(),otherId=crypto.randomUUID();
  const r=room(),init=await r.call('init',{context:'BLOCO FICTÍCIO',sessionId:crypto.randomUUID(),mobileWorkflow:true,cepiMeta:{...scope,examType:'bloco',secondCallVersionId:scope.versionId,subjectMap:[{subject:'Física',numbers:Array.from({length:15},(_,i)=>i+1)},{subject:'Química',numbers:Array.from({length:15},(_,i)=>i+16)}]}});
  const key={firstQuestion:1,alphabet:'ABCD',answers:['A'],ranges:[{subject:'História',from:1,to:1}]};
  await r.call('key',{key},init.desktop);
  await r.call('roster',{roster:[{id:studentId,name:'ALUNO FICTÍCIO'},{id:otherId,name:'OUTRO ALUNO'}],binding:`${scope.schoolId}:${scope.testId}:${scope.classId}`},init.desktop);
  const code=sheets.cardCode({studentId,testId:scope.testId,classId:scope.classId,callNumber:2,versionId:scope.versionId});
  assert.equal(code,cepiCardCode(scope,studentId));
  assert.equal((await r.call('status',{},init.mobile)).cardQrAvailable,true);
  assert.equal((await r.call('status',{},init.mobile)).cardQuestionCount,30);
  assert.deepEqual((await r.call('card-student',{code},init.mobile)).student,{id:studentId,name:'ALUNO FICTÍCIO'});
  assert.match((await r.call('card-student',{code:sheets.cardCode({studentId,testId:scope.testId,classId:scope.classId})},init.mobile)).error,/não pertence/);
  assert.match((await r.call('card-student',{code:sheets.cardCode({studentId,testId:crypto.randomUUID(),classId:scope.classId,callNumber:2,versionId:scope.versionId})},init.mobile)).error,/não pertence/);
  assert.match((await r.call('upload',{id:crypto.randomUUID(),kind:'student',studentId:otherId,cardCode:code,image},init.mobile)).error,/não correspondem/);
  const captureId=crypto.randomUUID();
  assert.equal((await r.call('upload',{id:captureId,kind:'student',studentId,cardCode:code,image},init.mobile)).status,200);
  const item=await r.storage.get('item:'+captureId);assert.equal(item.cardIdentified,true);
});
test('QR de crédito: gerar não ativa; somente celular sinaliza leitura e computador valida o vínculo',async()=>{
 const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID(),block:{year:'2026',term:'3',assessment:'Ciclo1 - MAT'}});
 let status=await r.call('status',{},init.desktop);assert.equal(status.scanRequested,false);assert.equal(status.active,false);
 assert.equal((await r.call('upload',{id:crypto.randomUUID(),kind:'official',image},init.mobile)).status,409);
 status=await r.call('status',{},init.mobile);assert.equal(status.scanRequested,true);assert.equal(status.active,false);
 assert.equal((await r.call('heartbeat',{activated:true},init.mobile)).status,403);
 await r.call('heartbeat',{activated:true},init.desktop);assert.equal((await r.call('status',{},init.mobile)).active,true);
 await r.call('pause',{paused:true},init.desktop);assert.equal((await r.call('status',{},init.mobile)).active,false);
});
test('tokens diferentes: celular envia mas não lê nomes, fotos ou altera resultados',async()=>{
  const r=room(), init=await r.call('init',{context:'Turma TESTE',sessionId:crypto.randomUUID()});
  assert.equal((await r.call('status',{},'wrong')).status,401);
  assert.equal((await r.call('key',{key:{}},init.mobile)).status,403);
  assert.equal((await r.call('image',{id:'x'},init.mobile)).status,403);
  const status=await r.call('status',{},init.mobile); assert.equal(status.key,false); assert.equal(status.active,true);
  const stored=await r.storage.get('session'); assert.notEqual(stored.mobile,init.mobile);
});
test('reenvio idempotente não gera duas chamadas de IA e foto repetida é sinalizada',async()=>{
  const r=room(), init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
  const body={id:crypto.randomUUID(),kind:'official',image};
  assert.equal((await r.call('upload',body,init.mobile)).status,200);
  assert.equal((await r.call('upload',body,init.mobile)).status,200);
  assert.equal((await r.call('upload',{...body,id:crypto.randomUUID()},init.mobile)).status,409);
  assert.equal((await r.call('status',{},init.desktop)).items.length,1);
});
test('leitura presa por mais de dois minutos deixa de aparecer como lendo',async()=>{
  const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID(),mobileWorkflow:true,assessment:{subject:'Arte',total:7}});
  const id=crypto.randomUUID();await r.call('upload',{id,kind:'official',image},init.mobile);
  const item=await r.storage.get('item:'+id);item.status='processing';item.processingAt=Date.now()-121000;item.attempts=1;await r.storage.put('item:'+id,item);
  const status=await r.call('status',{},init.mobile);
  assert.equal(status.items[0].status,'error');assert.match(status.items[0].error,/dois minutos/);
});
test('celular aguarda gabarito confirmado e pausa se computador perder conexão',async()=>{
  const r=room(), init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
  assert.equal((await r.call('upload',{id:crypto.randomUUID(),kind:'student',image},init.mobile)).status,400);
  const state=await r.storage.get('session');state.heartbeat=Date.now()-130000;await r.storage.put('session',state);
  assert.equal((await r.call('upload',{id:crypto.randomUUID(),kind:'official',image},init.mobile)).status,409);
});
test('expiração e encerramento eliminam os dados da sessão',async()=>{
  const r=room(), init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
  await r.call('upload',{id:crypto.randomUUID(),kind:'official',image},init.mobile);
  await r.call('close',{},init.desktop); assert.equal(r.storage.map.size,0);
  assert.equal((await r.call('status',{},init.mobile)).status,410);
});
test('parser limita tamanho mesmo sem Content-Length',async()=>{
  await assert.rejects(limitedJson(new Request('https://x',{method:'POST',body:'x'.repeat(100)}),20),/grande/);
});
test('API recusa origens estranhas antes de consultar sessão ou licença',async()=>{
  const result=await worker.fetch(new Request('https://example.test/api/create',{method:'POST',headers:{Origin:'https://evil.test'},body:'{}'}),{EXTENSION_ORIGINS:'chrome-extension://test'});
  assert.equal(result.status,403);
});
test('bloqueio escolar informa o motivo registrado sem sugerir falha da extensão',async()=>{
  const original=globalThis.fetch;
  try {
    for(const status of ['school_suspended_payment','school_disabled']) {
      globalThis.fetch=async()=>Response.json({ok:true,license:{examAccess:{active:false,status}}});
      const result=await worker.fetch(new Request('https://correcao.test/api/create',{method:'POST',headers:{Origin:'chrome-extension://test'},body:JSON.stringify({context:'teste'})}),{
        EXTENSION_ORIGINS:'chrome-extension://test',LICENSE_ENDPOINT:'https://license.test',PUBLISHABLE_KEY:'public-test'
      });
      assert.equal(result.status,403);
      const body=await result.json();
      assert.match(body.error,status==='school_suspended_payment'
        ? /A extensão respondeu, mas o serviço não autorizou o uso desse recurso por falta de pagamento da escola\./
        : /desativada para sua escola/);
    }
  } finally {globalThis.fetch=original;}
});
test('IA recebe instrução de transcrever, sem gabarito, lista de alunos ou cálculo',async()=>{
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      const body=JSON.parse(options.body); assert.equal(body.store,false);assert.match(body.instructions,/Não leia nem transcreva o nome manuscrito/);assert.match(body.instructions,/Não corrija, não conte acertos/);
      assert.equal(body.input[0].content[0].type,'input_image');
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({name:'ALUNO FICTÍCIO',title:'TESTE',warning:'',alphabet:'ABCD',questions:[{number:1,mark:'A'}],ranges:[{subject:'Ciências',from:1,to:1}]})}]}]});
    };
    const result=await recognize(image,{OPENAI_API_KEY:'synthetic-test-only'});assert.deepEqual(result.answers,['A']);
  } finally {globalThis.fetch=original;}
});
test('alarme expira fotos e não deixa leitura em execução ressuscitar sessão encerrada',async()=>{
  const r=room(), init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
  await r.call('upload',{id:crypto.randomUUID(),kind:'official',image},init.mobile);
  const original=globalThis.fetch;
  let started, finish;
  const began=new Promise(resolve=>started=resolve), completed=new Promise(resolve=>finish=resolve);
  r.object.env={OPENAI_API_KEY:'synthetic-test-only',EXAMS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({ok:true})})}};
  try{
    globalThis.fetch=async()=>{started();await completed;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({name:'TESTE',title:'TESTE',warning:'',alphabet:'ABCD',questions:[{number:1,mark:'A'}],ranges:[{subject:'Ciências',from:1,to:1}]})}]}]});};
    const alarm=r.object.alarm();await began;await r.call('close',{},init.desktop);finish();await alarm;
    assert.equal(r.storage.map.size,0);
  }finally{globalThis.fetch=original;}
});
test('fila cheia preserva captura até capacidade ficar disponível, sem chamar IA',async()=>{
  const r=room(), init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
  const id=crypto.randomUUID();await r.call('upload',{id,kind:'official',image},init.mobile);
  r.object.env={EXAMS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({error:'busy'},{status:429})})}};
  await r.object.alarm();assert.equal((await r.storage.get('item:'+id)).status,'queued');assert.ok(r.storage.alarmTime>Date.now());
});

test('duas fotos são processadas em paralelo com capacidade limitada',async()=>{
 const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID()});
 await r.call('upload',{id:crypto.randomUUID(),kind:'official',image},init.mobile);
 await r.call('upload',{id:crypto.randomUUID(),kind:'official',image:image+'BBBB'},init.mobile);
 r.object.env={OPENAI_API_KEY:'synthetic-test-only',EXAMS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({ok:true})})}};
 const original=globalThis.fetch;let concurrent=0,max=0;const releases=[];
 try{
 globalThis.fetch=async()=>{concurrent++;max=Math.max(max,concurrent);await new Promise(resolve=>releases.push(resolve));concurrent--;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({name:'TESTE',title:'TESTE',warning:'',alphabet:'ABCD',questions:[{number:1,mark:'A'}],ranges:[{subject:'Teste',from:1,to:1}]})}]}]});};
 const alarm=r.object.alarm();
 for(let i=0;i<30 && releases.length<2;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(max,2);for(const release of releases)release();await alarm;
 assert.equal((await r.call('status',{},init.desktop)).items.filter(i=>i.status==='ready').length,2);
 }finally{for(const release of releases)release();globalThis.fetch=original;}
});


test('sessão móvel autoriza conferência somente na turma vinculada e mantém segredo do computador',async()=>{
 const r=room(),init=await r.call('init',{context:'TURMA FICTÍCIA',sessionId:crypto.randomUUID(),mobileWorkflow:true});
 const key={alphabet:'ABCD',answers:['A'],ranges:[{subject:'Ciências',from:1,to:1}]};
 assert.equal((await r.call('roster',{binding:'turma1',roster:[{id:'1',name:'ALUNO FICTÍCIO'}]},init.desktop)).status,200);
 assert.equal((await r.call('roster',{binding:'turma2',roster:[]},init.desktop)).status,400);
 assert.equal((await r.call('roster',{binding:'turma1',roster:[]},init.mobile)).status,403);
 assert.equal((await r.call('mobile-key',{key},init.mobile)).status,200);
 const id=crypto.randomUUID();
 assert.equal((await r.call('upload',{id,kind:'student',image},init.mobile)).status,400);
 assert.equal((await r.call('upload',{id,kind:'student',image,studentId:'outro'},init.mobile)).status,400);
 assert.equal((await r.call('upload',{id,kind:'student',image,studentId:'1'},init.mobile)).status,200);
 const item=await r.storage.get('item:'+id);item.result={...key,name:'',warning:''};item.status='ready';await r.storage.put('item:'+id,item);
 assert.equal((await r.call('mobile-review',{id,studentId:'outro',answers:['A'],key},init.mobile)).status,400);
 assert.equal((await r.call('mobile-review',{id,studentId:'1',answers:['A'],key:{...key,answers:['B']}},init.mobile)).status,400);
 assert.equal((await r.call('mobile-review',{id,studentId:'1',answers:['A'],key},init.mobile)).status,200);
 const status=await r.call('status',{},init.mobile);assert.equal(status.items[0].review.studentId,'1');assert.equal(status.roster[0].name,'ALUNO FICTÍCIO');assert.equal(status.desktop,undefined);
 await r.call('mobile-key',{key:{...key,answers:['B']}},init.mobile);assert.equal((await r.call('status',{},init.mobile)).items[0].review,undefined);
 await r.call('pause',{paused:true},init.desktop);assert.equal((await r.call('mobile-key',{key},init.mobile)).status,409);
});


test('trecho da disciplina mantém números impressos variáveis e não envia gabarito à IA',async()=>{
 const original=globalThis.fetch;let responseStart=31,received;
 try{
 globalThis.fetch=async(url,options)=>{received=JSON.parse(options.body);const props=received.text.format.schema.properties;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({name:'',title:'',warning:'',alphabet:'ABCDE',...(props.firstQuestion?{firstQuestion:responseStart,marks:Object.fromEntries(Array.from({length:20},(_,i)=>[String(i+1),'A']))}:props.marks?{marks:Object.fromEntries(Array.from({length:20},(_,i)=>[String(responseStart+i),'A']))}:{questions:Array.from({length:20},(_,i)=>({number:responseStart+i,mark:'A'}))}),ranges:[]})}]}]});};
 const assessment={subject:'Língua Portuguesa',total:20};
 const official=await recognize(image,{OPENAI_API_KEY:'synthetic'},null,assessment);
 assert.equal(official.firstQuestion,31);assert.equal(official.answers.length,20);assert.equal(official.ranges[0].subject,'Língua Portuguesa');
 assert.deepEqual(Object.keys(received.text.format.schema.properties.marks.properties),Array.from({length:20},(_,i)=>String(i+1)));
 assert.equal(received.input[0].content[0].detail,'original');
 const key={...official,answers:Array(20).fill('E')};
 const student=await recognize(image,{OPENAI_API_KEY:'synthetic'},key,assessment);
 assert.equal(student.firstQuestion,31);assert.match(received.instructions,/31 a 50/);assert.equal(received.text.format.schema.properties.ranges,undefined);assert.equal(JSON.stringify(received).includes(JSON.stringify(key.answers)),false);
 assert.equal(received.max_output_tokens,5000);
 responseStart=1;await assert.rejects(recognize(image,{OPENAI_API_KEY:'synthetic'},key,assessment),/[Nn]umeração/);
 }finally{globalThis.fetch=original;}
});

test('novas sessões não aguardam dois minutos; limite protege somente excesso de tentativas',async()=>{
 const r=room(); await r.storage.put('owner:test',Date.now());
 for(let i=0;i<20;i++) assert.equal((await r.call('create-limit',{owner:'test'})).status,200);
 assert.equal((await r.call('create-limit',{owner:'test'})).status,429);
 assert.equal((await r.call('create-limit',{owner:'other'})).status,200);
 await r.storage.put('owner:test',[Date.now()-61000]);
 assert.equal((await r.call('create-limit',{owner:'test'})).status,200);
});

test('sessão de correção nunca ultrapassa o vencimento da concessão',async()=>{
 const r=room(),end=Date.now()+60000;
 const init=await r.call('init',{context:'Turma fictícia',sessionId:crypto.randomUUID(),accessExpiresAt:new Date(end).toISOString()});
 assert.equal(init.expires,end);
});


test('revisão antiga do computador não sobrescreve celular nem gabarito novo',async()=>{
 const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID(),mobileWorkflow:true});
 const key={alphabet:'ABCD',answers:['A'],ranges:[{subject:'Teste',from:1,to:1}]};
 await r.call('roster',{binding:'t',roster:[{id:'1',name:'FICTICIO'}]},init.desktop);await r.call('key',{key},init.desktop);
 const id=crypto.randomUUID();await r.call('upload',{id,kind:'student',image,studentId:'1'},init.mobile);
 const item=await r.storage.get('item:'+id);item.status='ready';item.result={...key,warning:'',name:''};await r.storage.put('item:'+id,item);
 await r.call('mobile-review',{id,key,studentId:'1',answers:['B']},init.mobile);
 assert.equal((await r.call('review',{id,key,expectedReview:null,studentId:'1',answers:['A']},init.desktop)).status,400);
 assert.deepEqual((await r.storage.get('item:'+id)).review.answers,['B']);
 await r.call('key',{key:{...key,answers:['C']}},init.desktop);
 assert.equal((await r.call('review',{id,key,expectedReview:null,studentId:'1',answers:['A']},init.desktop)).status,400);
});
test('foto em múltiplos blocos preserva bytes e leitura expõe somente tempos',async()=>{
 const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID(),mobileWorkflow:true});
 const id=crypto.randomUUID(),large='data:image/jpeg;base64,'+'A'.repeat(120000);await r.call('upload',{id,kind:'official',image:large},init.mobile);
 assert.equal(await r.object.photo(await r.storage.get('item:'+id)),large);
 const original=globalThis.fetch;r.object.env={OPENAI_API_KEY:'synthetic-test-only',EXAMS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({ok:true})})}};
 try{globalThis.fetch=async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({name:'',title:'',warning:'',alphabet:'ABCD',questions:[{number:1,mark:'A'}],ranges:[{subject:'Teste',from:1,to:1}]})}]}]});await r.object.alarm();
 const status=await r.call('status',{},init.mobile);assert.equal(status.items[0].status,'ready');assert.ok(status.items[0].timing.readMs>=0);assert.ok(status.items[0].timing.queueMs>=0);assert.equal(status.items[0].imageHash,undefined);
 }finally{globalThis.fetch=original;}
});
test('falha da leitura informa motivo seguro ao celular',async()=>{
 const r=room(),init=await r.call('init',{context:'TESTE',sessionId:crypto.randomUUID(),mobileWorkflow:true,assessment:{subject:'Arte',total:7}});
 const id=crypto.randomUUID();await r.call('upload',{id,kind:'official',image},init.mobile);
 const original=globalThis.fetch;r.object.env={OPENAI_API_KEY:'synthetic-test-only',EXAMS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({ok:true})})}};
 try {
  globalThis.fetch=async()=>Response.json({status:'incomplete'});
  await r.object.alarm();
  const status=await r.call('status',{},init.mobile);
  assert.equal(status.items[0].status,'error');
  assert.match(status.items[0].error,/serviço de leitura não concluiu/i);
  assert.match(status.items[0].error,/Código: upstream_incomplete/);
 } finally { globalThis.fetch=original; }
});
test('erro de configuração da leitura não é apresentado como foto ruim',async()=>{
 const original=globalThis.fetch;
 try {
  globalThis.fetch=async()=>new Response('{}',{status:400});
  await assert.rejects(recognize(image,{OPENAI_API_KEY:'synthetic-test-only'},null,{subject:'Arte',total:7}),/Configuração de leitura rejeitada/);
 } finally { globalThis.fetch=original; }
});
test('resposta interrompida por limite de tokens é distinguida de foto ruim',async()=>{
 const original=globalThis.fetch;
 try {
  globalThis.fetch=async()=>Response.json({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}});
  await assert.rejects(recognize(image,{OPENAI_API_KEY:'synthetic-test-only'},null,{subject:'Arte',total:7}),/Limite de resposta da leitura/);
 } finally { globalThis.fetch=original; }
});

test('leitura curta de disciplina reduz raciocínio e mantém sete respostas no esquema',async()=>{
 const original=globalThis.fetch;
 try {
  globalThis.fetch=async(_url,options)=>{
   const request=JSON.parse(options.body);
   assert.equal(request.reasoning.effort,'low');
   assert.deepEqual(Object.keys(request.text.format.schema.properties.marks.properties),['1','2','3','4','5','6','7']);
   return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({warning:'',alphabet:'ABCDE',firstQuestion:1,marks:{1:'C',2:'C',3:'B',4:'A',5:'A',6:'A',7:'E'}})}]}]});
  };
  const result=await recognize(image,{OPENAI_API_KEY:'synthetic-test-only'},null,{subject:'Arte',total:7});
  assert.deepEqual(result.answers,['C','C','B','A','A','A','E']);
 } finally { globalThis.fetch=original; }
});
