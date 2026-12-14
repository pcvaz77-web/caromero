document.addEventListener('DOMContentLoaded', () => {
  const host = document.querySelector('.side .nav');
  if (!host || !window.RegularTimetableEngine) return;
  const nav = document.createElement('button');
  nav.id = 'regularTimetableNav'; nav.type = 'button'; nav.className = 'hidden';
  nav.textContent = '▦  Horário de aulas';
  host.insertBefore(nav, document.getElementById('permissionsNav'));
  const modal = document.createElement('div');
  modal.id = 'regularTimetableModal'; modal.className = 'modal-bg rt-modal hidden';
  modal.innerHTML = `<section class="modal rt-dialog" role="dialog" aria-modal="true" aria-labelledby="rtTitle">
    <header class="rt-head"><div><span>ESCOLA REGULAR</span><h2 id="rtTitle">Horário de aulas</h2><p>Cadastre as aulas por turma. O Carômetro distribui sem choque de professores.</p></div><button type="button" class="rt-close" aria-label="Fechar">×</button></header>
    <div class="rt-body"><div class="rt-topline"><label>Ano letivo <input id="rtYear" type="number" min="2020" max="2100"></label><div id="rtSummary" class="rt-summary"></div></div>
    <details class="rt-section" open><summary>1 · Professores e turnos</summary><div class="rt-section-body"><p>Marque vários professores para atribuir os mesmos turnos de uma só vez.</p><form id="rtTeacherForm" class="rt-form"><div class="rt-picker-field"><span>Professores</span><details class="rt-multi" id="rtTeacherPicker"><summary id="rtTeacherPickerLabel">Selecionar professores</summary><div id="rtTeacherChoices" class="rt-multi-list" role="group" aria-label="Professores da escola"></div></details></div><fieldset><legend>Turnos</legend><label><input type="checkbox" value="Matutino" checked> Matutino</label><label><input type="checkbox" value="Vespertino"> Vespertino</label><label><input type="checkbox" value="Noturno"> Noturno</label></fieldset><button class="rt-button rt-blue" type="submit">Adicionar professores</button></form><div id="rtTeacherRows" class="rt-rows"></div></div></details>
    <details class="rt-section" open><summary>2 · Disciplinas e aulas</summary><div class="rt-section-body"><p>Informe a carga real de cada professor por turma e disciplina. Ela pode ser menor que 30 aulas na semana.</p><form id="rtAssignmentForm" class="rt-form rt-assignment-form"><label>Professor<select id="rtAssignmentTeacher" required></select></label><label>Turma<select id="rtClass" required></select></label><label>Disciplina<input id="rtSubject" maxlength="100" required placeholder="Ex.: Matemática"></label><label>Aulas por semana<input id="rtLessons" type="number" min="1" max="25" value="1" required></label><button class="rt-button rt-blue" type="submit">Adicionar aulas</button></form><div id="rtAssignmentRows" class="rt-rows"></div></div></details>
    <details class="rt-section" open><summary>3 · Grade gerada</summary><div class="rt-section-body"><div class="rt-grade-bar"><label>Visualizar por <select id="rtView"><option value="class">Turma</option><option value="teacher">Professor</option></select></label><label id="rtViewItemLabel">Turma <select id="rtViewItem"></select></label><button id="rtPrint" type="button" class="rt-button rt-slate">Imprimir / PDF</button></div><div id="rtGrid" class="rt-grid-wrap"></div></div></details>
    <p id="rtMessage" class="rt-message" role="status" aria-live="polite"></p></div>
    <footer class="rt-footer"><button id="rtGenerate" type="button" class="rt-button rt-green">Gerar e salvar horário</button></footer>
  </section>`;
  document.body.appendChild(modal);
  const el = id => modal.querySelector(`#${id}`);
  const safe = value => { const span = document.createElement('span'); span.textContent = String(value ?? ''); return span.innerHTML; };
  const shifts = window.RegularTimetableEngine.SHIFTS;
  let schoolId = null, classes = [], members = [], configuration = { teachers:[], assignments:[] }, schedule = [], loading = false;
  const member = id => members.find(item => item.id === id);
  const cls = id => classes.find(item => item.id === id);
  const message = (text, kind = 'error') => { el('rtMessage').textContent = text; el('rtMessage').dataset.kind = kind; };
  const dirty = () => { schedule = []; message('Alterações pendentes. Clique em Gerar e salvar horário.', 'info'); render(); };
  async function refreshNav() {
    const requested = window.getActiveSchoolId?.();
    const role = window.getActiveSchoolRole?.();
    schoolId = null; nav.classList.add('hidden'); modal.classList.add('hidden');
    if (!requested || !['school_admin','coordinator','secretary'].includes(role)) return;
    const { data, error } = await db.rpc('get_cepi_access_context', { p_school_id:requested });
    if (error || requested !== window.getActiveSchoolId?.()) return;
    const access = Array.isArray(data) ? data[0] : data;
    if (access?.enabled === false) { schoolId = requested; nav.classList.remove('hidden'); }
  }
  function render() {
    const byId = x => safe(member(x)?.name || 'Usuário indisponível');
    const byClass = x => safe(cls(x)?.name || 'Turma indisponível');
    el('rtTeacherChoices').innerHTML = members.map(item => `<label><input type="checkbox" value="${safe(item.id)}"><span>${safe(item.name)}</span></label>`).join('') || '<div class="rt-empty">Nenhum usuário ativo disponível.</div>';
    el('rtTeacherPickerLabel').textContent = 'Selecionar professores';
    el('rtAssignmentTeacher').innerHTML = `<option value="">Selecione</option>${configuration.teachers.map(item => `<option value="${safe(item.id)}">${byId(item.id)}</option>`).join('')}`;
    el('rtClass').innerHTML = `<option value="">Selecione</option>${classes.map(item => `<option value="${safe(item.id)}">${safe(item.name)} · ${safe(item.shift || 'Matutino')}</option>`).join('')}`;
    el('rtTeacherRows').innerHTML = configuration.teachers.map(item => { const load = configuration.assignments.filter(row => row.teacherId === item.id).reduce((n, row) => n + Number(row.lessons), 0); return `<article class="rt-row"><strong>${byId(item.id)}</strong><small>${item.shifts.map(safe).join(' · ')} · ${load} aula(s) cadastrada(s)</small><button type="button" class="rt-button rt-red" data-remove-teacher="${safe(item.id)}">Remover</button></article>`; }).join('') || '<div class="rt-empty">Adicione os professores que participarão do horário.</div>';
    el('rtAssignmentRows').innerHTML = configuration.assignments.map((item, index) => `<article class="rt-row"><strong>${byId(item.teacherId)}</strong><small>${byClass(item.classId)} · ${safe(item.subject)} · ${item.lessons} aula(s)</small><button type="button" class="rt-button rt-red" data-remove-assignment="${index}">Remover</button></article>`).join('') || '<div class="rt-empty">Nenhuma aula cadastrada.</div>';
    const sum = configuration.assignments.reduce((n, item) => n + Number(item.lessons), 0);
    el('rtSummary').textContent = `${configuration.teachers.length} professor(es) · ${configuration.assignments.length} atribuição(ões) · ${sum} aulas`;
    renderGrid();
  }
  function renderGrid() {
    const view = el('rtView').value;
    const items = view === 'class' ? classes : configuration.teachers.map(item => member(item.id)).filter(Boolean);
    const old = el('rtViewItem').value;
    el('rtViewItemLabel').firstChild.textContent = view === 'class' ? 'Turma ' : 'Professor ';
    el('rtViewItem').innerHTML = items.map(item => `<option value="${safe(item.id)}">${safe(item.name)}</option>`).join('');
    if (items.some(item => item.id === old)) el('rtViewItem').value = old;
    const id = el('rtViewItem').value;
    const rows = schedule.filter(item => (view === 'class' ? item.classId : item.teacherId) === id);
    if (!id || !rows.length) { el('rtGrid').innerHTML = '<div class="rt-empty">A grade aparecerá aqui depois de gerar e salvar o horário.</div>'; return; }
    const days = ['Segunda','Terça','Quarta','Quinta','Sexta'];
    const cells = Array.from({ length:5 }, (_, period) => `<tr><th>${period + 1}ª aula</th>${days.map((_, day) => {
      const row = rows.find(item => item.day === day && item.period === period);
      const detail = view === 'class' ? member(row?.teacherId)?.name : cls(row?.classId)?.name;
      return `<td>${row ? `<b>${safe(row.subject)}</b><small>${safe(detail)}</small>` : '<span class="rt-free">Livre</span>'}</td>`;
    }).join('')}</tr>`).join('');
    el('rtGrid').innerHTML = `<table><thead><tr><th>Aula</th>${days.map(day => `<th>${day}</th>`).join('')}</tr></thead><tbody>${cells}</tbody></table>`;
  }
  async function open() {
    if (!schoolId || loading) return;
    loading = true; modal.classList.remove('hidden'); message('Carregando turmas e professores…', 'info');
    try {
      const year = Number(el('rtYear').value);
      const { data, error } = await db.rpc('regular_timetable_context', { p_school_id:schoolId, p_year:year });
      if (error) throw error;
      classes = data.classes || []; members = data.teachers || [];
      configuration = data.configuration || { teachers:[], assignments:[] }; schedule = data.schedule || [];
      render(); message(data.updated_at ? 'Horário salvo. Você pode ajustar e gerar novamente.' : 'Comece cadastrando professores e aulas.', 'info');
    } catch (error) { message(error.message || 'Não foi possível abrir o horário.'); }
    finally { loading = false; }
  }
  el('rtYear').value = new Date().getFullYear();
  nav.onclick = open;
  modal.querySelector('.rt-close').onclick = () => modal.classList.add('hidden');
  modal.onclick = event => { if (event.target === modal) modal.classList.add('hidden'); };
  el('rtYear').onchange = open;
  el('rtTeacherChoices').onchange = () => {
    const count = el('rtTeacherChoices').querySelectorAll('input:checked').length;
    el('rtTeacherPickerLabel').textContent = count ? `${count} professor(es) selecionado(s)` : 'Selecionar professores';
  };
  el('rtTeacherForm').onsubmit = event => {
    event.preventDefault();
    const ids = [...el('rtTeacherChoices').querySelectorAll('input:checked')].map(input => input.value);
    const selected = [...el('rtTeacherForm').querySelectorAll('fieldset input:checked')].map(input => input.value);
    if (!ids.length || !selected.length) return message('Marque pelo menos um professor e um turno.');
    configuration.teachers = configuration.teachers.filter(item => !ids.includes(item.id)).concat(ids.map(id => ({ id, shifts:selected })));
    el('rtTeacherPicker').open = false;
    dirty();
  };
  el('rtAssignmentForm').onsubmit = event => {
    event.preventDefault(); const teacherId = el('rtAssignmentTeacher').value, classId = el('rtClass').value;
    const subject = el('rtSubject').value.trim(), lessons = Number(el('rtLessons').value);
    if (!teacherId || !classId || subject.length < 2 || !Number.isInteger(lessons) || lessons < 1 || lessons > 25) return message('Preencha professor, turma, disciplina e 1 a 25 aulas.');
    if (!configuration.teachers.find(item => item.id === teacherId)?.shifts.includes(cls(classId)?.shift || 'Matutino')) return message('O professor não está disponível no turno desta turma.');
    configuration.assignments.push({ teacherId, classId, subject, lessons });
    el('rtSubject').value = ''; dirty();
  };
  modal.addEventListener('click', event => {
    const teacher = event.target.closest('[data-remove-teacher]');
    if (teacher) {
      const id = teacher.dataset.removeTeacher;
      configuration.teachers = configuration.teachers.filter(item => item.id !== id);
      configuration.assignments = configuration.assignments.filter(item => item.teacherId !== id); dirty();
    }
    const assignment = event.target.closest('[data-remove-assignment]');
    if (assignment) { configuration.assignments.splice(Number(assignment.dataset.removeAssignment), 1); dirty(); }
  });
  el('rtView').onchange = renderGrid; el('rtViewItem').onchange = renderGrid;
  el('rtPrint').onclick = () => { if (!schedule.length) return message('Gere o horário antes de imprimir.'); window.print(); };
  el('rtGenerate').onclick = async () => {
    if (!schoolId || loading) return;
    let next;
    try { next = window.RegularTimetableEngine.generate(configuration, classes, members); }
    catch (error) { return message(error.message); }
    if (!next.length) return message('Cadastre pelo menos uma aula antes de gerar.');
    loading = true; el('rtGenerate').disabled = true; message('Gerando e salvando…', 'info');
    try {
      const { error } = await db.rpc('regular_timetable_save', { p_school_id:schoolId, p_year:Number(el('rtYear').value), p_configuration:configuration, p_schedule:next });
      if (error) throw error;
      schedule = next; render(); message('Horário salvo sem choque de aulas.', 'success');
    } catch (error) { message(error.message || 'Não foi possível salvar o horário.'); }
    finally { loading = false; el('rtGenerate').disabled = false; }
  };
  document.addEventListener('carometro:school-context-ready', refreshNav);
  document.addEventListener('carometro:cepi-settings-changed', refreshNav);
  refreshNav();
});
