document.addEventListener('DOMContentLoaded', () => {
  const navHost = document.querySelector('.side .nav');
  if (!navHost || document.getElementById('cepiNav')) return;

  const escapeHtml = value => {
    const node = document.createElement('div');
    node.textContent = value ?? '';
    return node.innerHTML;
  };
  const roleLabel = role => ({ school_admin:'Administrador(a)', coordinator:'Coordenador(a)', teacher:'Professor(a)', secretary:'Secretário(a)' }[role] || role || 'Usuário');
  let access = { enabled:false, can_manage:false, tutor_id:null };
  let tutors = [];
  let assignments = [];
  let candidates = [];
  let activityByStudent = new Map();
  const expandedTutorIds = new Set();
  let accessRefreshPromise = null;
  let accessPollTimer = null;
  let tutorLabelsSchoolId = null;
  let tutorLabelsLoadRequest = null;

  const cepiNav = document.createElement('button');
  cepiNav.id = 'cepiNav';
  cepiNav.type = 'button';
  cepiNav.className = 'hidden';
  cepiNav.innerHTML = '<span>Meu CEPI</span>';
  navHost.insertBefore(cepiNav, document.getElementById('permissionsNav'));

  const modal = document.createElement('div');
  modal.id = 'cepiModal';
  modal.className = 'modal-bg cepi-modal hidden';
  modal.innerHTML = `<section class="modal cepi-dialog">
    <div class="modal-head"><div><span class="cepi-kicker">ESPAÇO CEPI</span><h3 id="cepiTitle">CEPI</h3><div id="cepiSubtitle" class="meta">Funcionalidades específicas da escola de período integral.</div></div><button class="close" id="closeCepi" type="button" aria-label="Fechar">×</button></div>
    <div id="cepiHome" class="form cepi-home">
      <button id="openTutoring" class="cepi-feature-card" type="button"><span class="cepi-feature-icon" aria-hidden="true">◎</span><span><b>Tutoria</b><small>Organize tutores e seus alunos tutorandos.</small></span><strong aria-hidden="true">→</strong></button>
      <button id="openTutoringReport" class="cepi-feature-card" type="button"><span class="cepi-feature-icon" aria-hidden="true">▤</span><span><b>Relatório</b><small>Gere a ficha individual dos atendimentos em PDF.</small></span><strong aria-hidden="true">→</strong></button>
    </div>
    <div id="cepiTutoring" class="form hidden">
      <div class="cepi-toolbar"><button id="backToCepi" type="button" class="btn secondary">← CEPI</button><div id="cepiManagementActions" class="cepi-actions hidden"><button id="newTutor" type="button" class="btn secondary">＋ Tutor</button><button id="newAssignment" type="button" class="btn primary">＋ Distribuir alunos</button></div></div>
      <div class="cepi-filters"><div class="field"><label for="cepiTutorFilter">Tutor</label><input id="cepiTutorFilter" placeholder="Buscar tutor"></div><div class="field"><label for="cepiStudentFilter">Aluno tutorando</label><input id="cepiStudentFilter" placeholder="Buscar aluno"></div><div class="field"><label for="cepiClassFilter">Turma</label><select id="cepiClassFilter"><option value="">Todas as turmas</option></select></div></div>
      <div class="cepi-summary" id="cepiSummary"></div>
      <div id="cepiAssignments" class="cepi-assignment-list"></div>
    </div>
  </section>`;
  document.body.appendChild(modal);

  const tutorModal = document.createElement('div');
  tutorModal.id = 'cepiTutorModal';
  tutorModal.className = 'modal-bg cepi-modal hidden';
  tutorModal.innerHTML = `<section class="modal small"><div class="modal-head"><div><h3 id="cepiTutorModalTitle">Cadastrar tutor</h3><div class="meta">O tutor pode ter ou não acesso ao CARÔMETRO.</div></div><button class="close" type="button" data-cepi-close="cepiTutorModal">×</button></div><form id="cepiTutorForm" class="form"><input id="cepiTutorId" type="hidden">
    <div class="field"><label for="cepiTutorType">Tipo de tutor</label><select id="cepiTutorType"><option value="internal">Usuário do CARÔMETRO</option><option value="external">Sem acesso ao CARÔMETRO</option></select></div>
    <div id="cepiInternalTutorField" class="field"><label for="cepiTutorMember">Usuário</label><select id="cepiTutorMember" required></select></div>
    <div id="cepiExternalTutorFields" class="hidden"><div class="field"><label for="cepiTutorName">Nome completo</label><input id="cepiTutorName" maxlength="160"></div><div class="field"><label for="cepiTutorEmail">E-mail (opcional)</label><input id="cepiTutorEmail" type="email" maxlength="320"></div><div class="hint">Este cadastro serve apenas como registro. A pessoa não receberá acesso nem notificação no sistema.</div></div>
    <div class="actions"><button class="btn secondary" type="button" data-cepi-close="cepiTutorModal">Cancelar</button><button class="btn primary" type="submit">Salvar tutor</button></div>
  </form></section>`;
  document.body.appendChild(tutorModal);

  const assignmentModal = document.createElement('div');
  assignmentModal.id = 'cepiAssignmentModal';
  assignmentModal.className = 'modal-bg cepi-modal hidden';
  assignmentModal.innerHTML = `<section class="modal"><div class="modal-head"><div><h3>Distribuir alunos</h3><div class="meta">Selecione um tutor e alunos de quaisquer turmas.</div></div><button class="close" type="button" data-cepi-close="cepiAssignmentModal">×</button></div><form id="cepiAssignmentForm" class="form">
    <div class="field"><label for="cepiAssignmentTutor">Tutor</label><select id="cepiAssignmentTutor" required></select></div>
    <div class="cepi-filter-grid"><div class="field"><label for="cepiAssignmentClass">Turma</label><select id="cepiAssignmentClass"><option value="">Todas as turmas</option></select></div><div class="field"><label for="cepiAssignmentName">Nome do aluno</label><input id="cepiAssignmentName" placeholder="Buscar em todas as turmas"></div></div>
    <div class="meta cepi-assignment-help">Você pode mudar de turma ou pesquisar sem perder os alunos selecionados.</div>
    <div class="cepi-selected-panel"><strong id="cepiSelectedCount" aria-live="polite">0 alunos selecionados</strong><div id="cepiSelectedStudents" class="cepi-selected-students"></div></div>
    <div class="field"><div class="cepi-picker-head"><strong>Alunos disponíveis</strong><span id="cepiAvailableCount" class="meta"></span></div><div id="cepiAssignmentStudents" class="cepi-student-picker" role="group" aria-label="Alunos disponíveis"></div><button id="cepiAssignmentMore" class="btn secondary cepi-picker-more hidden" type="button">Mostrar mais alunos</button></div>
    <div class="actions"><button class="btn secondary" type="button" data-cepi-close="cepiAssignmentModal">Cancelar</button><button id="cepiAssignmentSubmit" class="btn primary" type="submit" disabled>Distribuir alunos</button></div>
  </form></section>`;
  document.body.appendChild(assignmentModal);

  const reportModal = document.createElement('div');
  reportModal.id = 'cepiReportModal';
  reportModal.className = 'modal-bg cepi-modal hidden';
  reportModal.innerHTML = `<section class="modal small"><div class="modal-head"><div><h3>Relatório da Tutoria</h3><div class="meta">Ficha individual com atendimentos, perguntas e respostas.</div></div><button class="close" type="button" data-cepi-close="cepiReportModal">×</button></div><form id="cepiReportForm" class="form">
    <div class="field"><label for="cepiReportTutor">Tutor</label><select id="cepiReportTutor"><option value="">Todos os tutores</option></select></div>
    <div class="cepi-filter-grid"><div class="field"><label for="cepiReportName">Nome do aluno</label><input id="cepiReportName" placeholder="Buscar por nome"></div><div class="field"><label for="cepiReportClass">Turma</label><select id="cepiReportClass"><option value="">Todas as turmas</option></select></div></div>
    <div class="field"><label for="cepiReportStudent">Aluno tutorando</label><select id="cepiReportStudent" required></select></div>
    <div class="hint">O PDF contém o nome da escola, foto, nome, turma, o tutor responsável, datas dos atendimentos e as perguntas e respostas das fichas.</div>
    <div class="actions"><button class="btn secondary" type="button" data-cepi-close="cepiReportModal">Cancelar</button><button class="btn primary" type="submit">Gerar PDF</button></div>
  </form></section>`;
  document.body.appendChild(reportModal);

  const transferModal = document.createElement('div');
  transferModal.id = 'cepiTransferModal';
  transferModal.className = 'modal-bg cepi-modal hidden';
  transferModal.innerHTML = `<section class="modal small"><div class="modal-head"><div><h3>Trocar tutor</h3><div class="meta" id="cepiTransferStudentName"></div></div><button class="close" type="button" data-cepi-close="cepiTransferModal">×</button></div><form id="cepiTransferForm" class="form"><input id="cepiTransferAssignment" type="hidden"><div class="field"><label for="cepiTransferTutor">Novo tutor</label><select id="cepiTransferTutor" required></select></div><div class="actions"><button class="btn secondary" type="button" data-cepi-close="cepiTransferModal">Cancelar</button><button class="btn primary" type="submit">Confirmar troca</button></div></form></section>`;
  document.body.appendChild(transferModal);

  const formModal = document.createElement('div');
  formModal.id = 'cepiFormModal';
  formModal.className = 'modal-bg cepi-modal hidden';
  formModal.innerHTML = `<section class="modal cepi-form-dialog"><div class="modal-head"><div><span class="cepi-kicker">FICHA INDIVIDUAL</span><h3 id="cepiFormTitle">Novo atendimento</h3><div class="cepi-form-student"><strong id="cepiFormStudentName"></strong><span class="meta" id="cepiFormStudentClass"></span><div id="cepiFormStudentLabels" class="cepi-form-student-labels"></div></div></div><button class="close" type="button" data-cepi-close="cepiFormModal">×</button></div><form id="cepiAttendanceForm" class="form"><input id="cepiFormAssignment" type="hidden"><input id="cepiFormId" type="hidden"><div class="cepi-form-body">
    <div class="cepi-form-section"><h4>Identificação e projetos</h4><div class="cepi-filter-grid"><div class="field"><label for="cepiFormDate">Data do atendimento</label><input id="cepiFormDate" type="date" required></div><div class="field"><label>Turma</label><input id="cepiFormClass" readonly></div></div><div class="cepi-filter-grid"><div class="field"><label for="cepiScientific">Iniciação Científica (EF)</label><input id="cepiScientific"></div><div class="field"><label for="cepiLifeProject">Projeto de Vida (EM)</label><input id="cepiLifeProject"></div></div><h4>Projeto de Eletiva</h4><div class="cepi-project-terms"><div class="field"><label for="cepiElective1">1º semestre</label><input id="cepiElective1"></div><div class="field"><label for="cepiElective2">2º semestre</label><input id="cepiElective2"></div></div><h4>PJ</h4><div class="cepi-project-terms"><div class="field"><label for="cepiPj1">1º semestre</label><input id="cepiPj1"></div><div class="field"><label for="cepiPj2">2º semestre</label><input id="cepiPj2"></div></div></div>
    <div class="cepi-form-section"><h4>Desenvolvimento do estudante</h4><div class="field"><label>Competências trabalhadas</label><div class="cepi-competencies"><label><input type="checkbox" name="cepiCompetency" value="Pessoal — Aprender a ser"> Pessoal — Aprender a ser</label><label><input type="checkbox" name="cepiCompetency" value="Social-relacional — Aprender a conviver"> Social-relacional — Aprender a conviver</label><label><input type="checkbox" name="cepiCompetency" value="Cognitiva — Aprender a conhecer"> Cognitiva — Aprender a conhecer</label><label><input type="checkbox" name="cepiCompetency" value="Produtiva — Aprender a fazer"> Produtiva — Aprender a fazer</label></div></div><div class="field"><label for="cepiNarrative">Relato do atendimento</label><textarea id="cepiNarrative" required></textarea></div><div class="field"><label for="cepiAgreements">Orientações e combinados</label><textarea id="cepiAgreements" required></textarea></div></div>
    <div class="cepi-form-section"><h4>Dificuldades no desenvolvimento acadêmico</h4><div class="cepi-filter-grid"><div class="field"><label id="cepiSubjectLabel" for="cepiSubjectToggle">Componentes curriculares</label><button id="cepiSubjectToggle" class="cepi-subject-toggle" type="button" aria-labelledby="cepiSubjectLabel cepiSubjectSummary" aria-expanded="false" aria-controls="cepiSubjectOptions"><span id="cepiSubjectSummary">Selecione as disciplinas</span><span aria-hidden="true">⌄</span></button><div id="cepiSubjectOptions" class="cepi-subject-options hidden" role="group" aria-label="Componentes curriculares"></div></div><div class="field"><label for="cepiTerm">Bimestre</label><select id="cepiTerm"><option value="">Selecione</option><option>1º bimestre</option><option>2º bimestre</option><option>3º bimestre</option><option>4º bimestre</option></select></div></div><div class="field"><label for="cepiDifficulty">Dificuldade identificada</label><textarea id="cepiDifficulty"></textarea></div><div class="field"><label for="cepiDirections">Direcionamentos</label><textarea id="cepiDirections"></textarea></div></div>
    <div class="cepi-form-section"><h4>Ciência do tutorando</h4><label class="cepi-ack"><input id="cepiAcknowledged" type="checkbox"> O registro foi lido e discutido com o tutorando</label><div class="field"><label for="cepiAcknowledgedName">Nome do estudante</label><input id="cepiAcknowledgedName" readonly></div><div class="field"><label for="cepiInternalNotes">Observações internas do tutor <span class="meta">(não aparecem no PDF)</span></label><textarea id="cepiInternalNotes"></textarea></div></div>
    </div><div class="actions"><button id="saveCepiDraft" class="btn secondary" type="button">Salvar rascunho</button><button class="btn primary" type="submit">Concluir ficha</button></div></form></section>`;
  document.body.appendChild(formModal);

  const historyModal = document.createElement('div');
  historyModal.id = 'cepiHistoryModal';
  historyModal.className = 'modal-bg cepi-modal hidden';
  historyModal.innerHTML = `<section class="modal cepi-form-dialog"><div class="modal-head"><div><h3>Histórico de atendimentos</h3><div id="cepiHistoryStudent" class="meta"></div></div><button class="close" type="button" data-cepi-close="cepiHistoryModal">×</button></div><div id="cepiHistoryList" class="form"></div></section>`;
  document.body.appendChild(historyModal);

  const style = document.createElement('style');
  style.textContent = `
    #cepiNav{border:1px solid #7187b1;background:#243654;color:#fff;letter-spacing:.08em}#cepiNav:hover,#cepiNav:focus{background:#38527e}
    .cepi-modal{z-index:220}.cepi-dialog{width:min(1040px,100%)}.cepi-form-dialog{width:min(880px,100%)}.cepi-form-section{padding:16px;border:1px solid var(--line);border-radius:12px;background:#fbfcff;margin-bottom:14px}.cepi-form-section h4{margin:0 0 14px}.cepi-competencies{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cepi-competencies label,.cepi-ack{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid #dfe5ef;border-radius:9px;background:#fff;font-weight:650}.cepi-competencies input,.cepi-ack input{width:auto;min-height:0}.cepi-history-item{border:1px solid var(--line);border-radius:11px;padding:14px;margin-bottom:10px}.cepi-history-head{display:flex;justify-content:space-between;gap:10px}.cepi-history-body{margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}.cepi-history-body dl{display:grid;grid-template-columns:190px 1fr;gap:8px;margin:0}.cepi-history-body dt{font-weight:750}.cepi-history-body dd{margin:0;white-space:pre-wrap}.cepi-kicker{display:block;color:var(--blue);font-size:11px;font-weight:850;letter-spacing:.12em;margin-bottom:4px}.cepi-home{min-height:280px;display:grid;grid-template-columns:repeat(2,minmax(0,430px));align-content:start;gap:14px}.cepi-feature-card{width:100%;display:grid;grid-template-columns:58px 1fr auto;align-items:center;gap:16px;text-align:left;padding:22px;border:1px solid #d8e1f1;border-radius:16px;background:linear-gradient(145deg,#fff,#f4f7ff);color:var(--navy);box-shadow:0 10px 28px #173b8f12}.cepi-feature-card:hover{border-color:#8ca9ed;transform:translateY(-1px)}.cepi-feature-card b,.cepi-feature-card small{display:block}.cepi-feature-card b{font-size:18px}.cepi-feature-card small{color:var(--muted);margin-top:5px}.cepi-feature-icon{width:52px;height:52px;border-radius:14px;display:grid;place-items:center;background:#e8efff;color:#315dbb;font-size:27px}.cepi-toolbar{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:18px}.cepi-actions,.cepi-tutor-actions{display:flex;gap:8px;align-items:center}.cepi-filters{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.cepi-filter-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cepi-filters .field{margin-bottom:10px}.cepi-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}.cepi-summary article{padding:14px;border:1px solid var(--line);border-radius:10px;background:#f8faff}.cepi-summary b{display:block;font-size:23px;margin-top:5px}.cepi-assignment-list{display:grid;gap:14px}.cepi-tutor-group{border:1px solid var(--line);border-radius:12px;overflow:hidden}.cepi-tutor-head{padding:15px 17px;background:#f7f9fc;display:flex;align-items:center;justify-content:space-between;gap:12px}.cepi-tutor-head b,.cepi-tutor-head small{display:block}.cepi-tutor-head small{color:var(--muted);margin-top:3px}.cepi-students{padding:7px 17px}.cepi-student-row{display:grid;grid-template-columns:92px minmax(190px,1fr) minmax(260px,auto);gap:16px;align-items:start;padding:18px 0;border-bottom:1px solid #edf0f4}.cepi-student-row:last-child{border:0}.cepi-student-photo{width:84px;height:84px;border-radius:50%;background:#e8efff;display:grid;place-items:center;overflow:hidden;font-size:20px;font-weight:850;color:#315dbb}.cepi-student-photo img{width:100%;height:100%;object-fit:cover}.cepi-student-info b,.cepi-student-info small{display:block}.cepi-student-info b{font-size:16px}.cepi-student-info small{color:var(--muted);margin-top:3px}.cepi-student-labels,.cepi-student-status{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.cepi-student-labels span,.cepi-student-status span{padding:5px 8px;border-radius:8px;background:#f4f6fa;font-size:12px}.cepi-row-actions{display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end}.cepi-student-expanded{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:12px;border-radius:10px;background:#f8faff}.cepi-student-expanded section{padding:12px;background:#fff;border:1px solid var(--line);border-radius:9px}.cepi-student-expanded ul{margin:8px 0 0;padding-left:18px;color:#536178;font-size:12px;line-height:1.5}.cepi-student-select{min-height:230px;padding:8px}.cepi-empty{padding:34px;text-align:center;color:var(--muted)}.student-tutor-label{display:inline-flex;margin-top:5px;padding:4px 8px;border-radius:99px;background:#ede9fe;color:#5b21b6;font-size:11px;font-weight:750}
    .cepi-project-terms{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.cepi-form-student{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin-top:7px}.cepi-form-student>strong{font-size:18px;line-height:1.25;color:var(--navy)}.cepi-form-student-labels{display:flex;align-items:center;flex-wrap:wrap;gap:6px}.cepi-form-student-labels span{display:inline-flex;align-items:center;padding:4px 8px;border-radius:99px;background:#d1fae5;color:#047857;font-size:12px;font-weight:750}.cepi-student-labels .cepi-leadership-label{background:#d1fae5;color:#047857;font-weight:800}.student-tutor-detail-label{margin-left:7px;vertical-align:middle}
    .cepi-student-info small,.cepi-student-labels span:not(.cepi-leadership-label),.cepi-student-status span{font-weight:700}
    .cepi-row-actions .btn{border:1px solid transparent;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
    .cepi-row-actions [data-new-cepi-form]{background:var(--blue);color:#fff}
    .cepi-row-actions [data-cepi-history]{background:#e8efff;border-color:#c4d5ff;color:#234a9b}
    .cepi-row-actions [data-tutoring-details]{background:#eaf8f1;border-color:#b9e8d2;color:#08784b}
    .cepi-row-actions [data-transfer-assignment]{background:#ede9fe;border-color:#d8ccfc;color:#5b21b6}
    .cepi-row-actions [data-end-assignment]{background:#fff0ed;border-color:#f7cbc4;color:var(--danger)}
    .cepi-row-actions .btn:hover{filter:brightness(.94)}
    .cepi-row-actions .btn:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
    .cepi-student-expanded section{border-top:3px solid var(--blue)}
    .cepi-student-expanded section:nth-child(2){border-top-color:#08784b}
    .cepi-student-expanded section:nth-child(3){border-top-color:#5b21b6}
    .cepi-student-expanded section>b{display:block;margin-bottom:10px;color:var(--navy);font-size:15px;font-weight:800}
    .cepi-student-expanded ul{display:grid;gap:7px;margin:0;padding:0;list-style:none;color:#344054;font-size:12px;line-height:1.5;font-weight:700}
    .cepi-student-expanded li{padding:8px 10px;border-radius:7px;background:#f4f7ff;overflow-wrap:anywhere}
    .cepi-assignment-help{margin:-3px 0 12px}.cepi-selected-panel{padding:12px;border:1px solid #c4d5ff;border-radius:10px;background:#f4f7ff;margin-bottom:16px}.cepi-selected-panel>strong{display:block;color:var(--navy);font-size:14px}.cepi-selected-students{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px;max-height:120px;overflow:auto}.cepi-selected-students:empty{display:none}.cepi-selected-students .meta{margin:0}.cepi-selected-students button{padding:6px 9px;border:1px solid #c4d5ff;border-radius:8px;background:#fff;color:#234a9b;font-size:12px;font-weight:700;text-align:left}.cepi-selected-students button:hover{background:#e8efff}
    .cepi-picker-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:8px}.cepi-picker-head strong{font-size:14px}.cepi-student-picker{max-height:310px;overflow:auto;border:1px solid #d0d5dd;border-radius:9px;background:#fff}.cepi-student-picker .cepi-picker-option{display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:10px;margin:0;padding:9px 11px;border-bottom:1px solid #edf0f4;cursor:pointer;font-weight:650}.cepi-picker-option:last-child{border-bottom:0}.cepi-picker-option:hover,.cepi-picker-option.is-selected{background:#f4f7ff}.cepi-picker-option input{width:18px;height:18px;min-height:0;margin:0;accent-color:var(--blue)}.cepi-picker-option span{min-width:0;overflow-wrap:anywhere}.cepi-picker-option small{color:var(--muted);font-size:12px;white-space:nowrap}.cepi-picker-empty{padding:18px;color:var(--muted);font-size:13px}.cepi-picker-more{margin-top:8px;width:100%}#cepiAssignmentSubmit:disabled{opacity:.55;cursor:not-allowed}
    #cepiFormModal{padding:12px}
    #cepiFormModal .cepi-form-dialog{display:flex;flex-direction:column;width:min(940px,100%);height:min(800px,calc(100dvh - 24px));max-height:calc(100dvh - 24px);overflow:hidden;border-radius:20px;box-shadow:0 28px 80px #10182840}
    #cepiFormModal .modal-head{flex:none;align-items:flex-start;gap:18px;padding:22px 28px;background:linear-gradient(120deg,#f1f5ff 0%,#fff 68%);border-bottom:1px solid #dfe7f5}
    #cepiFormModal .modal-head h3{font-size:24px;letter-spacing:-.035em;line-height:1.15;color:#172b53}
    #cepiFormModal .cepi-kicker{margin-bottom:7px;color:#315dbb;font-size:11px;letter-spacing:.15em}
    #cepiFormModal .cepi-form-student{margin-top:11px;gap:8px}
    #cepiFormModal .cepi-form-student>strong{font-size:16px;font-weight:800}
    #cepiFormModal .cepi-form-student>.meta{margin:0;padding:5px 9px;border-radius:999px;background:#e6edff;color:#31549c;font-size:12px;font-weight:800}
    #cepiFormModal .close{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:10px;color:#52627d;font-size:24px;line-height:1}
    #cepiFormModal .close:hover,#cepiFormModal .close:focus-visible{background:#e5edfc;color:#193866}
    #cepiFormModal .form{display:flex;flex-direction:column;flex:1;min-height:0;padding:0;background:#f5f7fc}
    #cepiFormModal .cepi-form-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:22px 28px 6px;scrollbar-color:#b8c7e5 transparent}
    #cepiFormModal .cepi-form-section{--cepi-section-color:#4069bc;margin-bottom:16px;padding:23px 24px 20px;border:1px solid #e0e7f2;border-radius:16px;background:#fff;box-shadow:0 6px 20px #2848770a}
    #cepiFormModal .cepi-form-section:nth-of-type(2){--cepi-section-color:#087f77}
    #cepiFormModal .cepi-form-section:nth-of-type(3){--cepi-section-color:#7354bd}
    #cepiFormModal .cepi-form-section:nth-of-type(4){--cepi-section-color:#b46438}
    #cepiFormModal .cepi-form-section>h4:first-child{display:flex;align-items:center;gap:10px;margin:0 0 20px;color:#1b3157;font-size:17px;font-weight:800;letter-spacing:-.02em}
    #cepiFormModal .cepi-form-section>h4:first-child::before{content:"";width:5px;height:22px;flex:none;border-radius:99px;background:var(--cepi-section-color)}
    #cepiFormModal .cepi-form-section>h4:not(:first-child){margin:4px 0 12px;padding-top:15px;border-top:1px solid #edf0f5;color:#405573;font-size:14px;font-weight:800}
    #cepiFormModal .cepi-subject-toggle{width:100%;min-height:48px;padding:10px 12px;border:1px solid #cbd6e9;border-radius:10px;background:#fff;color:#253b62;display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;font:inherit}
    #cepiFormModal .cepi-subject-toggle:focus-visible{outline:2px solid #5579e9;outline-offset:2px}
    #cepiFormModal .cepi-subject-options{max-height:190px;overflow:auto;margin-top:5px;padding:6px;border:1px solid #cbd6e9;border-radius:10px;background:#fff;box-shadow:0 8px 22px #253b621a}
    #cepiFormModal .cepi-subject-options.hidden{display:none}
    #cepiFormModal .cepi-subject-options label{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:7px;font-size:13px;cursor:pointer}
    #cepiFormModal .cepi-subject-options label:hover{background:#f1f5ff}
    #cepiFormModal .cepi-subject-options input{width:auto;min-height:0;margin:0}
    #cepiFormModal .cepi-filter-grid,#cepiFormModal .cepi-project-terms{column-gap:16px}
    #cepiFormModal .field{margin-bottom:17px}
    #cepiFormModal .cepi-form-section>.field:last-child,#cepiFormModal .cepi-project-terms:last-child .field{margin-bottom:0}
    #cepiFormModal .field>label{margin-bottom:8px;color:#243a60;font-size:13px;font-weight:750}
    #cepiFormModal input:not([type="checkbox"]),#cepiFormModal select,#cepiFormModal textarea{border:1px solid #cfd9e8;border-radius:10px;background:#fbfcff;color:#172b53;transition:border-color .15s ease,box-shadow .15s ease,background-color .15s ease}
    #cepiFormModal input:not([type="checkbox"]):hover,#cepiFormModal select:hover,#cepiFormModal textarea:hover{border-color:#9fb4d7}
    #cepiFormModal input:not([type="checkbox"]):focus,#cepiFormModal select:focus,#cepiFormModal textarea:focus{border-color:#426dd3;background:#fff;box-shadow:0 0 0 4px #dfe8ff}
    #cepiFormModal input[readonly]{background:#f0f4fa;color:#52627d}
    #cepiFormModal textarea{min-height:118px;line-height:1.55}
    #cepiFormModal #cepiNarrative{min-height:150px}
    #cepiFormModal .cepi-competencies{gap:10px}
    #cepiFormModal .cepi-competencies label,#cepiFormModal .cepi-ack{margin:0;padding:12px 14px;border:1px solid #dbe4f0;border-radius:11px;background:#f9fbff;color:#243a60;font-size:13px;line-height:1.4;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
    #cepiFormModal .cepi-competencies label:hover,#cepiFormModal .cepi-ack:hover{border-color:#a8bde6;background:#f2f6ff}
    #cepiFormModal .cepi-competencies label:has(input:checked),#cepiFormModal .cepi-ack:has(input:checked){border-color:#87a5e9;background:#eaf1ff}
    #cepiFormModal .cepi-competencies input,#cepiFormModal .cepi-ack input{width:18px;height:18px;flex:none;margin:0;accent-color:#416dd2}
    #cepiFormModal .cepi-ack{margin-bottom:18px}
    #cepiFormModal .actions{flex:none;gap:10px;margin:0;padding:14px 28px;border-top:1px solid #dfe7f5;background:#fff;box-shadow:0 -8px 24px #172b530d}
    #cepiFormModal .actions .btn{min-height:46px;padding:11px 18px;border-radius:10px}
    #cepiFormModal .actions .primary{background:linear-gradient(115deg,#4269d7,#673de1);box-shadow:0 7px 16px #4269d72b}
    #cepiFormModal .actions .primary:hover{filter:brightness(.96)}
    @media(max-width:600px){#cepiFormModal{padding:6px}#cepiFormModal .cepi-form-dialog{height:calc(100dvh - 12px);max-height:calc(100dvh - 12px);border-radius:14px}#cepiFormModal .modal-head{padding:18px}#cepiFormModal .modal-head h3{font-size:21px}#cepiFormModal .cepi-form-body{padding:14px 14px 0}#cepiFormModal .cepi-form-section{padding:18px 16px}#cepiFormModal .actions{display:grid;grid-template-columns:1fr 1fr;padding:12px 14px}#cepiFormModal .actions .btn{width:100%;padding:10px 8px;font-size:13px}}
    @media(max-width:800px){.cepi-modal{padding:8px;align-items:start;overflow:auto}.cepi-dialog{max-height:calc(100dvh - 16px)}.cepi-home,.cepi-filters,.cepi-filter-grid,.cepi-competencies,.cepi-project-terms{grid-template-columns:1fr}.cepi-toolbar{align-items:stretch;flex-direction:column}.cepi-actions{display:grid;grid-template-columns:1fr 1fr}.cepi-summary{grid-template-columns:1fr}.cepi-student-row{grid-template-columns:76px 1fr}.cepi-student-photo{width:68px;height:68px;font-size:17px}.cepi-row-actions{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr}.cepi-row-actions .btn{width:100%}.cepi-tutor-head{align-items:flex-start;flex-direction:column}.cepi-tutor-actions{width:100%;flex-wrap:wrap}.cepi-student-expanded{grid-template-columns:1fr}.cepi-history-body dl{grid-template-columns:1fr}.cepi-history-body dd{margin-bottom:8px}}
  `;
  style.textContent += `
    #cepiModal .cepi-dialog{border:1px solid #dce5fa;border-radius:22px;box-shadow:0 28px 80px #101b3b45;overflow:auto}
    #cepiModal .cepi-dialog>.modal-head{position:relative;overflow:hidden;align-items:flex-start;padding:28px 32px 25px;border:0;background:linear-gradient(120deg,#172b52 0%,#3158c5 58%,#6840cf 100%);color:#fff}
    #cepiModal .cepi-dialog>.modal-head::after{content:"";position:absolute;width:230px;height:230px;right:80px;top:-155px;border-radius:50%;background:#ffffff15;pointer-events:none}
    #cepiModal .cepi-dialog>.modal-head h3{font-size:27px;letter-spacing:-.035em;line-height:1.1;margin:4px 0 7px}
    #cepiModal .cepi-kicker{color:#cfddff;font-size:11px;letter-spacing:.16em}
    #cepiModal .cepi-dialog>.modal-head .meta{color:#e5ebff;font-size:14px;line-height:1.45}
    #cepiModal .cepi-dialog>.modal-head .close{z-index:1;width:36px;height:36px;display:grid;place-items:center;border-radius:11px;background:#ffffff20;color:#fff;line-height:1;transition:background .18s ease,transform .18s ease}
    #cepiModal .cepi-dialog>.modal-head .close:hover{background:#ffffff35;transform:rotate(90deg)}
    #cepiModal .cepi-home{min-height:280px;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:24px 28px 30px;background:#f5f7fd}
    #cepiModal .cepi-feature-card{min-width:0;min-height:112px;grid-template-columns:54px minmax(0,1fr) 34px;gap:15px;padding:18px 19px;border:1px solid #ffffff3d;border-radius:17px;background:linear-gradient(125deg,#356ae6,#4c51d8);color:#fff;box-shadow:0 10px 23px #3158c526;transition:transform .18s ease,box-shadow .18s ease,filter .18s ease}
    #cepiModal .cepi-feature-card:nth-child(3n+2){background:linear-gradient(125deg,#5746ce,#7d39d3);box-shadow:0 10px 23px #643dcc26}
    #cepiModal .cepi-feature-card:nth-child(3n){background:linear-gradient(125deg,#234783,#3866be);box-shadow:0 10px 23px #23478330}
    #cepiModal .cepi-feature-card:hover{border-color:#ffffff9c;transform:translateY(-3px);filter:brightness(1.06);box-shadow:0 16px 30px #233a8738}
    #cepiModal .cepi-feature-card:focus-visible,#cepiModal .cepi-dialog>.modal-head .close:focus-visible{outline:3px solid #ffdc79;outline-offset:3px}
    #cepiModal .cepi-feature-card b{font-size:17px;line-height:1.25}
    #cepiModal .cepi-feature-card small{color:#eef2ff;font-size:13px;line-height:1.35;margin-top:5px}
    #cepiModal .cepi-feature-icon{width:52px;height:52px;border-radius:15px;background:#ffffff24;color:#fff;font-size:26px}
    #cepiModal .cepi-feature-card>strong{width:30px;height:30px;display:grid;place-items:center;border-radius:50%;background:#ffffff24;font-size:18px;font-weight:600}
    @media(max-width:800px){#cepiModal .cepi-home{grid-template-columns:1fr;padding:16px;gap:10px}#cepiModal .cepi-dialog>.modal-head{padding:24px 22px}#cepiModal .cepi-feature-card{min-height:98px;padding:15px}}
    #cepiModal #cepiManagementActions .btn{color:#fff;border:1px solid transparent;box-shadow:0 6px 16px #28466f23;transition:filter .16s ease,transform .16s ease,box-shadow .16s ease}
    #cepiModal #cepiManagementActions #newTutor{background:linear-gradient(115deg,#119466,#2dc77e);box-shadow:0 6px 16px #15986d36}
    #cepiModal #cepiManagementActions #newAssignment{background:linear-gradient(115deg,#4668e8,#8130dc);box-shadow:0 6px 16px #604cdb35}
    #cepiModal #cepiManagementActions #cepiChoiceManagerButton{background:linear-gradient(115deg,#f8d96b,#f3ae3a);color:#493308;border-color:#e8b547;box-shadow:0 6px 16px #d99d3133}
    #cepiModal #cepiManagementActions .btn:hover{filter:brightness(1.04);transform:translateY(-1px)}
    #cepiModal .cepi-tutor-actions .btn{border:1px solid transparent;box-shadow:0 5px 12px #28466f24;transition:filter .16s ease,transform .16s ease}
    #cepiModal .cepi-tutor-actions [data-toggle-tutor]{background:linear-gradient(115deg,#3975df,#4f50cf);color:#fff}
    #cepiModal .cepi-tutor-actions [data-edit-tutor]{background:linear-gradient(115deg,#ffe17a,#f2b63f);color:#392b0c}
    #cepiModal .cepi-tutor-actions [data-remove-tutor]{background:linear-gradient(115deg,#f26469,#d9364b);color:#fff}
    #cepiModal .cepi-tutor-actions .btn:hover{filter:brightness(1.06);transform:translateY(-1px)}
    #cepiModal .cepi-tutor-actions .btn:focus-visible{outline:3px solid #1e5cb6;outline-offset:2px}
    @media(max-width:600px){#cepiModal #cepiManagementActions{grid-template-columns:1fr}}
    @media(prefers-reduced-motion:reduce){#cepiModal .cepi-feature-card,#cepiModal .cepi-dialog>.modal-head .close,#cepiModal #cepiManagementActions .btn{transition:none}}
  `;
  document.head.appendChild(style);

  const closeModal = id => document.getElementById(id)?.classList.add('hidden');
  document.querySelectorAll('[data-cepi-close]').forEach(button => button.onclick = () => closeModal(button.dataset.cepiClose));
  [modal, tutorModal, assignmentModal, reportModal, transferModal, formModal, historyModal].forEach(item => item.onclick = event => { if (event.target === item) closeModal(item.id); });
  document.getElementById('closeCepi').onclick = () => closeModal('cepiModal');

  async function refreshAccess() {
    if (accessRefreshPromise) return accessRefreshPromise;
    accessRefreshPromise = (async () => {
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId) { access = { enabled:false, can_manage:false, tutor_id:null }; cepiNav.classList.add('hidden'); document.getElementById('cepiPrintListsCard')?.classList.add('hidden'); return; }
    const { data, error } = await db.rpc('get_cepi_access_context', { p_school_id:schoolId });
    if (error) { access = { enabled:false, can_manage:false, tutor_id:null }; cepiNav.classList.add('hidden'); document.getElementById('cepiPrintListsCard')?.classList.add('hidden'); return; }
    access = (Array.isArray(data) ? data[0] : data) || { enabled:false, can_manage:false, tutor_id:null };
    cepiNav.classList.toggle('hidden', access.enabled !== true);
    document.getElementById('cepiPrintListsCard')?.classList.toggle('hidden', access.enabled !== true || !['school_admin','coordinator'].includes(window.getActiveSchoolRole?.()));
    document.getElementById('cepiManagementActions').classList.toggle('hidden', access.can_manage !== true);
    if (access.enabled) await loadTutorLabels();
    else {
      tutorLabelsSchoolId = null;
      tutors = [];
      assignments = [];
      decorateMainStudentCards();
      closeModal('cepiModal');
    }
    })().finally(() => { accessRefreshPromise = null; });
    return accessRefreshPromise;
  }

  const startAccessPolling = () => {
    if (accessPollTimer) clearInterval(accessPollTimer);
    accessPollTimer = setInterval(() => {
      if (!document.hidden && !document.getElementById('app')?.classList.contains('hidden')) refreshAccess();
    }, 2500);
  };

  function showCepiHome() {
    document.getElementById('cepiTitle').textContent = 'CEPI';
    document.getElementById('cepiSubtitle').textContent = 'Funcionalidades específicas da escola de período integral.';
    document.getElementById('cepiHome').classList.remove('hidden');
    document.getElementById('cepiTutoring').classList.add('hidden');
  }

  async function loadTutorLabels() {
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId || !access.enabled) return;
    if (tutorLabelsSchoolId === schoolId) { decorateMainStudentCards(); return; }
    if (tutorLabelsLoadRequest?.schoolId === schoolId) return tutorLabelsLoadRequest.promise;
    const promise = (async () => {
      const [tutorResult, assignmentResult] = await Promise.all([
        db.from('cepi_tutors').select('id,display_name').eq('school_id', schoolId).eq('active', true).order('display_name'),
        db.from('cepi_tutor_students').select('id,tutor_id,student_id').eq('school_id', schoolId).eq('active', true).order('assigned_at')
      ]);
      if (tutorResult.error || assignmentResult.error || window.getActiveSchoolId?.() !== schoolId) return;
      tutors = tutorResult.data || [];
      assignments = assignmentResult.data || [];
      tutorLabelsSchoolId = schoolId;
      decorateMainStudentCards();
    })();
    tutorLabelsLoadRequest = { schoolId, promise };
    try { return await promise; }
    finally { if (tutorLabelsLoadRequest?.promise === promise) tutorLabelsLoadRequest = null; }
  }

  async function loadTutoring() {
    const schoolId = window.getActiveSchoolId?.();
    if (!schoolId || !access.enabled) return;
    const jobs = [
      db.from('cepi_tutors').select('*').eq('school_id', schoolId).eq('active', true).order('display_name'),
      db.from('cepi_tutor_students').select('*,students(full_name,class_name,class_id,has_report)').eq('school_id', schoolId).eq('active', true).order('assigned_at')
    ];
    if (access.can_manage) jobs.push(db.rpc('list_cepi_tutor_candidates', { p_school_id:schoolId }));
    const [tutorResult, assignmentResult, candidateResult] = await Promise.all(jobs);
    if (tutorResult.error || assignmentResult.error || candidateResult?.error) {
      toast('Não foi possível carregar a Tutoria agora.');
      return;
    }
    tutors = tutorResult.data || [];
    assignments = assignmentResult.data || [];
    tutorLabelsSchoolId = schoolId;
    candidates = candidateResult?.data || [];
    const studentIds = assignments.map(item => item.student_id);
    if (studentIds.length) {
      const { data:activityRows, error:activityError } = await db.rpc('get_cepi_tutored_student_activity', { p_school_id:schoolId, p_student_ids:studentIds });
      activityByStudent = activityError ? new Map() : new Map((activityRows || []).map(item => [item.student_id, item]));
    } else activityByStudent = new Map();
    renderTutoring();
    document.getElementById('cepiClassFilter').innerHTML = classOptionsHtml(assignments);
    decorateMainStudentCards();
  }

  const initials = name => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const normalizeSearch = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const studentSortName = value => normalizeSearch(value).replace(/^\d+\s*[.)ºª-]?\s*/, '');
  const compareStudentNames = (a,b) => studentSortName(a).localeCompare(studentSortName(b), 'pt-BR', { sensitivity:'base' });
  const distinctClasses = items => [...new Map(items.map(item => {
    const student = students.find(entry => entry.id === item.student_id);
    return [student?.classId || item.students?.class_id, student?.className || item.students?.class_name];
  }).filter(([id]) => id)).entries()].sort((a,b) => String(a[1]).localeCompare(String(b[1]), 'pt-BR', { numeric:true }));
  const classOptionsHtml = (items, firstLabel='Todas as turmas') => `<option value="">${firstLabel}</option>` + distinctClasses(items).map(([id,name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name || 'Sem turma')}</option>`).join('');
  const attendanceLabel = status => ({ frequent:'Frequente', absent:'Faltoso', active_search:'Busca ativa' }[status] || 'Sem frequência informada');
  function tutorStatusHtml(student, activity) {
    const uniform = window.uniformStateByStudent?.get(student?.id) || student || {};
    const uniformState = window.deriveUniformPendingState?.(uniform) || '';
    const materialPending = window.isUniformMaterialPending?.(uniform) || false;
    const attendance = activity?.attendance?.[0];
    const latestBook = activity?.livro_revisa?.[0];
    return [
      `Ocorrências: ${activity?.occurrences?.length || 0}`,
      `Frequência: ${attendance ? `${attendanceLabel(attendance.status)} · ${attendance.percentage}%` : 'sem informação'}`,
      `Uniforme: ${['uniform','both'].includes(uniformState) ? 'pendente' : 'recebido'}`,
      `Tênis: ${['shoes','both'].includes(uniformState) ? 'pendente' : 'recebido'}`,
      `Material: ${materialPending ? 'pendente' : 'recebido'}`,
      `Livro/Revisa: ${latestBook ? `${latestBook.status} · ${latestBook.bimester}º bim.` : 'sem informação'}`
    ].map(label => `<span>${escapeHtml(label)}</span>`).join('');
  }

  function decorateMainStudentCards() {
    const tutorByStudent = new Map(assignments.map(item => [item.student_id, tutors.find(tutor => tutor.id === item.tutor_id)?.display_name]).filter(([, name]) => name));
    document.querySelectorAll('#list .student').forEach(card => {
      const studentId = card.getAttribute('onclick')?.match(/showStudentDetails\('([^']+)'\)/)?.[1];
      const existing = card.querySelector('.student-tutor-label');
      const tutorName = tutorByStudent.get(studentId);
      if (!tutorName) { existing?.remove(); return; }
      if (existing?.textContent === `Tutor(a): ${tutorName}`) return;
      existing?.remove();
      const label = document.createElement('span');
      label.className = 'student-tutor-label';
      label.textContent = `Tutor(a): ${tutorName}`;
      card.querySelector('.name')?.parentElement?.appendChild(label);
    });
    decorateStudentDetails();
  }

  function decorateStudentDetails() {
    const detail = document.getElementById('studentDetails');
    const name = detail?.querySelector('.detail-head h3')?.textContent.trim();
    const classRow = [...(detail?.querySelectorAll('.detail-row') || [])].find(row => row.querySelector('b')?.textContent.trim() === 'Turma');
    const existing = classRow?.querySelector('.student-tutor-detail-label');
    if (!name || !classRow) { existing?.remove(); return; }
    const className = [...classRow.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())?.textContent.trim();
    const student = students.find(item => item.name === name && (!className || item.className === className));
    const assignment = assignments.find(item => item.student_id === student?.id);
    const tutorName = tutors.find(item => item.id === assignment?.tutor_id)?.display_name;
    if (!tutorName) { existing?.remove(); return; }
    const labelText = `Tutor(a): ${tutorName}`;
    const counselor = classRow.querySelector('.counselor-label');
    if (existing?.textContent === labelText) {
      if (counselor && counselor.nextElementSibling !== existing) counselor.insertAdjacentElement('afterend', existing);
      return;
    }
    existing?.remove();
    const label = document.createElement('span');
    label.className = 'representative-label student-tutor-label student-tutor-detail-label';
    label.textContent = labelText;
    counselor ? counselor.insertAdjacentElement('afterend', label) : classRow.appendChild(label);
  }

  function renderTutoring() {
    const target = document.getElementById('cepiAssignments');
    const activeTutorIds = new Set(assignments.map(item => item.tutor_id));
    const tutorQuery = normalizeSearch(document.getElementById('cepiTutorFilter').value);
    const studentQuery = normalizeSearch(document.getElementById('cepiStudentFilter').value);
    const classId = document.getElementById('cepiClassFilter').value;
    const filteredAssignments = assignments.filter(item => {
      const tutor = tutors.find(entry => entry.id === item.tutor_id);
      const student = students.find(entry => entry.id === item.student_id);
      return (!tutorQuery || normalizeSearch(tutor?.display_name).includes(tutorQuery))
        && (!studentQuery || normalizeSearch(student?.name || item.students?.full_name).includes(studentQuery))
        && (!classId || (student?.classId || item.students?.class_id) === classId);
    });
    const visibleTutors = tutors.filter(tutor => (!tutorQuery || normalizeSearch(tutor.display_name).includes(tutorQuery)) && (!studentQuery && !classId || filteredAssignments.some(item => item.tutor_id === tutor.id)));
    document.getElementById('cepiSummary').innerHTML = `<article><span class="meta">Tutores ativos</span><b>${tutors.length}</b></article><article><span class="meta">Alunos tutorandos</span><b>${assignments.length}</b></article><article><span class="meta">Turmas alcançadas</span><b>${new Set(assignments.map(item => item.students?.class_id).filter(Boolean)).size}</b></article>`;
    if (!tutors.length) {
      target.innerHTML = `<div class="cepi-empty">${access.can_manage ? 'Cadastre o primeiro tutor para começar a distribuição dos alunos.' : 'Nenhum aluno tutorando foi atribuído a você.'}</div>`;
      return;
    }
    target.innerHTML = visibleTutors.map(tutor => {
      const tutorAssignments = filteredAssignments.filter(item => item.tutor_id === tutor.id).sort((a,b) => {
        const studentA = students.find(entry => entry.id === a.student_id);
        const studentB = students.find(entry => entry.id === b.student_id);
        const leadershipA = window.studentHasTopPriorityObservation?.(studentA?.report ?? a.students?.has_report) === true;
        const leadershipB = window.studentHasTopPriorityObservation?.(studentB?.report ?? b.students?.has_report) === true;
        if (leadershipA !== leadershipB) return leadershipA ? -1 : 1;
        return compareStudentNames(studentA?.name || a.students?.full_name, studentB?.name || b.students?.full_name);
      });
      if (!access.can_manage && !activeTutorIds.has(tutor.id)) return '';
      const type = tutor.tutor_type === 'external' ? 'Sem acesso ao CARÔMETRO' : 'Usuário do CARÔMETRO';
      const rows = tutorAssignments.length ? tutorAssignments.map(item => {
        const student = students.find(entry => entry.id === item.student_id) || { id:item.student_id, name:item.students?.full_name, className:item.students?.class_name };
        const activity = activityByStudent.get(item.student_id) || {};
        const counselorNames = activity.counselors?.map(entry => entry.name).filter(Boolean) || window.counselorNamesForClass?.(student.classId || item.students?.class_id) || [];
        const photo = student.photoUrl ? `<img src="${escapeHtml(student.photoUrl)}" alt="">` : initials(student.name);
        const occurrences = activity.occurrences?.length ? activity.occurrences.map(entry => `<li><b>${escapeHtml(new Intl.DateTimeFormat('pt-BR', { timeZone:'UTC' }).format(new Date(`${entry.date}T00:00:00Z`)))}</b> — ${escapeHtml(entry.text)}</li>`).join('') : '<li>Nenhuma ocorrência registrada.</li>';
        const attendance = activity.attendance?.length ? activity.attendance.map(entry => `<li>${escapeHtml(entry.subject)} · ${escapeHtml(entry.term)} — ${escapeHtml(attendanceLabel(entry.status))} (${escapeHtml(entry.percentage)}%)</li>`).join('') : '<li>Sem histórico de frequência.</li>';
        const books = activity.livro_revisa?.length ? activity.livro_revisa.map(entry => `<li>${escapeHtml(entry.school_year)} · ${escapeHtml(entry.bimester)}º bimestre — ${escapeHtml(entry.status)}</li>`).join('') : '<li>Sem registros de Livro/Revisa.</li>';
        const observationSource = student.report ?? item.students?.has_report;
        const leadershipLabels = window.studentTopPriorityObservations?.(observationSource) || [];
        const otherLabels = (window.decodeObservationValues?.(observationSource) || []).filter(label => !leadershipLabels.includes(label));
        const observationBadges = leadershipLabels.map(label => `<span class="cepi-leadership-label">${escapeHtml(label)}</span>`).join('') + otherLabels.map(label => `<span>${escapeHtml(label)}</span>`).join('');
        return `<div class="cepi-student-row"><div class="cepi-student-photo">${photo}</div><div class="cepi-student-info"><b>${escapeHtml(student.name || 'Aluno')}</b><small>${escapeHtml(student.className || 'Turma não informada')}</small><div class="cepi-student-labels">${observationBadges}<span>Tutor(a): ${escapeHtml(tutor.display_name)}</span><span>Conselheiro(a): ${escapeHtml(counselorNames.join(' · ') || 'não definido')}</span></div><div class="cepi-student-status">${tutorStatusHtml(student, activity)}</div></div><div class="cepi-row-actions"><button class="btn primary" type="button" data-new-cepi-form="${escapeHtml(item.id)}">Nova ficha</button><button class="btn secondary" type="button" data-cepi-history="${escapeHtml(item.student_id)}">Histórico</button><button class="btn secondary" type="button" data-tutoring-details="${escapeHtml(item.student_id)}">Ver detalhes</button>${access.can_manage ? `<button class="btn secondary" type="button" data-transfer-assignment="${escapeHtml(item.id)}">Trocar tutor</button><button class="btn secondary" type="button" data-end-assignment="${escapeHtml(item.id)}">Encerrar vínculo</button>` : ''}</div><div class="cepi-student-expanded hidden" data-tutoring-panel="${escapeHtml(item.student_id)}"><section><b>Ocorrências</b><ul>${occurrences}</ul></section><section><b>Frequência</b><ul>${attendance}</ul></section><section><b>Livro/Revisa</b><ul>${books}</ul></section></div></div>`;
      }).join('') : '<div class="cepi-empty">Nenhum tutorando atribuído.</div>';
      const collapsed = !expandedTutorIds.has(tutor.id);
      return `<section class="cepi-tutor-group"><div class="cepi-tutor-head"><div><b>${escapeHtml(tutor.display_name)}</b><small>${escapeHtml(type)}${tutor.email ? ` · ${escapeHtml(tutor.email)}` : ''}</small></div><div class="cepi-tutor-actions"><span class="pill light">${tutorAssignments.length} tutorando(s)</span><button class="btn secondary" type="button" data-toggle-tutor="${escapeHtml(tutor.id)}" aria-expanded="${collapsed ? 'false' : 'true'}">${collapsed ? 'Expandir lista' : 'Retrair lista'}</button>${access.can_manage ? `<button class="btn secondary" type="button" data-edit-tutor="${escapeHtml(tutor.id)}">Editar</button><button class="btn secondary" type="button" data-remove-tutor="${escapeHtml(tutor.id)}">Remover</button>` : ''}</div></div><div class="cepi-students ${collapsed ? 'hidden' : ''}">${rows}</div></section>`;
    }).join('') || '<div class="cepi-empty">Nenhum resultado para os filtros informados.</div>';
    target.querySelectorAll('[data-end-assignment]').forEach(button => button.onclick = () => endAssignment(button.dataset.endAssignment));
    target.querySelectorAll('[data-transfer-assignment]').forEach(button => button.onclick = () => openTransferForm(button.dataset.transferAssignment));
    target.querySelectorAll('[data-edit-tutor]').forEach(button => button.onclick = () => openTutorForm(button.dataset.editTutor));
    target.querySelectorAll('[data-remove-tutor]').forEach(button => button.onclick = () => removeTutor(button.dataset.removeTutor));
    target.querySelectorAll('[data-toggle-tutor]').forEach(button => button.onclick = () => {
      const tutorId = button.dataset.toggleTutor;
      if (expandedTutorIds.has(tutorId)) expandedTutorIds.delete(tutorId); else expandedTutorIds.add(tutorId);
      renderTutoring();
    });
    target.querySelectorAll('[data-new-cepi-form]').forEach(button => button.onclick = () => openAttendanceForm(button.dataset.newCepiForm));
    target.querySelectorAll('[data-cepi-history]').forEach(button => button.onclick = () => openAttendanceHistory(button.dataset.cepiHistory));
    target.querySelectorAll('[data-tutoring-details]').forEach(button => button.onclick = () => {
      const panel = target.querySelector(`[data-tutoring-panel="${CSS.escape(button.dataset.tutoringDetails)}"]`);
      panel?.classList.toggle('hidden');
      button.textContent = panel?.classList.contains('hidden') ? 'Ver detalhes' : 'Ocultar detalhes';
    });
  }

  function openTutorForm(tutorId='') {
    const tutor = tutors.find(item => item.id === tutorId);
    document.getElementById('cepiTutorForm').reset();
    document.getElementById('cepiTutorId').value = tutor?.id || '';
    document.getElementById('cepiTutorModalTitle').textContent = tutor ? 'Editar tutor' : 'Cadastrar tutor';
    document.getElementById('cepiTutorMember').innerHTML = '<option value="">Selecione</option>' + candidates.map(item => `<option value="${escapeHtml(item.member_id)}">${escapeHtml(item.full_name || item.email)} — ${escapeHtml(roleLabel(item.role))}</option>`).join('');
    if (tutor) {
      document.getElementById('cepiTutorType').value = tutor.tutor_type;
      document.getElementById('cepiTutorType').disabled = true;
      document.getElementById('cepiTutorMember').value = tutor.member_id || '';
      document.getElementById('cepiTutorMember').disabled = tutor.tutor_type === 'internal';
      document.getElementById('cepiTutorName').value = tutor.display_name || '';
      document.getElementById('cepiTutorEmail').value = tutor.email || '';
    } else {
      document.getElementById('cepiTutorType').disabled = false;
      document.getElementById('cepiTutorMember').disabled = false;
    }
    syncTutorType();
    tutorModal.classList.remove('hidden');
  }

  function syncTutorType() {
    const internal = document.getElementById('cepiTutorType').value === 'internal';
    document.getElementById('cepiInternalTutorField').classList.toggle('hidden', !internal);
    document.getElementById('cepiExternalTutorFields').classList.toggle('hidden', internal);
    document.getElementById('cepiTutorMember').required = internal;
    document.getElementById('cepiTutorName').required = !internal;
  }

  document.getElementById('cepiTutorType').onchange = syncTutorType;
  document.getElementById('cepiTutorForm').onsubmit = async event => {
    event.preventDefault();
    const schoolId = window.getActiveSchoolId?.();
    const { data:{ user:signedInUser } } = await db.auth.getUser();
    const tutorId = document.getElementById('cepiTutorId').value;
    const type = document.getElementById('cepiTutorType').value;
    let row;
    if (type === 'internal') {
      const candidate = candidates.find(item => item.member_id === document.getElementById('cepiTutorMember').value);
      if (!candidate) { toast('Selecione um usuário válido.'); return; }
      row = { school_id:schoolId, member_id:candidate.member_id, tutor_type:'internal', display_name:candidate.full_name || candidate.email, email:candidate.email, created_by:signedInUser?.id };
    } else {
      row = { school_id:schoolId, member_id:null, tutor_type:'external', display_name:document.getElementById('cepiTutorName').value.trim(), email:document.getElementById('cepiTutorEmail').value.trim() || null, created_by:signedInUser?.id };
    }
    const { error } = tutorId
      ? await db.rpc('update_cepi_tutor', { p_school_id:schoolId, p_tutor_id:tutorId, p_display_name:row.display_name, p_email:row.email })
      : await db.from('cepi_tutors').insert(row);
    if (error) { toast(error.code === '23505' ? 'Este usuário já está cadastrado como tutor.' : error.message); return; }
    closeModal('cepiTutorModal'); toast(tutorId ? 'Tutor atualizado.' : 'Tutor cadastrado.'); await loadTutoring();
  };

  const selectedAssignmentStudentIds = new Set();
  let availableAssignmentStudents = [];
  let assignmentVisibleLimit = 100;
  let assignmentSubmitting = false;

  function updateAssignmentSelection() {
    const selected = [...selectedAssignmentStudentIds].map(id => availableAssignmentStudents.find(item => item.id === id)).filter(Boolean);
    document.getElementById('cepiSelectedCount').textContent = `${selected.length} aluno${selected.length === 1 ? '' : 's'} selecionado${selected.length === 1 ? '' : 's'}`;
    document.getElementById('cepiSelectedStudents').innerHTML = selected.length
      ? selected.map(item => `<button type="button" data-cepi-remove-student="${escapeHtml(item.id)}">${escapeHtml(item.name)} · ${escapeHtml(item.className || 'Sem turma')} ×</button>`).join('')
      : '<span class="meta">Clique nos alunos abaixo para adicioná-los.</span>';
    const submit = document.getElementById('cepiAssignmentSubmit');
    submit.disabled = assignmentSubmitting || !document.getElementById('cepiAssignmentTutor').value || !selected.length;
    submit.textContent = selected.length ? `Distribuir ${selected.length} aluno${selected.length === 1 ? '' : 's'}` : 'Distribuir alunos';
  }

  function renderAvailableAssignmentStudents() {
    const classId = document.getElementById('cepiAssignmentClass').value;
    const name = normalizeSearch(document.getElementById('cepiAssignmentName').value);
    const filtered = availableAssignmentStudents.filter(item => (!classId || item.classId === classId) && (!name || normalizeSearch(item.name).includes(name)));
    const visible = filtered.slice(0, assignmentVisibleLimit);
    document.getElementById('cepiAvailableCount').textContent = `${filtered.length} aluno${filtered.length === 1 ? '' : 's'} encontrado${filtered.length === 1 ? '' : 's'}`;
    document.getElementById('cepiAssignmentStudents').innerHTML = visible.length
      ? visible.map(item => `<label class="cepi-picker-option${selectedAssignmentStudentIds.has(item.id) ? ' is-selected' : ''}"><input type="checkbox" data-cepi-pick-student value="${escapeHtml(item.id)}" ${selectedAssignmentStudentIds.has(item.id) ? 'checked' : ''}><span>${escapeHtml(item.name)}</span><small>${escapeHtml(item.className || 'Sem turma')}</small></label>`).join('')
      : '<div class="cepi-picker-empty">Nenhum aluno disponível para este filtro.</div>';
    const more = document.getElementById('cepiAssignmentMore');
    more.classList.toggle('hidden', filtered.length <= visible.length);
    more.textContent = `Mostrar mais alunos (${filtered.length - visible.length} restantes)`;
    updateAssignmentSelection();
  }

  function openAssignmentForm() {
    const alreadyAssigned = new Set(assignments.map(item => item.student_id));
    availableAssignmentStudents = students.filter(item => !alreadyAssigned.has(item.id)).sort((a,b) => window.compareStudentsForList?.(a,b) ?? compareStudentNames(a.name, b.name));
    selectedAssignmentStudentIds.clear();
    assignmentVisibleLimit = 100;
    assignmentSubmitting = false;
    document.getElementById('cepiAssignmentTutor').innerHTML = '<option value="">Selecione</option>' + tutors.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.display_name)}</option>`).join('');
    document.getElementById('cepiAssignmentClass').innerHTML = '<option value="">Todas as turmas</option>' + [...new Map(availableAssignmentStudents.map(item => [item.classId, item.className]).filter(([id]) => id)).entries()].sort((a,b) => String(a[1]).localeCompare(String(b[1]), 'pt-BR', { numeric:true })).map(([id,name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name || 'Sem turma')}</option>`).join('');
    document.getElementById('cepiAssignmentName').value = '';
    document.getElementById('cepiAssignmentTutor').onchange = updateAssignmentSelection;
    document.getElementById('cepiAssignmentClass').onchange = () => {
      document.getElementById('cepiAssignmentName').value = '';
      assignmentVisibleLimit = 100;
      renderAvailableAssignmentStudents();
      document.getElementById('cepiAssignmentStudents').scrollTop = 0;
    };
    document.getElementById('cepiAssignmentName').oninput = () => {
      if (document.getElementById('cepiAssignmentName').value.trim()) document.getElementById('cepiAssignmentClass').value = '';
      assignmentVisibleLimit = 100;
      renderAvailableAssignmentStudents();
      document.getElementById('cepiAssignmentStudents').scrollTop = 0;
    };
    document.getElementById('cepiAssignmentName').onkeydown = event => { if (event.key === 'Enter') event.preventDefault(); };
    document.getElementById('cepiAssignmentStudents').onchange = event => {
      const input = event.target;
      if (!input.matches('input[data-cepi-pick-student]') || !availableAssignmentStudents.some(item => item.id === input.value)) return;
      if (input.checked) selectedAssignmentStudentIds.add(input.value);
      else selectedAssignmentStudentIds.delete(input.value);
      input.closest('.cepi-picker-option').classList.toggle('is-selected', input.checked);
      updateAssignmentSelection();
    };
    document.getElementById('cepiSelectedStudents').onclick = event => {
      const button = event.target.closest('button[data-cepi-remove-student]');
      if (!button) return;
      selectedAssignmentStudentIds.delete(button.dataset.cepiRemoveStudent);
      const visibleInput = [...document.querySelectorAll('#cepiAssignmentStudents input[data-cepi-pick-student]')].find(input => input.value === button.dataset.cepiRemoveStudent);
      if (visibleInput) { visibleInput.checked = false; visibleInput.closest('.cepi-picker-option').classList.remove('is-selected'); }
      updateAssignmentSelection();
    };
    document.getElementById('cepiAssignmentMore').onclick = () => {
      const picker = document.getElementById('cepiAssignmentStudents');
      const scrollTop = picker.scrollTop;
      assignmentVisibleLimit += 100;
      renderAvailableAssignmentStudents();
      picker.scrollTop = scrollTop;
    };
    renderAvailableAssignmentStudents();
    assignmentModal.classList.remove('hidden');
  }

  document.getElementById('cepiAssignmentForm').onsubmit = async event => {
    event.preventDefault();
    if (assignmentSubmitting) return;
    const tutorId = document.getElementById('cepiAssignmentTutor').value;
    const studentIds = [...selectedAssignmentStudentIds].filter(id => availableAssignmentStudents.some(item => item.id === id));
    if (!tutorId || !studentIds.length) { toast('Selecione o tutor e ao menos um aluno.'); return; }
    assignmentSubmitting = true;
    updateAssignmentSelection();
    const schoolId = window.getActiveSchoolId?.();
    const { data:{ user:signedInUser } } = await db.auth.getUser();
    const rows = studentIds.map(studentId => ({ school_id:schoolId, tutor_id:tutorId, student_id:studentId, assigned_by:signedInUser?.id }));
    const { error } = await db.from('cepi_tutor_students').insert(rows);
    if (error) { toast(error.code === '23505' ? 'Um dos alunos já possui tutor ativo.' : error.message); assignmentSubmitting = false; updateAssignmentSelection(); return; }
    closeModal('cepiAssignmentModal'); toast(`${studentIds.length} aluno(s) distribuído(s).`); await loadTutoring();
  };

  async function endAssignment(id) {
    if (!confirm('Encerrar este vínculo de tutoria? O histórico será preservado.')) return;
    const { data:{ user:signedInUser } } = await db.auth.getUser();
    const { error } = await db.from('cepi_tutor_students').update({ active:false, ended_at:new Date().toISOString(), ended_by:signedInUser?.id }).eq('id', id).eq('school_id', window.getActiveSchoolId?.());
    if (error) { toast(error.message); return; }
    toast('Vínculo encerrado.'); await loadTutoring();
  }

  function openTransferForm(assignmentId) {
    const assignment = assignments.find(item => item.id === assignmentId);
    const student = students.find(item => item.id === assignment?.student_id);
    if (!assignment) return;
    document.getElementById('cepiTransferAssignment').value = assignment.id;
    document.getElementById('cepiTransferStudentName').textContent = student?.name || assignment.students?.full_name || 'Aluno tutorando';
    document.getElementById('cepiTransferTutor').innerHTML = '<option value="">Selecione</option>' + tutors.filter(item => item.id !== assignment.tutor_id).map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.display_name)}</option>`).join('');
    transferModal.classList.remove('hidden');
  }

  document.getElementById('cepiTransferForm').onsubmit = async event => {
    event.preventDefault();
    const assignmentId = document.getElementById('cepiTransferAssignment').value;
    const tutorId = document.getElementById('cepiTransferTutor').value;
    if (!assignmentId || !tutorId) { toast('Selecione o novo tutor.'); return; }
    const { error } = await db.rpc('transfer_cepi_student', { p_school_id:window.getActiveSchoolId?.(), p_assignment_id:assignmentId, p_new_tutor_id:tutorId });
    if (error) { toast(error.message); return; }
    closeModal('cepiTransferModal'); toast('Tutor do aluno alterado.'); await loadTutoring();
  };

  async function removeTutor(tutorId) {
    const tutor = tutors.find(item => item.id === tutorId);
    if (!tutor || !confirm(`Remover ${tutor.display_name} da Tutoria? Os vínculos ativos serão encerrados e o histórico será preservado.`)) return;
    const { error } = await db.rpc('deactivate_cepi_tutor', { p_school_id:window.getActiveSchoolId?.(), p_tutor_id:tutorId });
    if (error) { toast(error.message); return; }
    toast('Tutor removido. Histórico preservado.'); await loadTutoring();
  }

  const attendanceSchema = [
    { id:'scientific_initiation', label:'Iniciação Científica (EF)' },
    { id:'life_project', label:'Projeto de Vida (EM)' },
    { id:'elective_1', label:'Projeto de Eletiva — 1º semestre' },
    { id:'elective_2', label:'Projeto de Eletiva — 2º semestre' },
    { id:'pj_1', label:'PJ — 1º semestre' },
    { id:'pj_2', label:'PJ — 2º semestre' },
    { id:'competencies', label:'Competências trabalhadas' },
    { id:'narrative', label:'Relato do atendimento' },
    { id:'agreements', label:'Orientações e combinados' },
    { id:'subject', label:'Componentes curriculares' },
    { id:'term', label:'Bimestre' },
    { id:'difficulty', label:'Dificuldade identificada' },
    { id:'directions', label:'Direcionamentos' },
    { id:'acknowledged', label:'Ciência do tutorando' },
    { id:'acknowledged_name', label:'Nome do estudante' },
    { id:'internal_notes', label:'Observações internas do tutor', include_in_report:false }
  ];

  const formFieldMap = {
    scientific_initiation:'cepiScientific', life_project:'cepiLifeProject', elective_1:'cepiElective1', elective_2:'cepiElective2',
    pj_1:'cepiPj1', pj_2:'cepiPj2', narrative:'cepiNarrative', agreements:'cepiAgreements',
    term:'cepiTerm', difficulty:'cepiDifficulty', directions:'cepiDirections', acknowledged_name:'cepiAcknowledgedName', internal_notes:'cepiInternalNotes'
  };

  function subjectValues(value) {
    return Array.isArray(value) ? value.map(item => String(item || '').trim()).filter(Boolean) : String(value || '').split(',').map(item => item.trim()).filter(Boolean);
  }
  function renderSubjectOptions(saved=[]) {
    const subjects = new Set(saved);
    for (const stage of ['fundamental_ii','medio']) for (let block=1; block<=6; block++) {
      for (const entry of window.CepiBlocks?.plan(stage,block) || []) subjects.add(entry.subject);
    }
    const target = document.getElementById('cepiSubjectOptions');
    target.innerHTML = [...subjects].sort((a,b) => a.localeCompare(b,'pt-BR')).map(subject => `<label><input type="checkbox" name="cepiSubject" value="${escapeHtml(subject)}">${escapeHtml(subject)}</label>`).join('');
    target.querySelectorAll('input').forEach(input => { input.checked = saved.includes(input.value); });
    updateSubjectSummary();
  }
  function updateSubjectSummary() {
    const selected = [...document.querySelectorAll('[name="cepiSubject"]:checked')].map(input => input.value);
    document.getElementById('cepiSubjectSummary').textContent = selected.length ? selected.join(', ') : 'Selecione as disciplinas';
  }
  document.getElementById('cepiSubjectToggle').onclick = () => {
    const options = document.getElementById('cepiSubjectOptions');
    const expanded = options.classList.toggle('hidden') === false;
    document.getElementById('cepiSubjectToggle').setAttribute('aria-expanded',String(expanded));
  };
  document.getElementById('cepiSubjectOptions').onchange = updateSubjectSummary;

  function fillAttendanceAnswers(answers={}) {
    Object.entries(formFieldMap).forEach(([key,id]) => { document.getElementById(id).value = answers[key] || ''; });
    renderSubjectOptions(subjectValues(answers.subject));
    document.querySelectorAll('[name="cepiCompetency"]').forEach(input => { input.checked = (answers.competencies || []).includes(input.value); });
    document.getElementById('cepiAcknowledged').checked = answers.acknowledged === true || answers.acknowledged === 'Sim';
  }

  function collectAttendanceAnswers() {
    const answers = {};
    Object.entries(formFieldMap).forEach(([key,id]) => { answers[key] = document.getElementById(id).value.trim(); });
    answers.subject = [...document.querySelectorAll('[name="cepiSubject"]:checked')].map(input => input.value);
    answers.competencies = [...document.querySelectorAll('[name="cepiCompetency"]:checked')].map(input => input.value);
    answers.acknowledged = document.getElementById('cepiAcknowledged').checked ? 'Sim' : 'Não';
    return answers;
  }

  async function openAttendanceForm(assignmentId, existingForm=null) {
    const assignment = assignments.find(item => item.id === assignmentId);
    const student = students.find(item => item.id === assignment?.student_id);
    if (!assignment || !student) { toast('Vínculo de tutoria não encontrado.'); return; }
    document.getElementById('cepiAttendanceForm').reset();
    document.getElementById('cepiSubjectOptions').classList.add('hidden');
    document.getElementById('cepiSubjectToggle').setAttribute('aria-expanded','false');
    document.getElementById('cepiFormAssignment').value = assignment.id;
    document.getElementById('cepiFormId').value = existingForm?.id || '';
    document.getElementById('cepiFormTitle').textContent = existingForm ? 'Editar rascunho' : 'Novo atendimento';
    document.getElementById('cepiFormStudentName').textContent = student.name;
    document.getElementById('cepiFormStudentClass').textContent = student.className || 'Turma não informada';
    const labels = window.studentPinnedLabels?.(student) || [];
    document.getElementById('cepiFormStudentLabels').innerHTML = labels.map(label => `<span>${escapeHtml(label)}</span>`).join('');
    document.getElementById('cepiFormClass').value = student.className || '';
    document.getElementById('cepiFormDate').value = existingForm?.reference_date || new Date().toISOString().slice(0,10);
    document.getElementById('cepiAcknowledgedName').value = student.name;
    if (existingForm) fillAttendanceAnswers(existingForm.answers || {});
    else {
      const { data:lastForms } = await db.from('cepi_tutoring_forms').select('answers').eq('school_id', window.getActiveSchoolId?.()).eq('student_id', student.id).order('reference_date', { ascending:false }).limit(1);
      const previous = lastForms?.[0]?.answers || {};
      fillAttendanceAnswers({ scientific_initiation:previous.scientific_initiation, life_project:previous.life_project, elective_1:previous.elective_1, elective_2:previous.elective_2, pj_1:previous.pj_1, pj_2:previous.pj_2, acknowledged_name:student.name });
    }
    formModal.classList.remove('hidden');
  }

  async function saveAttendanceForm(status) {
    const assignment = assignments.find(item => item.id === document.getElementById('cepiFormAssignment').value);
    if (!assignment) { toast('Vínculo de tutoria não encontrado.'); return; }
    const answers = collectAttendanceAnswers();
    if (status === 'completed' && (!answers.competencies.length || !answers.narrative || !answers.agreements)) { toast('Informe competência, relato e orientações antes de concluir.'); return; }
    if (status === 'completed' && answers.acknowledged !== 'Sim') { toast('Confirme que a ficha foi lida com o tutorando.'); return; }
    const { data:{ user:signedInUser } } = await db.auth.getUser();
    const formId = document.getElementById('cepiFormId').value;
    const row = { school_id:window.getActiveSchoolId?.(), assignment_id:assignment.id, tutor_id:assignment.tutor_id, student_id:assignment.student_id, reference_date:document.getElementById('cepiFormDate').value, form_schema:attendanceSchema, answers, status, created_by:signedInUser?.id };
    const result = formId ? await db.from('cepi_tutoring_forms').update(row).eq('id', formId).eq('status', 'draft') : await db.from('cepi_tutoring_forms').insert(row);
    if (result.error) { toast(result.error.message); return; }
    closeModal('cepiFormModal'); toast(status === 'completed' ? 'Ficha concluída.' : 'Rascunho salvo.');
  }

  document.getElementById('saveCepiDraft').onclick = () => saveAttendanceForm('draft');
  document.getElementById('cepiAttendanceForm').onsubmit = event => { event.preventDefault(); saveAttendanceForm('completed'); };

  async function openAttendanceHistory(studentId) {
    const student = students.find(item => item.id === studentId);
    const target = document.getElementById('cepiHistoryList');
    document.getElementById('cepiHistoryStudent').textContent = student?.name || 'Aluno tutorando';
    target.innerHTML = '<div class="meta">Carregando atendimentos...</div>';
    historyModal.classList.remove('hidden');
    const { data:forms, error } = await db.from('cepi_tutoring_forms').select('id,assignment_id,reference_date,form_schema,answers,status,created_at,completed_at').eq('school_id', window.getActiveSchoolId?.()).eq('student_id', studentId).order('reference_date', { ascending:false });
    if (error) { target.innerHTML = '<div class="error">Não foi possível carregar o histórico.</div>'; return; }
    if (!forms?.length) { target.innerHTML = '<div class="cepi-empty">Nenhum atendimento registrado.</div>'; return; }
    target.innerHTML = forms.map(form => {
      const date = new Intl.DateTimeFormat('pt-BR', { timeZone:'UTC' }).format(new Date(`${form.reference_date}T00:00:00Z`));
      const competencies = Array.isArray(form.answers?.competencies) ? form.answers.competencies.join(' · ') : 'Competência não informada';
      const details = (form.form_schema || []).filter(question => question.include_in_report !== false && !['scientific_initiation','life_project','elective_1','elective_2','elective_3','elective_4','pj_1','pj_2','pj_3','pj_4'].includes(question.id)).map(question => `<dt>${escapeHtml(question.label)}</dt><dd>${escapeHtml(Array.isArray(form.answers?.[question.id]) ? form.answers[question.id].join(', ') : (form.answers?.[question.id] || 'Não informado'))}</dd>`).join('');
      return `<article class="cepi-history-item"><div class="cepi-history-head"><div><b>${escapeHtml(date)}</b><div class="meta">${escapeHtml(competencies)}</div></div><div><span class="pill ${form.status === 'completed' ? 'light' : ''}">${form.status === 'completed' ? 'Concluída' : 'Rascunho'}</span>${form.status === 'draft' ? ` <button class="btn secondary" type="button" data-edit-cepi-form="${escapeHtml(form.id)}">Editar</button>` : ''}</div></div><div class="cepi-history-body"><dl>${details}</dl></div></article>`;
    }).join('');
    target.querySelectorAll('[data-edit-cepi-form]').forEach(button => button.onclick = () => {
      const form = forms.find(item => item.id === button.dataset.editCepiForm);
      closeModal('cepiHistoryModal'); openAttendanceForm(form.assignment_id, form);
    });
  }

  async function imageAsDataUrl(url) {
    if (!url) return null;
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const blob = await response.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch { return null; }
  }

  function openReportForm() {
    document.getElementById('cepiReportTutor').innerHTML = '<option value="">Todos os tutores</option>' + tutors.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.display_name)}</option>`).join('');
    document.getElementById('cepiReportClass').innerHTML = classOptionsHtml(assignments);
    document.getElementById('cepiReportName').value = '';
    renderReportStudents();
    reportModal.classList.remove('hidden');
  }

  function renderReportStudents() {
    const tutorId = document.getElementById('cepiReportTutor').value;
    const classId = document.getElementById('cepiReportClass').value;
    const name = normalizeSearch(document.getElementById('cepiReportName').value);
    const filtered = assignments.filter(item => {
      const student = students.find(entry => entry.id === item.student_id);
      return (!tutorId || item.tutor_id === tutorId) && (!classId || (student?.classId || item.students?.class_id) === classId) && (!name || normalizeSearch(student?.name || item.students?.full_name).includes(name));
    }).sort((a,b) => {
      const studentA = students.find(entry => entry.id === a.student_id);
      const studentB = students.find(entry => entry.id === b.student_id);
      const priorityA = window.studentHasTopPriorityObservation?.(studentA?.report ?? a.students?.has_report) === true;
      const priorityB = window.studentHasTopPriorityObservation?.(studentB?.report ?? b.students?.has_report) === true;
      if (priorityA !== priorityB) return priorityA ? -1 : 1;
      return compareStudentNames(studentA?.name || a.students?.full_name, studentB?.name || b.students?.full_name);
    });
    document.getElementById('cepiReportStudent').innerHTML = '<option value="">Selecione</option>' + filtered.map(item => {
      const student = students.find(entry => entry.id === item.student_id);
      const tutor = tutors.find(entry => entry.id === item.tutor_id);
      return `<option value="${escapeHtml(item.student_id)}">${escapeHtml(student?.name || item.students?.full_name || 'Aluno')} — ${escapeHtml(student?.className || item.students?.class_name || 'Sem turma')}${access.can_manage ? ` — ${escapeHtml(tutor?.display_name || 'Tutor')}` : ''}</option>`;
    }).join('');
  }

  document.getElementById('cepiReportTutor').onchange = renderReportStudents;
  document.getElementById('cepiReportClass').onchange = renderReportStudents;
  document.getElementById('cepiReportName').oninput = renderReportStudents;

  document.getElementById('cepiReportForm').onsubmit = async event => {
    event.preventDefault();
    if (!window.jspdf?.jsPDF) { toast('Não foi possível carregar o gerador de PDF.'); return; }
    const schoolId = window.getActiveSchoolId?.();
    const membership = window.getActiveSchoolMembership?.();
    const schoolName = membership?.school_id === schoolId ? String(membership.schools?.name || membership.name || '').trim() : '';
    if (!schoolId || !schoolName) { toast('Não foi possível identificar o nome da escola ativa.'); return; }
    const branding = await window.CarometroPrintBranding?.load(db,schoolId);
    const studentId = document.getElementById('cepiReportStudent').value;
    const assignment = assignments.find(item => item.student_id === studentId);
    const student = students.find(item => item.id === studentId);
    if (!assignment || !student) { toast('Selecione um aluno tutorando válido.'); return; }
    const { data:forms, error } = await db.from('cepi_tutoring_forms').select('reference_date,tutor_id,form_schema,answers,status').eq('school_id', schoolId).eq('student_id', studentId).order('reference_date');
    if (error) { toast('Não foi possível carregar as fichas deste aluno.'); return; }
    if (window.getActiveSchoolId?.() !== schoolId) { toast('A escola ativa mudou. Abra o relatório novamente.'); return; }
    if (!forms?.length) { toast('Este aluno ainda não possui ficha de atendimento preenchida.'); return; }
    const tutorIds = [...new Set(forms.map(form => form.tutor_id).filter(Boolean))];
    if (forms.some(form => !form.tutor_id)) { toast('Uma ficha não tem tutor responsável identificado.'); return; }
    const { data:reportTutors, error:tutorError } = await db.from('cepi_tutors').select('id,display_name').eq('school_id', schoolId).in('id', tutorIds);
    if (tutorError || window.getActiveSchoolId?.() !== schoolId) { toast('Não foi possível identificar os tutores destes atendimentos.'); return; }
    const tutorNameById = new Map((reportTutors || []).map(tutor => [tutor.id, String(tutor.display_name || '').trim()]));
    if (forms.some(form => !tutorNameById.get(form.tutor_id))) { toast('Não foi possível identificar o tutor de uma das fichas.'); return; }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit:'mm', format:'a4' });
    const margin = 17;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const contentWidth = pageWidth - margin * 2;
    const navy = [24, 43, 78];
    const muted = [86, 101, 125];
    const line = [222, 229, 240];
    const accent = [76, 79, 220];
    const bottom = pageHeight - 14;
    let y = 0;
    let pageNumber = 0;
    let currentDate = '';
    let currentTutorName = '';
    const setColor = color => doc.setTextColor(...color);
    const addPage = () => {
      if (pageNumber) doc.addPage();
      pageNumber += 1;
      doc.setFillColor(...accent); doc.rect(0, 0, pageWidth, 3, 'F');
      y = window.CarometroPrintBranding.drawPdfHeader(doc,branding,{pageWidth,left:margin,right:margin,top:8,logoWidth:26,logoHeight:22,fallbackSchoolName:schoolName,title:'Ficha individual de atendimento de tutoria'});
      if (pageNumber > 1) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); setColor(muted);
        const context = [student.name, currentDate ? `Atendimento em ${currentDate}` : '', currentTutorName ? `Tutor(a): ${currentTutorName}` : ''].filter(Boolean).join('  •  ');
        const contextLines = doc.splitTextToSize(context, contentWidth);
        doc.text(contextLines, margin, y - 1);
        y += 2 + contextLines.length * 4;
      }
    };
    const ensureSpace = height => { if (y + height > bottom) addPage(); };
    const card = (x, top, width, height) => {
      doc.setFillColor(248, 250, 254); doc.setDrawColor(...line);
      doc.roundedRect(x, top, width, height, 1.6, 1.6, 'FD');
    };
    const field = (label, answer, x, width) => {
      const value = Array.isArray(answer) ? answer.join(', ') : String(answer ?? '').trim();
      const displayValue = value || 'Não informado';
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.3);
      const lines = doc.splitTextToSize(displayValue, width - 9);
      const maxLines = Math.max(1, Math.floor((bottom - 65) / 4.1));
      let offset = 0;
      do {
        const chunk = lines.slice(offset, offset + maxLines);
        const height = Math.max(14.5, 10 + chunk.length * 4.1);
        ensureSpace(height + 1.5);
        card(x, y, width, height);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.3); setColor(muted);
        doc.text(offset ? `${label} (continuação)` : label, x + 4.5, y + 5.1);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.3); setColor(navy);
        doc.text(chunk, x + 4.5, y + 10.3);
        y += height + 1.5;
        offset += chunk.length;
      } while (offset < lines.length);
    };
    const pair = (first, second) => {
      const gap = 3;
      const width = (contentWidth - gap) / 2;
      const heightFor = item => {
        if (!item) return 0;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.3);
        const value = Array.isArray(item.answer) ? item.answer.join(', ') : String(item.answer ?? '').trim();
        return Math.max(14.5, 10 + doc.splitTextToSize(value || 'Não informado', width - 9).length * 4.1);
      };
      const height = Math.max(heightFor(first), heightFor(second));
      if (height > bottom - 40) { field(first.label, first.answer, margin, contentWidth); if (second) field(second.label, second.answer, margin, contentWidth); return; }
      ensureSpace(height + 1.5);
      [first, second].forEach((item, index) => {
        if (!item) return;
        const x = margin + index * (width + gap);
        card(x, y, width, height);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.3); setColor(muted);
        doc.text(item.label, x + 4.5, y + 5.1);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.3); setColor(navy);
        const value = Array.isArray(item.answer) ? item.answer.join(', ') : String(item.answer ?? '').trim();
        doc.text(doc.splitTextToSize(value || 'Não informado', width - 9), x + 4.5, y + 10.3);
      });
      y += height + 1.5;
    };
    const section = title => {
      ensureSpace(25);
      y += 1.5;
      doc.setFillColor(...accent); doc.roundedRect(margin, y - 2.2, 1.5, 6, 0.7, 0.7, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); setColor(navy);
      doc.text(title, margin + 4.5, y + 2.1);
      y += 7;
    };
    addPage();
    const photoData = await imageAsDataUrl(student.photoUrl);
    const studentCardHeight = photoData ? 26 : 20;
    card(margin, y, contentWidth, studentCardHeight);
    if (photoData) { try { doc.addImage(photoData, String(photoData).startsWith('data:image/png') ? 'PNG' : 'JPEG', margin + 2, y + 2, 22, 22); } catch {} }
    const textX = photoData ? margin + 28 : margin + 5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); setColor(navy);
    const studentLines = doc.splitTextToSize(String(student.name || 'Aluno'), pageWidth - margin - textX - 6);
    doc.text(studentLines.slice(0, 2), textX, y + (photoData ? 8 : 6.5));
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.3); setColor(muted);
    doc.text(`Turma: ${student.className || 'Não informada'}`, textX, y + (photoData ? 20 : 16));
    y += studentCardHeight + 5;

    const groups = [
      { title:'Identificação e projetos', ids:['scientific_initiation','life_project','elective_1','elective_2','pj_1','pj_2'], pairedFields:6 },
      { title:'Desenvolvimento do estudante', ids:['competencies','narrative','agreements'] },
      { title:'Dificuldades no desenvolvimento acadêmico', ids:['subject','term','difficulty','directions'], pairedFields:2 },
      { title:'Ciência do tutorando', ids:['acknowledged','acknowledged_name'], pairedFields:2 }
    ];
    forms.forEach(form => {
      const date = form.reference_date ? new Intl.DateTimeFormat('pt-BR', { timeZone:'UTC' }).format(new Date(`${form.reference_date}T00:00:00Z`)) : 'Data não informada';
      currentDate = date;
      currentTutorName = tutorNameById.get(form.tutor_id);
      const dateLabel = `Atendimento em ${date}`;
      const tutorLabel = `Tutor(a) responsável: ${currentTutorName}`;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
      const dateWidth = doc.getTextWidth(dateLabel);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.7);
      const tutorOnSameLine = dateWidth + doc.getTextWidth(tutorLabel) <= contentWidth - 14;
      const tutorLines = tutorOnSameLine ? [tutorLabel] : doc.splitTextToSize(tutorLabel, contentWidth - 9);
      const attendanceHeight = tutorOnSameLine ? 9 : 9 + tutorLines.length * 4.2;
      ensureSpace(attendanceHeight + 3);
      doc.setFillColor(237, 241, 255); doc.roundedRect(margin, y, contentWidth, attendanceHeight, 1.6, 1.6, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); setColor(navy);
      doc.text(dateLabel, margin + 4.5, y + 5.7);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.7); setColor(muted);
      if (tutorOnSameLine) doc.text(tutorLabel, pageWidth - margin - 4.5, y + 5.7, { align:'right' });
      else doc.text(tutorLines, margin + 4.5, y + 10.2);
      y += attendanceHeight + 3;
      const schema = Array.isArray(form.form_schema) ? form.form_schema : [];
      const answers = form.answers && typeof form.answers === 'object' ? form.answers : {};
      const questions = (schema.length ? schema : Object.keys(answers).map(key => ({ id:key, label:key })))
        .filter(question => question.include_in_report !== false && question.id !== 'internal_notes')
        .map((question, index) => ({ id:String(question.id ?? question.key ?? index), label:String(question.label || question.question || question.id || question.key || ''), answer:answers[String(question.id ?? question.key ?? index)] }));
      const used = new Set();
      groups.forEach(group => {
        const items = group.ids.map(id => questions.find(question => question.id === id)).filter(Boolean);
        if (!items.length) return;
        section(group.title);
        items.forEach(item => used.add(item.id));
        const paired = items.slice(0, group.pairedFields || 0);
        for (let index = 0; index < paired.length; index += 2) pair(paired[index], paired[index + 1]);
        items.slice(paired.length).forEach(item => field(item.label, item.answer, margin, contentWidth));
      });
      const other = questions.filter(question => !used.has(question.id));
      if (other.length) { section('Outras informações'); other.forEach(item => field(item.label, item.answer, margin, contentWidth)); }
      if (!questions.length) { section('Atendimento'); field('Ficha', 'Sem perguntas registradas.', margin, contentWidth); }
      y += 3;
    });
    const safeName = String(student.name || 'aluno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    doc.save(`tutoria-${safeName || 'aluno'}.pdf`);
    closeModal('cepiReportModal');
    toast('Relatório da Tutoria gerado.');
  };

  cepiNav.onclick = () => { showCepiHome(); modal.classList.remove('hidden'); };
  document.getElementById('backToCepi').onclick = showCepiHome;
  document.getElementById('openTutoring').onclick = async () => {
    expandedTutorIds.clear();
    document.getElementById('cepiTitle').textContent = 'Tutoria';
    document.getElementById('cepiSubtitle').textContent = 'Tutores e tutorandos, inclusive entre turmas diferentes.';
    document.getElementById('cepiHome').classList.add('hidden');
    document.getElementById('cepiTutoring').classList.remove('hidden');
    await loadTutoring();
  };
  let refreshingTutorChoices = false;
  setInterval(async () => {
    if (refreshingTutorChoices || document.hidden || modal.classList.contains('hidden') ||
        document.getElementById('cepiTutoring').classList.contains('hidden')) return;
    refreshingTutorChoices = true;
    try { await loadTutoring(); }
    finally { refreshingTutorChoices = false; }
  }, 15000);
  document.getElementById('openTutoringReport').onclick = async () => { await loadTutoring(); openReportForm(); };
  document.getElementById('newTutor').onclick = () => openTutorForm();
  document.getElementById('newAssignment').onclick = openAssignmentForm;
  document.getElementById('cepiTutorFilter').oninput = renderTutoring;
  document.getElementById('cepiStudentFilter').oninput = renderTutoring;
  document.getElementById('cepiClassFilter').onchange = renderTutoring;
  document.addEventListener('carometro:school-context-ready', refreshAccess);
  document.addEventListener('carometro:cepi-settings-changed', refreshAccess);
  document.addEventListener('carometro:cepi-tutoring-changed', () => { if (access.enabled) loadTutoring(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAccess(); });
  new MutationObserver(() => { decorateMainStudentCards(); refreshAccess(); }).observe(document.getElementById('list'), { childList:true, subtree:true });
  new MutationObserver(decorateStudentDetails).observe(document.getElementById('studentDetails'), { childList:true, subtree:true });
  startAccessPolling();
  document.getElementById('signOut')?.addEventListener('click', () => {
    access = { enabled:false, can_manage:false, tutor_id:null };
    tutorLabelsSchoolId = null;
    tutors = [];
    assignments = [];
    cepiNav.classList.add('hidden');
    document.getElementById('cepiPrintListsCard')?.classList.add('hidden');
    closeModal('cepiModal');
  }, { capture:true });

  // Área CEPI no Painel do Proprietário. Ela é separada dos planos: o dono
  // habilita a função por escola, exatamente como decisão comercial manual.
  function installOwnerCepiPage(platformModal) {
    if (platformModal.querySelector('[data-platform-page="cepi"]')) return;
    const platformNav = platformModal.querySelector('.platform-nav');
    const reference = platformNav.querySelector('[data-platform-page="plans"]');
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.platformPage = 'cepi';
    button.innerHTML = '<span class="platform-nav-icon">◎</span>CEPI';
    platformNav.insertBefore(button, reference);
    const page = document.createElement('section');
    page.className = 'platform-page'; page.dataset.platformSection = 'cepi';
    page.innerHTML = '<div class="platform-page-heading"><div><h3>CEPI</h3><p>Libere o espaço CEPI somente para as escolas que utilizam esse modelo.</p></div></div><section class="platform-panel"><div class="platform-panel-head"><div><h4>Acesso por escola</h4><p>A liberação é independente do plano contratado.</p></div></div><div id="platformCepiSchools" class="platform-panel-body"></div></section>';
    platformModal.querySelector('.platform-content').appendChild(page);
    button.onclick = async () => {
      platformModal.querySelectorAll('[data-platform-section]').forEach(section => section.classList.toggle('active', section === page));
      platformModal.querySelectorAll('[data-platform-page]').forEach(item => item.classList.toggle('active', item === button));
      document.getElementById('platformPageTitle').textContent = 'CEPI';
      document.getElementById('platformPageSubtitle').textContent = 'Habilitação das funções de período integral por escola.';
      platformModal.querySelector('.platform-workspace')?.classList.remove('menu-open');
      await loadOwnerCepiSettings();
    };
  }

  async function loadOwnerCepiSettings() {
    const target = document.getElementById('platformCepiSchools');
    if (!target) return;
    target.innerHTML = '<div class="meta">Carregando escolas...</div>';
    const { data, error } = await db.rpc('platform_list_cepi_settings');
    if (error) { target.innerHTML = '<div class="error">Não foi possível carregar as configurações CEPI.</div>'; return; }
    const activeSchools = (data || []).filter(item => item.school_status !== 'archived');
    target.innerHTML = activeSchools.length ? `<div class="cepi-owner-list">${activeSchools.map(item => `<label class="cepi-owner-row"><span><b>${escapeHtml(item.school_name)}</b><small>${item.cepi_enabled ? 'CEPI liberado' : 'CEPI não liberado'}</small></span><span class="platform-switch"><input type="checkbox" data-cepi-school="${escapeHtml(item.school_id)}" ${item.cepi_enabled ? 'checked' : ''}><span></span></span></label>`).join('')}</div>` : '<div class="empty">Nenhuma escola ativa cadastrada.</div>';
    target.querySelectorAll('[data-cepi-school]').forEach(input => input.onchange = async () => {
      input.disabled = true;
      const { error:saveError } = await db.rpc('platform_set_cepi_enabled', { p_school_id:input.dataset.cepiSchool, p_enabled:input.checked });
      input.disabled = false;
      if (saveError) { input.checked = !input.checked; toast(saveError.message); return; }
      toast(input.checked ? 'Área CEPI liberada para a escola.' : 'Área CEPI ocultada para a escola.');
      input.closest('.cepi-owner-row').querySelector('small').textContent = input.checked ? 'CEPI liberado' : 'CEPI não liberado';
    });
  }

  const ownerStyle = document.createElement('style');
  ownerStyle.textContent = '.cepi-owner-list{display:grid;gap:10px}.cepi-owner-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:15px;border:1px solid #e2e8f2;border-radius:11px}.cepi-owner-row b,.cepi-owner-row small{display:block}.cepi-owner-row small{color:#667085;margin-top:4px}';
  document.head.appendChild(ownerStyle);
  const observer = new MutationObserver(() => {
    const platformModal = document.getElementById('platformDashboardModal');
    if (platformModal) installOwnerCepiPage(platformModal);
  });
  observer.observe(document.body, { childList:true, subtree:false });
  const existingPlatformModal = document.getElementById('platformDashboardModal');
  if (existingPlatformModal) installOwnerCepiPage(existingPlatformModal);
});
