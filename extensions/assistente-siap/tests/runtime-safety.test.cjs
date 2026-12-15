const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../src/content.js'), 'utf8');

test('página inicial após login abre só no perfil com links de coordenação', () => {
  const vm = require('node:vm');
  const Core = require('../src/core.js');
  const route = source.slice(source.indexOf('  const routePageType ='), source.indexOf('  if (initialPageType === "unsupported")'));
  const page = (hasCoordinatorLink, pathname = '/') => vm.runInNewContext(`${route};initialPageType`, {
    window:{AssistenteSiapCore:Core}, location:{pathname},
    document:{querySelector:()=>hasCoordinatorLink ? {} : null}
  });
  assert.equal(page(true),'coordinator-home');
  assert.equal(page(true, '/default.aspx'),'coordinator-home');
  assert.equal(page(false),'unsupported');
});

test('ponte do Carômetro roda isolada para ter acesso ao runtime da extensão', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../manifest.json'), 'utf8'));
  const bridge = manifest.content_scripts.find(script => script.matches?.includes('https://sistemacarometro.com.br/*'));
  assert.equal(bridge?.world, 'ISOLATED');
  assert.ok(bridge?.js?.includes('src/carometro-bridge.js'));
});

test('estado visual persiste independente da execucao', () => {
  assert.match(source, /createShell\(firstCoordinatorVisit \|\| \(coordinatorPage \? openInThisTab : stored\.panelOpen === true && openInThisTab\), false, stored\)/);
  assert.match(source, /sessionStorage\.setItem\("assistenteSiapPanelOpenThisTab", String\(open\)\)/);
  assert.match(source, /data-action="minimize"[^\n]+setOpen\(false, false\)/);
  assert.match(source, /installDrag\(panel, panel\.querySelector\("\.cm-head"\), "panelPosition"\)/);
  assert.match(source, /function syncPanelWithSiapDialog\(\)/);
  assert.match(source, /\[role="dialog"\], \.ui-dialog, \.modal-dialog, \.modal/);
  assert.doesNotMatch(source, /function render\(\)[\s\S]{0,2500}panel\.hidden\s*=/);
});

test('painel de planejamento abre encostado ao canto direito', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/content.css'), 'utf8');
  assert.match(css, /#assistente-siap-panel\.cm-planning-overlay\s*\{[^}]*left:\s*auto;\s*right:\s*8px;/);
  assert.match(source, /if \(open && Core\.pageType\(location\.pathname\) === "planning-lesson"\) \{[\s\S]*?panel\.style\.removeProperty\(property\)/);
});

test('painel flutuante mantém o SIAP em largura e zoom naturais', () => {
  const vm = require('node:vm');
  const Core = require('../src/core.js');
  const section = source.slice(source.indexOf('  function restorePlanningDockTarget() {'), source.indexOf('  function installDrag('));
  const values = new Map([['margin-left', 'auto'], ['margin-right', 'auto']]);
  const style = {
    getPropertyValue: (name) => values.get(name) || '',
    getPropertyPriority: () => '',
    setProperty: (name, value) => values.set(name, value),
    removeProperty: (name) => values.delete(name)
  };
  const classes = new Set();
  const panel = {
    hidden:false,
    classList:{
      toggle(name, enabled){ if (enabled) classes.add(name); else classes.delete(name); },
      remove(name){ classes.delete(name); },
      contains(name){ return classes.has(name); }
    },
    getBoundingClientRect:()=>({ width:423, left:context.innerWidth - 431 })
  };
  const main = { style, scrollWidth:1014, get clientWidth(){ return Number.parseInt(values.get('width') || '1014', 10); } };
  const context = {
    panel, document:{ querySelector:()=>main, getElementById:()=>main },
    Core,
    location:{ pathname:'/PlanejamentoProfessorPlanejamentoAulaEdicao.aspx' },
    innerWidth:1366
  };
  vm.createContext(context);
  vm.runInContext(`let planningDockTarget = null, planningDockOriginal = null, planningDockNaturalWidth = 0, planningDockDetached = false; ${section}; applyPlanningDockLayout()`, context);
  assert.equal(classes.has('cm-planning-overlay'), true);
  assert.equal(classes.has('cm-planning-docked'), false);
  assert.equal(values.has('width'), false, 'a aula mantém a largura natural do SIAP sob o painel flutuante');
  panel.hidden = true;
  vm.runInContext('applyPlanningDockLayout()', context);
  assert.equal(classes.has('cm-planning-docked'), false);
  assert.equal(values.get('margin-left'), 'auto');
  assert.equal(values.has('width'), false);
  assert.equal(values.has('zoom'), false);
  assert.equal(values.has('overflow-x'), false);
  panel.hidden = false;
  context.innerWidth = 1080;
  context.location.pathname = '/PlanoEducacionalIndividualizadoPEIProfessorEdicao.aspx';
  vm.runInContext('applyPlanningDockLayout()', context);
  assert.equal(classes.has('cm-planning-overlay'), true);
  assert.equal(classes.has('cm-planning-docked'), false);
  assert.equal(values.has('width'), false);
  assert.equal(values.has('zoom'), false);
  for (const route of Object.keys(Core.ROUTES)) {
    context.location.pathname = route;
    vm.runInContext('applyPlanningDockLayout()', context);
    const pageType = Core.pageType(route);
    const absent = pageType === 'planning-overview';
    assert.equal(classes.has('cm-planning-overlay'), !absent, `${route} mantém o painel flutuante`);
    assert.equal(classes.has('cm-planning-docked'), false, `${route} não reserva uma coluna`);
    assert.equal(values.has('width'), false, `${route} mantém a largura natural do SIAP`);
    assert.equal(values.has('zoom'), false, `${route} mantém o zoom natural do SIAP`);
  }
  context.document.querySelector = () => null;
  context.location.pathname = '/ConteudoProgramaticoEdicao.aspx';
  vm.runInContext('applyPlanningDockLayout()', context);
  assert.equal(classes.has('cm-planning-docked'), false, 'não reserva espaço mesmo sem .sis');
  context.document.getElementById = () => null;
  context.location.pathname = '/NaoAtendida.aspx';
  vm.runInContext('applyPlanningDockLayout()', context);
  assert.equal(classes.has('cm-planning-docked'), false);
  assert.equal(values.get('margin-left'), 'auto');
  assert.equal(values.get('margin-right'), 'auto');
});

test('conteudo repete salvamento com limite seguro', () => {
  assert.match(source, /const MAX_SAVE_ATTEMPTS = 5/);
  assert.match(source, /batch\[retryKey\] >= MAX_SAVE_ATTEMPTS/);
  assert.match(source, /skipUnavailableContentDay\(batch, !save/);
  assert.match(source, /O lote foi pausado/);
});

test('conteudo sem salvar avanca para a proxima data e depois para o proximo mes', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function skipUnavailableContentDay('), source.indexOf('  function scheduleAttendanceResume('));
  assert.ok(section.includes('function resumeContentBatch()'));
  const opened = [];
  const logs = [];
  let batch = {
    active:true, paused:false, phase:'save', months:[5, 6], monthIndex:0,
    currentLabel:'15/06/2024', lessonValues:['1ª Aula'], lessonIndex:0,
    saveWaitStartedAt:1000, completed:0, processedDays:[]
  };
  const monthSelect = { selectedIndex:5 };
  const context = {
    Date:{ now:()=>7000 }, model:{ license:{ active:true } },
    Core:{ pageType:()=> 'content' }, location:{ pathname:'/Conteudo.aspx' },
    IDS:{ month:'month', save:'save' },
    document:{ getElementById:id=>id === 'month' ? monthSelect : null },
    getContentBatch:()=>batch, setContentBatch:value=>{ batch=value; },
    scheduleContentResume:()=>{}, addLog:message=>logs.push(message),
    readCalendarDays:()=>{
      const labels = monthSelect.selectedIndex === 5 ? ['15/06/2024', '16/06/2024'] : ['01/07/2024'];
      return labels.map(label=>({ label, state:'pending', eligible:true, cell:{ click:()=>opened.push(label) } }));
    }
  };
  vm.createContext(context);
  vm.runInContext(`${section}\nthis.resumeContentBatch = resumeContentBatch;`, context);
  context.resumeContentBatch();
  assert.equal(batch.skipped, 1);
  assert.equal(batch.phase, 'month');
  assert.ok(batch.processedDays.includes('5|15/06/2024'));
  assert.match(logs[0], /próxima data ou mês/);
  context.resumeContentBatch();
  assert.equal(batch.currentLabel, '16/06/2024');
  assert.deepEqual(opened, ['16/06/2024']);
  batch.phase = 'month';
  batch.processedDays.push('5|16/06/2024');
  context.resumeContentBatch();
  assert.equal(batch.monthIndex, 1);
  monthSelect.selectedIndex = 6;
  context.resumeContentBatch();
  assert.equal(batch.currentLabel, '01/07/2024');
  assert.deepEqual(opened, ['16/06/2024', '01/07/2024']);
});

test('frequencia repete salvamento e pula data sem botao salvar', () => {
  assert.match(source, /batch\.attempts >= MAX_SAVE_ATTEMPTS/);
  assert.match(source, /if \(!save\) return skipUnavailableAttendanceDay/);
  assert.match(source, /o SIAP não apresentou botão de salvar/);
});

test('planejamento retenta salvamento incompleto com limite seguro', () => {
  assert.match(source, /if \(pendingBlock\)/);
  assert.match(source, /attempts >= MAX_SAVE_ATTEMPTS/);
  assert.match(source, /requestSiapPostBack\(pendingBlock\)/);
});

test('previa editavel e obrigatoria para aulas individuais', () => {
  assert.match(source, /async function startPlanningDraftPreview\(\)/);
  assert.match(source, /return startPlanningDraftPreview\(\)/);
  assert.match(source, /if \(preview\.draftsReady !== true\) return addLog/);
  assert.doesNotMatch(source, /if \(mode === "equivalent"\)[\s\S]{0,180}startPlanningDraftPreview/);
});

test('planejamento individual oferece aplicação e replicação diretas', () => {
  assert.match(source, /data-action="plan-apply-save"/);
  assert.match(source, /data-action="plan-apply-replicate"/);
  assert.doesNotMatch(source, /id="cm-plan-auto-save-replicate"/);
  assert.match(source, /function autoSaveAndReplicatePlanningIfRequested\(\)/);
  assert.match(source, /function openPlanningReplication\(\)/);
  assert.match(source, /sessionStorage\.setItem\("assistenteSiapConfirmReplicate", signature\)/);
  assert.match(source, /if \(!batch && contentFields\.length && autoSaveAndReplicatePlanningIfRequested\(\)\) return/);
  assert.match(source, /inputs\.forEach\(\(input\) => \{[\s\S]{0,180}input\.checked = checked/);
  assert.match(source, /if \(!inputs\.length\)[\s\S]{0,250}setTimeout\(completeReplicationIfRequested, 200\)/);
  assert.match(source, /function finishUnavailableReplication\(expected, reason = "Replicação indisponível"\)[\s\S]{0,1500}cancel\.click\(\)/);
});

test('replicação revisada abre antes de salvar e salva apenas a origem se não houver turmas', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  let saved = 0, opened = 0, cancelled = 0, modalVisible = true;
  const data = new Map();
  const save = { disabled:false, click(){ saved++; } };
  const replicate = { disabled:false, click(){ opened++; } };
  const confirm = { disabled:true, click(){ throw Error('não deveria confirmar sem turma'); } };
  const dialog = { getClientRects:()=>modalVisible ? [{}] : [], contains:()=>false, querySelectorAll:()=>[{ disabled:true }] };
  const cancel = { disabled:false, getClientRects:()=>[{}], click(){ cancelled++; modalVisible=false; } };
  const context = {
    document:{
      getElementById(id){ return ({ cphFuncionalidade_btnAlterar:save, cphFuncionalidade_cphCampos_btnReplicar:replicate, cphFuncionalidade_cphCampos_txtMetodologia:{ value:'Método' }, cphFuncionalidade_cphCampos_txtAvaliacao:{ value:'Avaliação' }, divTurmasReplicacao:dialog, dialogConfirmacao:dialog, cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm, cphFuncionalidade_cphCampos_btnCancelarReplicar:cancel })[id] || null; },
      querySelector:()=>({})
    },
    panel:{ querySelector:()=>({ getAttribute:(name)=>name === 'aria-pressed' ? 'true' : null }) },
    sessionStorage:{ getItem:key=>data.get(key) || null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>null, selectedPlanningContentCount:()=>1,
    addLog:()=>{}, setTimeout:()=>{},
    readStoredJson:key=>JSON.parse(data.get(key) || 'null')
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('savePlanning(true)', context);
  assert.equal(opened, 1);
  assert.equal(saved, 0, 'a aula não pode ser salva antes de abrir a replicação');
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(cancelled, 1);
  assert.equal(saved, 0, 'não salva atrás da janela de replicação');
  vm.runInContext('resumeAfterReplicationCancel()', context);
  assert.equal(saved, 1, 'depois de fechar a janela, salva somente a aula atual');
});

test('pedido de replicação salva a aula quando o SIAP não oferece o botão Replicar', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  let saved = 0;
  const save = { disabled:false, click(){ saved++; } };
  const data = new Map([['assistenteSiapAutoSaveReplicate', 'aula-atual']]);
  const context = {
    document:{
      getElementById(id){ return ({ cphFuncionalidade_btnAlterar:save,
        cphFuncionalidade_cphCampos_txtMetodologia:{ value:'Método' }, cphFuncionalidade_cphCampos_txtAvaliacao:{ value:'Avaliação' } })[id] || null; },
      querySelector:()=>({})
    },
    sessionStorage:{ getItem:key=>data.get(key) || null, removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>null, selectedPlanningContentCount:()=>1, addLog:()=>{}
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('savePlanning(true)', context);
  assert.equal(saved, 1, 'pedido direto salva sem replicar');
  vm.runInContext('autoSaveAndReplicatePlanningIfRequested()', context);
  assert.equal(saved, 2, 'pedido pendente após preencher também salva sem replicar');
  assert.equal(data.has('assistenteSiapAutoSaveReplicate'), false);
});

test('replicação na próxima aula confirma o modal do SIAP e não salva apenas a origem', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-atual'], ['assistenteSiapReplicationOpenedAt', String(Date.now())]]);
  const events = [];
  const confirm = { disabled:false, getClientRects:()=>[{}], click(){ events.push('confirmar'); } };
  const confirmationDialog = { getClientRects:()=>[{}], contains:element=>element===confirm };
  const hiddenClassList = { getClientRects:()=>[], querySelectorAll:()=>[] };
  const batch = { active:true, phase:'replicating' };
  const context = {
    document:{
      getElementById(id){ return ({
        dialogConfirmacao:confirmationDialog,
        divTurmasReplicacao:hiddenClassList,
        cphFuncionalidade_cphCampos_ddlTipoReplicacao:{ value:'PROXIMA', disabled:false },
        cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm,
        cphFuncionalidade_btnAlterar:{ click(){ events.push('salvar'); } }
      })[id] || null; },
      querySelector:()=>null
    },
    sessionStorage:{ getItem:key=>data.get(key) || null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>batch, setPlanningBatch:()=>{}, addLog:message=>events.push(message),
    setTimeout:()=>{ throw Error('não deve aguardar o modal já aberto'); }
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(events.filter(event=>event==='confirmar').length, 1);
  assert.ok(!events.includes('salvar'));
  assert.equal(batch.phase, 'saving');
  assert.equal(data.has('assistenteSiapConfirmReplicate'), false);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(events.filter(event=>event==='confirmar').length, 1, 'não confirma duas vezes');
});

test('sequência protege a próxima aula com prévia própria e salva apenas a origem', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-atual'], ['assistenteSiapReplicationOpenedAt', String(Date.now())]]);
  let confirmed = 0, cancelled = 0, saved = 0, modalVisible = true, now = Date.now();
  const confirm = { disabled:false, getClientRects:()=>[{}], click(){ confirmed++; modalVisible = false; } };
  const cancel = { disabled:false, getClientRects:()=>[{}], click(){ cancelled++; modalVisible = false; } };
  const batch = { active:true, mode:'lesson-sequence', phase:'replicating', index:0, current:{ lesson:60, classroom:'6D' }, plans:[{ lesson:60, classroom:'6D' }, { lesson:61, classroom:'6D' }] };
  const context = {
    Core:{ pageType:()=> 'planning-lesson' }, location:{ pathname:'/PlanejamentoProfessorPlanejamentoAulaEdicao.aspx' }, Date:{ now:()=>now },
    document:{ querySelector:()=>null, getElementById(id){ return ({
      dialogConfirmacao:{ getClientRects:()=>modalVisible ? [{}] : [], contains:element=>element===confirm },
      cphFuncionalidade_cphCampos_ddlTipoReplicacao:{ value:'PROXIMA', disabled:false },
      cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm,
      cphFuncionalidade_cphCampos_btnCancelarReplicar:cancel,
      cphFuncionalidade_btnAlterar:{ id:'cphFuncionalidade_btnAlterar', disabled:false, click(){ saved++; } },
      cphFuncionalidade_cphCampos_txtNumeroAula:{ value:'60' },
    })[id] || null; } },
    sessionStorage:{ getItem:key=>data.get(key) || null, removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>batch, setPlanningBatch:()=>{}, addLog:()=>{},
    resumePlanningBatch:()=>{}, setTimeout:()=>{}, canonicalClassroom:(value)=>value,
    lessonSequenceSaveButton:()=>context.document.getElementById('cphFuncionalidade_btnAlterar'),
  };
  vm.createContext(context);
  vm.runInContext(section + source.slice(source.indexOf('  function resumeLessonSequence('), source.indexOf('  function getPlanningBatch(')), context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(confirmed, 0);
  assert.equal(cancelled, 1);
  assert.equal(saved, 0);
  assert.equal(batch.phase, 'replication-cancelled');
  now += 1500;
  vm.runInContext('resumeLessonSequence(getPlanningBatch())', context);
  assert.equal(saved, 1);
  assert.equal(batch.phase, 'saving');
});

test('sem turmas disponíveis, sequência cancela o modal antes de Salvar', () => {
  const vm = require('node:vm');
  const replication = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const sequence = source.slice(source.indexOf('  function resumeLessonSequence('), source.indexOf('  function getPlanningBatch('));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-56'], ['assistenteSiapReplicationOpenedAt', String(Date.now())]]);
  let modalVisible = true, cancelled = 0, saved = 0, now = Date.now();
  const cancel = { disabled:false, getClientRects:()=>[{}], click(){ cancelled++; modalVisible=false; } };
  const confirm = { disabled:false, getClientRects:()=>[{}] };
  const batch = { active:true, mode:'lesson-sequence', phase:'replicating', index:0, current:{ lesson:56, classroom:'6D' }, plans:[{ lesson:56, classroom:'6D' }, { lesson:57, classroom:'6E' }] };
  const context = {
    Core:{ pageType:()=> 'planning-lesson' }, location:{ pathname:'/PlanejamentoProfessorPlanejamentoAulaEdicao.aspx' }, Date:{ now:()=>now },
    document:{ querySelector:()=>null, getElementById(id){ return ({
      dialogConfirmacao:{ getClientRects:()=>modalVisible ? [{}] : [], contains:element=>element===confirm },
      divTurmasReplicacao:{ getClientRects:()=>modalVisible ? [{}] : [], querySelectorAll:()=>[{ disabled:true }, { disabled:true }] },
      cphFuncionalidade_cphCampos_ddlTipoReplicacao:{ value:'OUTRAS', disabled:false },
      cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm,
      cphFuncionalidade_cphCampos_btnCancelarReplicar:cancel,
      cphFuncionalidade_btnAlterar:{ id:'cphFuncionalidade_btnAlterar', disabled:false, click(){ saved++; } },
      cphFuncionalidade_cphCampos_txtNumeroAula:{ value:'56' },
    })[id] || null; } },
    sessionStorage:{ getItem:key=>data.get(key) || null, removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-56', getPlanningBatch:()=>batch, setPlanningBatch:()=>{}, addLog:()=>{},
    resumePlanningBatch:()=>{}, setTimeout:()=>{}, canonicalClassroom:(value)=>value,
    lessonSequenceSaveButton:()=>context.document.getElementById('cphFuncionalidade_btnAlterar'),
  };
  vm.createContext(context);
  vm.runInContext(replication + sequence, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(cancelled, 1);
  assert.equal(saved, 0);
  assert.equal(batch.phase, 'replication-cancelled');
  now += 1500;
  vm.runInContext('resumeLessonSequence(getPlanningBatch())', context);
  assert.equal(saved, 1);
  assert.equal(batch.phase, 'saving');
});

test('replicação para outras turmas não ocupa quadradinho reservado por outra prévia', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-63'], ['assistenteSiapReplicationOpenedAt', String(Date.now())]]);
  const events = [];
  const checkbox = (classroom) => ({ disabled:false, checked:false, closest:()=>({ textContent:classroom }), dispatchEvent(){} });
  const reserved = checkbox('6E'), available = checkbox('6G');
  const batch = { active:true, mode:'lesson-sequence', phase:'replicating', index:0,
    current:{ lesson:63, classroom:'6D' }, plans:[{ lesson:63, classroom:'6D' }, { lesson:59, classroom:'6E' }] };
  const confirm = { disabled:false, getClientRects:()=>[{}], click(){ events.push('confirmar'); } };
  const context = {
    document:{ querySelector:()=>null, getElementById(id){ return ({
      dialogConfirmacao:{ getClientRects:()=>[{}], contains:()=>false },
      divTurmasReplicacao:{ getClientRects:()=>[{}], querySelectorAll:()=>[reserved,available] },
      cphFuncionalidade_cphCampos_ddlTipoReplicacao:{ value:'OUTRAS', disabled:false },
      cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm,
    })[id] || null; } },
    Event:class Event {},
    sessionStorage:{ getItem:key=>data.get(key) || null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-63', getPlanningBatch:()=>batch, setPlanningBatch:()=>{}, addLog:()=>{}, setTimeout:()=>{}, resumePlanningBatch:()=>{},
    canonicalClassroom:(value)=>value,
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(reserved.checked, false);
  assert.equal(available.checked, true);
  assert.deepEqual(events, ['confirmar']);
  assert.equal(batch.phase, 'replication-confirmed');
});

test('sequência salva e avança se o SIAP não abrir a replicação', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-56'], ['assistenteSiapReplicationOpenedAt', String(Date.now() - 9000)]]);
  let savedNext = 0;
  const batch = { active:true, mode:'lesson-sequence', phase:'replicating', current:{ lesson:56 }, plans:[{ lesson:56 }, { lesson:57 }] };
  const context = {
    document:{ getElementById:id=>id === 'cphFuncionalidade_cphCampos_btnSalvarProximo' ? { disabled:false, click(){ savedNext++; } } : null,
      querySelector:()=>null },
    sessionStorage:{ getItem:key=>data.get(key) || null, removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-56', getPlanningBatch:()=>batch, setPlanningBatch:()=>{}, addLog:()=>{}, setTimeout:()=>{}, lessonSequenceSaveButton:()=>context.document.getElementById('cphFuncionalidade_cphCampos_btnSalvarProximo')
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(savedNext, 1);
  assert.equal(batch.phase, 'saving');
  assert.ok(batch.current.saveStartedAt);
  assert.equal(data.has('assistenteSiapConfirmReplicate'), false);
});

test('replicação para outras turmas ainda seleciona as compatíveis e confirma', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  const data = new Map([['assistenteSiapConfirmReplicate', 'aula-atual'], ['assistenteSiapReplicationOpenedAt', String(Date.now())]]);
  let confirmations = 0, changes = 0;
  const available = { disabled:false, checked:false, dispatchEvent(){ changes++; } };
  const blocked = { disabled:true, checked:false };
  const confirm = { disabled:false, getClientRects:()=>[{}], click(){ confirmations++; } };
  const context = {
    document:{
      getElementById(id){ return ({
        dialogConfirmacao:{ getClientRects:()=>[{}], contains:element=>element===confirm },
        divTurmasReplicacao:{ getClientRects:()=>[{}], querySelectorAll:()=>[available, blocked] },
        cphFuncionalidade_cphCampos_ddlTipoReplicacao:{ value:'OUTRAS', disabled:false },
        cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm
      })[id] || null; },
      querySelector:()=>null
    },
    Event:class { constructor(type){ this.type=type; } },
    sessionStorage:{ getItem:key=>data.get(key) || null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>null, addLog:()=>{}, setTimeout:()=>{}
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(available.checked, true);
  assert.equal(blocked.checked, false);
  assert.equal(changes, 1);
  assert.equal(confirmations, 1);
});

test('replicação da próxima aula exige pedido pendente e opção reconhecida', () => {
  const vm = require('node:vm');
  const section = source.slice(source.indexOf('  function savePlanning('), source.indexOf('  function generatePeiDraft() {'));
  let confirmations = 0;
  const data = new Map();
  const confirm = { disabled:false, getClientRects:()=>[{}], click(){ confirmations++; } };
  const type = { value:'PROXIMA', disabled:false };
  const context = {
    document:{
      getElementById(id){ return ({
        dialogConfirmacao:{ getClientRects:()=>[{}], contains:element=>element===confirm },
        divTurmasReplicacao:{ getClientRects:()=>[], querySelectorAll:()=>[] },
        cphFuncionalidade_cphCampos_ddlTipoReplicacao:type,
        cphFuncionalidade_cphCampos_btnConfirmarReplicar:confirm
      })[id] || null; },
      querySelector:()=>null
    },
    sessionStorage:{ getItem:key=>data.get(key) || null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) },
    planningSignature:()=> 'aula-atual', getPlanningBatch:()=>null, addLog:()=>{}, setTimeout:()=>{}
  };
  vm.createContext(context);
  vm.runInContext(section, context);
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(confirmations, 0, 'sem pedido do professor, não confirma');
  data.set('assistenteSiapConfirmReplicate', 'outra-aula');
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(confirmations, 0, 'pedido de outra aula não confirma');
  data.set('assistenteSiapConfirmReplicate', 'aula-atual');
  data.set('assistenteSiapReplicationOpenedAt', String(Date.now()));
  type.value = 'DESCONHECIDA';
  vm.runInContext('completeReplicationIfRequested()', context);
  assert.equal(confirmations, 0, 'opção desconhecida não confirma');
});

test('PEI local usa textos desenvolvidos com aberturas diferentes', () => {
  assert.match(source, /Ao longo do período, foram desenvolvidas/);
  assert.match(source, /No trabalho com os objetos de conhecimento/);
  assert.match(source, /Para favorecer o acesso às aprendizagens/);
  assert.match(source, /O acompanhamento da aprendizagem ocorreu/);
  assert.match(source, /Como expectativa de aprendizagem, busca-se/);
  assert.match(source, /Em relação aos objetos de conhecimento/);
  assert.match(source, /Para viabilizar a participação e a aprendizagem/);
  assert.match(source, /O processo avaliativo será contínuo e formativo/);
});

test('minimização é preservada após sucessivos recarregamentos dos filtros', async () => {
  const vm = require('node:vm');
  const install = source.slice(source.indexOf('  async function install() {'), source.indexOf('  async function refreshLicenseStatus()'));
  let stored = {}, open;
  const tabStorage = new Map();
  const context = {
    window:{addEventListener(){}}, applyPlanningDockLayout(){},
    initialPageType:'exam',
    model:{}, chrome:{storage:{local:{get:async()=>({...stored})},onChanged:{addListener(){}}}},
    sessionStorage:{ getItem:key=>tabStorage.get(key) || null },
    removeCompetitorOverlap(){}, createShell(value){open=value;},
    setOpen(value){open=value;stored.panelOpen=value;tabStorage.set('assistenteSiapPanelOpenThisTab', String(value));},
    refreshLicenseStatus(){},refreshActivitySiteStatus(){},refreshAnnouncement(){},refreshHeaderCampaign(){},
    analyze(){},observeSiapUpdates(){},setTimeout(){}
  };
  vm.createContext(context);
  await vm.runInContext(install+';install()',context);
  assert.equal(open,true,'primeiro acesso pode abrir a correção');
  context.setOpen(false);
  for(let filter=0;filter<4;filter++){
    await vm.runInContext('install()',context);
    assert.equal(open,false,'trocar filtros mantém minimizado');
  }
  context.setOpen(true);
  await vm.runInContext('install()',context);
  assert.equal(open,true,'reabertura explícita também persiste');
});

test('primeiro acesso ao SIAP da coordenação abre painel; minimizar permanece escolha da aba', async () => {
  const vm = require('node:vm');
  const install = source.slice(source.indexOf('  async function install() {'), source.indexOf('  async function refreshLicenseStatus()'));
  let open;
  const tabStorage = new Map();
  const context = {
    window:{addEventListener(){}}, applyPlanningDockLayout(){},
    initialPageType:'coordinator-home', model:{},
    chrome:{storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}},
    sessionStorage:{getItem:key=>tabStorage.get(key) || null,setItem:(key,value)=>tabStorage.set(key,value)},
    removeCompetitorOverlap(){},createShell(value){open=value;},
    refreshLicenseStatus(){},refreshActivitySiteStatus(){},refreshAnnouncement(){},refreshHeaderCampaign(){},
    analyze(){},observeSiapUpdates(){},setTimeout(){}
  };
  vm.createContext(context);
  await vm.runInContext(install+';install()',context);
  assert.equal(open,true);
  await vm.runInContext('install()',context);
  assert.equal(open,true,'continua aberto após o postback do SIAP');
  tabStorage.set('assistenteSiapPanelOpenThisTab','false');
  await vm.runInContext('install()',context);
  assert.equal(open,false);
});
