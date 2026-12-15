const assert=require('node:assert/strict');
const {test}=require('node:test');
const Dom=require('../extensions/assistente-siap/src/cepi-siap-dom.js');

function box(checked=false){return {checked,disabled:false,click(){this.checked=!this.checked;}};}

test('segunda chamada aceita ausência na primeira e preenche presença e acertos da segunda',()=>{
  const [p1,a1,p2,a2,q1,q2]=[box(),box(true),box(),box(),box(),box()];
  const entry={name:'Aluno',row:{unavailable:false,boxes:[p1,a1,p2,a2,q1,q2]},marks:[true,false]};
  Dom.apply(entry,2);
  assert.equal(a1.checked,true);
  assert.equal(p1.checked,false);
  assert.equal(p2.checked,true);
  assert.equal(q1.checked,true);
  assert.equal(q2.checked,false);
});

test('segunda chamada recusa aluno presente na primeira',()=>{
  const entry={name:'Aluno',row:{unavailable:false,boxes:[box(true),box(),box(),box(),box()]},marks:[true]};
  assert.throws(()=>Dom.preflight(entry,2),/chamada oposta/);
});
