const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const receipt=require('../escolha-tutor-comprovante.js');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('o comprovante apresenta nome sem número de chamada e horário da escola',()=>{
  assert.equal(receipt.cleanName('3. JOÃO PEDRO 5.'),'JOÃO PEDRO');
  assert.equal(receipt.formatDate('2026-12-11T15:46:00Z'),'11 de dezembro de 2026 às 12:46');
});

test('a confirmação usa identificador e horário gravados pelo servidor',()=>{
  const sql=read('supabase/migrations/277_cepi_choice_receipt.sql');
  const page=read('escolha-tutor.js');
  assert.match(sql,/returning id,assigned_at into v_assignment_id,v_assigned_at/i);
  assert.match(sql,/'receipt',v_receipt/);
  assert.match(page,/receipt=data\.receipt\|\|null/);
  assert.match(page,/CarometroTutorReceipt\.createImage\(receipt,photo\)/);
});

test('links novos usam o domínio e o caminho curto, mantendo os links antigos',()=>{
  const manager=read('cepi-tutor-choice-manager.js');
  const page=read('escolha-tutor.js');
  assert.match(manager,/location\.origin\}\/tutor\/\$\{encodeURIComponent\(token\)\}/);
  assert.match(page,/location\.hash\.slice\(1\)/);
  assert.match(page,/\[A-Za-z0-9_-\]\{22\}/);
  assert.match(read('_redirects'),/\/tutor\/\* \/escolha-tutor\.html 200/);
});
