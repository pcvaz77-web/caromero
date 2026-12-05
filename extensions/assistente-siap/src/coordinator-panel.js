(() => {
  "use strict";
  const Dom = window.SiapCoordinatorDom;
  const Pdf = window.SiapCoordinatorPdf;
  const STORE_KEY = "assistenteSiapCoordinatorPlanningV1";
  const PENDING_PDF_KEY = "assistenteSiapCoordinatorPendingPdfV1";
  const PLAN_URL = "/PlanejamentoProfessorEscolaListagem.aspx";
  const DETAIL_URL = "/PlanejamentoProfessorEscolaEdicao.aspx";
  const LESSON_URL = "/PlanejamentoProfessorPlanejamentoAulaEdicao.aspx";
  let scan = null;
  let review = null;
  let documentReview = null;
  let diaryReview = null;
  let peiFilter = "all";
  let pendingExpanded = false;
  const LINKS = [
    ["Planejamentos", PLAN_URL],
    ["Diários", "/DiarioEscolarAcompanhamentoListagem.aspx"],
    ["PEI", "/RelatorioPlanoEducacionalIndividualizadoPEI.aspx"],
    ["Aulas e frequência", "/RelatorioValidacaoAulasFrequencia.aspx"],
    ["Notas e resultados", "/RelatorioAcompanhamentoResultados.aspx"]
  ];
  const AREAS = [
    ["Planejamentos", PLAN_URL, "coordinator-planning"],
    ["Diários", "/DiarioEscolarAcompanhamentoListagem.aspx", "coordinator-diary"],
    ["PEI", "/RelatorioPlanoEducacionalIndividualizadoPEI.aspx", "coordinator-pei"]
  ];
  const escape = (value) => String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function schoolKey() {
    const header = document.getElementById("FormularioPrincipal")?.innerText || "";
    const year = header.match(/Ano base\/Semestre:\s*(\d{4}\/\d)/)?.[1] || "ano-atual";
    const lines = header.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const siapLine = lines.findIndex((line) => line === "SIAP");
    const school = siapLine >= 0 ? lines[siapLine + 1] : location.host;
    return `${year}|${String(school || location.host).slice(0, 100)}`;
  }

  function readSnapshots() {
    try {
      const value = JSON.parse(sessionStorage.getItem(STORE_KEY) || "[]");
      return Array.isArray(value) ? value.filter((item) => item.schoolKey === schoolKey()).slice(-120) : [];
    } catch { return []; }
  }

  function capturePlanning(report) {
    if (!report?.teacher || !report.period || !report.lessons.length) return;
    try {
      const school = schoolKey();
      const snapshots = readSnapshots().filter((item) => !(item.teacher === report.teacher && item.period === report.period && item.shift === report.shift));
      snapshots.push({ schoolKey: school, teacher: report.teacher, period: report.period, shift: report.shift,
        counts: report.counts, tasks: report.lessons.filter((lesson) => ["missing", "waiting"].includes(lesson.state)),
        checkedAt: new Date().toISOString() });
      sessionStorage.setItem(STORE_KEY, JSON.stringify(snapshots.slice(-120)));
    } catch { /* O painel da página atual continua funcional sem armazenamento. */ }
  }

  function stats(counts) {
    return `<div class="cm-coord-stats" aria-label="Resumo de planejamentos">
      <div><strong>${counts.missing || 0}</strong><span>Sem plano</span></div>
      <div><strong>${counts.waiting || 0}</strong><span>A validar</span></div>
      <div><strong>${(counts.validated || 0) + (counts.observed || 0)}</strong><span>Validadas</span></div>
    </div>`;
  }

  function taskList(tasks, teacher = "") {
    if (!tasks.length) return `<p class="cm-note">Nenhuma pendência de planejamento identificada neste período.</p>`;
    return `<ul class="cm-coord-tasks">${tasks.map((item) =>
      `<li><span class="cm-coord-dot ${item.state}"></span><div>${teacher ? `<strong>${escape(teacher)}</strong><br>` : ""}<strong>${escape(item.subject)}</strong> · turma ${escape(item.classroom)} · aula ${escape(item.number)}<small>${item.state === "missing" ? "Sem planejamento" : "Planejada, aguardando validação"}</small></div></li>`
    ).join("")}</ul>`;
  }

  const reviewScope = (report) => `${schoolKey()}|${report.teacher}|${report.shift}|${report.period}`;
  function approvalStatus(items, savedIds = []) {
    const saved = new Set(savedIds);
    const approved = items.filter((item) => item.verdict !== "manual" || item.manualApproved);
    return { approved, remaining: approved.filter((item) => !saved.has(item.id)),
      total: items.length, saved: saved.size, complete: items.length > 0 && saved.size === items.length };
  }
  function validationAvailability(current, items) {
    const unavailable = (message) => ({ enabled: false, message });
    if (!current || current.running || items.length !== current.total)
      return unavailable("Validar ficará disponível quando a conferência das aulas terminar.");
    if (current.saving) return unavailable("A validação está em andamento.");
    if (current.complete) return unavailable("Todas as aulas foram validadas.");
    if (current.cancelled) return unavailable("A validação foi cancelada.");
    if (current.error && current.errorPhase !== "save") return unavailable("A conferência foi interrompida.");
    const approval = approvalStatus(items, current.savedIds);
    const manualPending = items.filter((item) => item.verdict === "manual" && !item.manualApproved).length;
    if (approval.approved.some((item) => item.includeObservation && !item.observation.trim()))
      return unavailable("Preencha a observação selecionada para habilitar Validar.");
    if (!approval.remaining.length && manualPending)
      return unavailable(`Conferência concluída. Autorize as ${manualPending} aula(s) sinalizada(s) acima para habilitar Validar.`);
    if (!approval.remaining.length) return unavailable("Não há aulas conferidas aguardando validação.");
    return { enabled: true, message: manualPending
      ? `${manualPending} aula(s) ainda aguardam autorização manual; as demais já podem ser validadas.`
      : "Pronta para validação." };
  }
  function reviewCard(report) {
    const waiting = report.lessons.filter((lesson) => lesson.state === "waiting");
    const current = review?.scope === reviewScope(report) ? review : null;
    const items = current?.items || [];
    const approval = approvalStatus(items, current?.savedIds);
    const suggested = items.filter((item) => item.verdict === "observe");
    const manual = items.filter((item) => item.verdict === "manual");
    const allObservations = suggested.length > 0 && suggested.every((item) => item.includeObservation);
    const allManual = manual.length > 0 && manual.every((item) => item.manualApproved);
    const availability = validationAvailability(current, items);
    const reviewReady = availability.enabled;
    const manualCount = manual.filter((item) => !item.manualApproved).length;
    const progressTotal = current?.total || 0;
    const progressSaved = Math.min(approval.saved, progressTotal);
    const progressPercent = progressTotal ? Math.round(progressSaved / progressTotal * 100) : 0;
    return `<h4>Conferência dos planejamentos</h4>
      <p class="cm-note">O assistente abre as aulas vermelhas para analisar metodologia, avaliação, habilidade e conteúdo. A sugestão de IA é uma prévia para a decisão do coordenador.</p>
      <button type="button" class="cm-btn cm-primary" data-coord-review ${!waiting.length || current?.running || scan?.running ? "disabled" : ""}>Conferir ${waiting.length} aula(s) planejada(s)</button>
      ${current ? `<p class="cm-note" role="status">${current.running ? `Conferindo: ${items.length} de ${current.total} aula(s).` : `Conferência: ${items.length} de ${current.total} aula(s).`} ${current.error ? `${current.errorPhase === "save" ? "Validação" : "Conferência"} interrompida: ${escape(current.error)}` : current.complete ? "Validação concluída." : current.cancelled ? "Validação cancelada." : current.paused ? "Validação pausada." : reviewReady ? "Pronta para validação." : escape(availability.message)}</p>${current.running ? '<button type="button" class="cm-btn" data-coord-review-stop>Parar conferência</button>' : ""}${current.complete ? '<button type="button" class="cm-btn" data-coord-refresh>Atualizar contagem no SIAP</button>' : ""}` : ""}
      ${suggested.length ? `<label class="cm-coord-observe-all"><input type="checkbox" data-coord-all-observations ${allObservations ? "checked" : ""} ${current?.saving || current?.complete ? "disabled" : ""}><span><strong>Incluir todas as observações sugeridas</strong><small>${suggested.filter((item) => item.includeObservation).length} de ${suggested.length} selecionada(s). Você também pode escolher cada observação abaixo.</small></span></label>` : ""}
      ${manual.length ? `<label class="cm-coord-observe-all"><input type="checkbox" data-coord-all-manual ${allManual ? "checked" : ""} ${current?.saving || current?.complete ? "disabled" : ""}><span><strong>Autorizar as ${manual.length} aula(s) com conferência manual</strong><small>Confira os motivos abaixo e marque esta caixa para habilitar Validar. Você também pode autorizar cada aula separadamente.</small></span></label>` : ""}
      <div class="cm-coord-approve-area"><div class="cm-coord-actions">
        <button type="button" class="cm-btn cm-coord-approve" data-coord-approve ${reviewReady ? "" : "disabled"}>Validar</button>
        <button type="button" class="cm-btn cm-coord-pause" data-coord-pause ${current?.saving && !current.pauseRequested && !current.cancelRequested ? "" : "disabled"}>Pausar</button>
        <button type="button" class="cm-btn cm-coord-cancel" data-coord-save-cancel ${current?.saving || current?.paused ? "" : "disabled"}>Cancelar</button>
      </div>
      ${current?.saving || current?.saveTotal || current?.complete || current?.paused || current?.cancelled ? `<div class="cm-coord-progress ${current.complete ? "complete" : ""}" role="status" aria-live="polite"><strong>${progressSaved} de ${progressTotal} aulas validadas · ${progressPercent}%</strong><progress max="${progressTotal || 1}" value="${progressSaved}" aria-label="Progresso da validação"></progress><small>${current.complete ? "Todas as aulas conferidas foram confirmadas pelo SIAP." : current.cancelled ? "Lote cancelado. As aulas já confirmadas permanecem validadas." : current.paused ? "Pausada. Clique em Validar para continuar." : current.cancelRequested ? "Cancelando após a aula em andamento…" : current.pauseRequested ? "Pausando após a aula em andamento…" : current.retryMessage ? escape(current.retryMessage) : current.error ? "Confira o aviso acima antes de continuar." : current.pendingIds?.length ? `${current.pendingIds.length} aula(s) enviada(s), aguardando confirmação do calendário.` : manualCount ? `${manualCount} aula(s) aguardam sua decisão de validação após conferência manual.` : "A barra avança após cada confirmação do SIAP."}</small></div>` : `<p class="cm-note">${reviewReady ? `Serão incluídas ${suggested.filter((item) => item.includeObservation).length} observação(ões) selecionada(s). ${manualCount ? `${manualCount} aula(s) aguardam autorização após conferência manual.` : ""}` : current?.error ? "A conferência foi interrompida; confira o aviso acima." : escape(availability.message)}</p>`}</div>
      ${items.length ? `<div class="cm-coord-reviews">${items.map((item) => `<div class="cm-coord-review ${current?.savedIds?.includes(item.id) ? "cm-coord-review-saved" : ""}"><strong>${escape(item.subject)} · ${escape(item.classroom)} · aula ${escape(item.number)}</strong><small class="${current?.savedIds?.includes(item.id) ? "" : item.verdict === "ready" ? "cm-coord-verdict-ready" : item.verdict === "observe" ? "cm-coord-verdict-observe" : ""}">${current?.savedIds?.includes(item.id) ? "Validada no SIAP" : item.verdict === "ready" ? "Sem ajuste identificado" : item.verdict === "observe" ? "Observação sugerida" : "Conferência manual necessária"}</small><p>${escape(item.reason)}</p>${item.verdict === "observe" ? `<label class="cm-coord-observe-one"><input type="checkbox" data-coord-include-observation="${escape(item.id)}" ${item.includeObservation ? "checked" : ""} ${current?.saving || current?.complete ? "disabled" : ""}> Incluir esta observação</label><label>Observação Escola<textarea data-coord-observation="${escape(item.id)}" rows="3" maxlength="800" ${current?.saving || current?.complete ? "disabled" : ""}>${escape(item.observation)}</textarea></label>` : item.verdict === "manual" ? `<label class="cm-coord-observe-one"><input type="checkbox" data-coord-approve-manual="${escape(item.id)}" ${item.manualApproved ? "checked" : ""} ${current?.saving || current?.complete ? "disabled" : ""}> Conferi o motivo e autorizo validar esta aula</label><label class="cm-coord-observe-one"><input type="checkbox" data-coord-include-observation="${escape(item.id)}" ${item.includeObservation ? "checked" : ""} ${current?.saving || current?.complete ? "disabled" : ""}> Incluir observação da coordenação</label><label>Observação Escola<textarea data-coord-observation="${escape(item.id)}" rows="3" maxlength="800" placeholder="Escreva a orientação para o professor, se necessário" ${current?.saving || current?.complete ? "disabled" : ""}>${escape(item.observation)}</textarea></label>` : ""}</div>`).join("")}</div>` : ""}
      `;
  }

  function planningDetail() {
    const report = Dom.planning(document);
    if (!report) return `<section class="cm-card"><h3>Planejamentos</h3><p>Carregando o calendário do SIAP…</p></section>`;
    capturePlanning(report);
    const tasks = report.lessons.filter((lesson) => ["missing", "waiting"].includes(lesson.state));
    return `<section class="cm-card cm-coord"><h3>${escape(report.teacher)}</h3><p>Período: ${escape(report.period)}</p>
      ${stats(report.counts)}
      <p class="cm-note">O SIAP mostra número da aula; a data só deve aparecer após conferência com o calendário escolar.</p>
      <details class="cm-coord-pending" data-coord-pending ${pendingExpanded ? "open" : ""}><summary>Pendências deste professor <span>${tasks.length}</span></summary>${taskList(tasks)}</details>
      ${reviewCard(report)}</section>`;
  }

  function planningOverview() {
    const listing = Dom.planningList(document);
    const snapshots = readSnapshots();
    const period = scan?.period || "";
    const relevant = snapshots.filter((item) => item.shift === listing.shift && (!period || item.period === period));
    const totals = { missing: 0, waiting: 0, validated: 0, observed: 0 };
    for (const item of relevant) for (const key of Object.keys(totals)) totals[key] += Number(item.counts?.[key] || 0);
    const visible = new Set(listing.teachers);
    const covered = new Set(relevant.filter((item) => visible.has(item.teacher)).map((item) => item.teacher));
    return `<section class="cm-card cm-coord"><h3>Acompanhamento da escola</h3>
      <p>Selecione o turno e clique em Listar. A análise consulta o período exibido pelo SIAP para o primeiro professor e compara esse mesmo período nos demais.</p>
      ${stats(totals)}
      <p class="cm-note">${listing.teachers.length ? `${covered.size} de ${listing.teachers.length} professores deste turno consultados nesta aba.` : "Liste um turno para ver os professores."} ${period ? `Período: ${escape(period)}.` : "Os totais incluem apenas períodos consultados."}</p>
      ${listing.rows.length ? `<button type="button" class="cm-btn cm-primary cm-full" data-coord-scan ${scan?.running ? "disabled" : ""}>${scan?.running ? "Analisando…" : "Analisar professores deste turno"}</button>` : ""}
      ${scan ? `<p class="cm-note" role="status">${scan.running ? "Analisando" : scan.cancelled ? "Análise interrompida" : "Análise concluída"}: ${scan.completed}/${scan.total} professor(es) · ${scan.failures} não conferido(s)${scan.period ? ` · ${escape(scan.period)}` : ""}.</p>${scan.error ? `<p class="cm-note">Primeira falha: ${escape(scan.error)}</p>` : ""}${scan.running ? '<button type="button" class="cm-btn cm-full" data-coord-cancel>Parar análise</button>' : ""}` : ""}
      ${relevant.length ? `<h4>Professores consultados</h4><ul class="cm-coord-snapshots">${relevant.slice().reverse().slice(0, 30).map((item) =>
        `<li><strong>${escape(item.teacher)}</strong><small>${escape(item.period)} · ${item.counts.missing || 0} sem plano · ${item.counts.waiting || 0} a validar</small>${(item.tasks || []).slice(0, 2).map((task) => `<small>${escape(task.subject)} · turma ${escape(task.classroom)} · aula ${escape(task.number)} · ${task.state === "missing" ? "sem plano" : "a validar"}</small>`).join("")}</li>`).join("")}</ul>` : ""}
    </section>`;
  }

  async function postForm(doc, path, eventTarget, eventArgument, submitId, signal, updates = {}) {
    const form = doc.querySelector("form");
    if (!form) throw Object.assign(new Error("Formulário do SIAP não encontrado."), { unsafe: true });
    const params = new URLSearchParams(new FormData(form));
    params.set("__EVENTTARGET", eventTarget || "");
    params.set("__EVENTARGUMENT", eventArgument || "");
    for (const [name, value] of Object.entries(updates)) params.set(name, value);
    if (submitId) {
      const button = doc.getElementById(submitId);
      if (!button?.name) throw new Error("Botão de consulta não encontrado.");
      params.set(button.name, button.value || "Visualizar");
    }
    const response = await fetch(new URL(path, location.origin), {
      method: "POST", credentials: "same-origin", redirect: "follow",
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: params.toString()
    });
    const finalUrl = new URL(response.url);
    if (/Login\.aspx$/i.test(finalUrl.pathname))
      throw Object.assign(new Error("A sessão do SIAP terminou. Entre novamente para continuar."), { unsafe: true });
    if (!response.ok || finalUrl.origin !== location.origin)
      throw new Error("O SIAP não confirmou a consulta.");
    const next = new DOMParser().parseFromString(await response.text(), "text/html");
    if (!next.querySelector("form input[name='__VIEWSTATE']")) throw new Error("Resposta incompleta do SIAP.");
    return { doc: next, path: finalUrl.pathname };
  }

  const confirmedState = (state, value) => ["validated", "observed"].includes(state) && (!value || state === "observed");
  const lessonMatches = (detail, item) => !!detail && comparable(detail.subject) === comparable(item.subject) &&
    comparable(detail.classroom) === comparable(item.classroom) && detail.number === item.number;
  const lessonConfirms = (detail, item, value) => lessonMatches(detail, item) && detail.validated &&
    (!value || comparable(detail.observation) === comparable(value));

  function saveResponseConfirms(saved, expected, item, value) {
    if (saved.path === LESSON_URL) return lessonConfirms(Dom.lessonDetail(saved.doc), item, value);
    if (saved.path !== DETAIL_URL) return false;
    const report = Dom.planning(saved.doc);
    if (!report || comparable(report.teacher) !== comparable(expected.teacher) || report.period !== expected.period)
      return false;
    return !value && confirmedState(report.lessons.find((lesson) => lesson.planId === item.id)?.state, value);
  }

  function waitForSiap(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function refreshPlanningSnapshot(base, expected, signal) {
    const picker = base.getElementById("cphFuncionalidade_cphCampos_ddlPeriodoReconhecer");
    if (!picker?.name) throw new Error("Seletor de período do SIAP não encontrado.");
    const refreshed = await postForm(base, DETAIL_URL, picker.name, "", null, signal);
    if (refreshed.path !== DETAIL_URL) throw new Error("O SIAP não retornou ao calendário após a conferência.");
    const report = Dom.planning(refreshed.doc);
    if (!report || comparable(report.teacher) !== comparable(expected.teacher) || report.period !== expected.period)
      throw new Error("O SIAP mostrou outro professor ou período. A validação foi interrompida.");
    return { doc: refreshed.doc, report };
  }

  async function refreshPlanningCalendar(base, expected, signal) {
    return (await refreshPlanningSnapshot(base, expected, signal)).report;
  }

  async function scanTeacher(base, row, period, signal) {
    const postback = window.AssistenteSiapCore.parsePostBack(row.postback);
    if (!postback || !window.AssistenteSiapCore.isAllowedPostBackTarget(postback.target) || !/^Select\$\d+$/.test(postback.argument))
      throw new Error("Seleção de professor não reconhecida.");
    const chosen = await postForm(base, PLAN_URL, postback.target, postback.argument, null, signal);
    if (chosen.path !== PLAN_URL) throw new Error("O SIAP mudou a página de seleção.");
    let detail = await postForm(chosen.doc, PLAN_URL, "", "", "cphFuncionalidade_btnEditar", signal);
    if (detail.path !== DETAIL_URL) throw new Error("O calendário do professor não abriu.");
    let report = Dom.planning(detail.doc);
    const confirmsTeacher = (doc) => String(doc.body?.textContent || "").replace(/\s+/g, " ").toLocaleUpperCase("pt-BR")
      .includes(row.teacher.replace(/\s+/g, " ").toLocaleUpperCase("pt-BR"));
    if (!report || !confirmsTeacher(detail.doc) || !report.lessons.length) throw new Error("Calendário incompleto ou professor divergente.");
    report.teacher = row.teacher;
    if (period && report.period !== period) {
      const picker = detail.doc.getElementById("cphFuncionalidade_cphCampos_ddlPeriodoReconhecer");
      const option = [...(picker?.options || [])].find((item) => item.textContent.trim() === period);
      if (!picker?.name || !option) throw new Error("Período indisponível para este professor.");
      picker.value = option.value;
      detail = await postForm(detail.doc, DETAIL_URL, picker.name, "", null, signal);
      if (detail.path !== DETAIL_URL) throw new Error("O SIAP mudou o período inesperadamente.");
      report = Dom.planning(detail.doc);
      if (!report || !confirmsTeacher(detail.doc) || report.period !== period || !report.lessons.length)
        throw new Error("Período do professor não confirmado.");
      report.teacher = row.teacher;
    }
    return report;
  }

  async function runScan(body, page) {
    if (scan?.running || page !== "coordinator-planning-list") return;
    const listing = Dom.planningList(document);
    if (!listing.rows.length || ["", "Selecione"].includes(listing.shift) || listing.rows.length > 80) return;
    const controller = new AbortController();
    scan = { running: true, cancelled: false, completed: 0, total: listing.rows.length, failures: 0, period: "", controller };
    const base = document;
    mount(body, page);
    for (const row of listing.rows) {
      if (controller.signal.aborted) break;
      try {
        const report = await scanTeacher(base, row, scan.period, controller.signal);
        scan.period ||= report.period;
        capturePlanning(report);
        scan.completed++;
      } catch (error) {
        if (controller.signal.aborted) break;
        scan.failures++;
        scan.error ||= error?.message || "Consulta não concluída.";
      }
      mount(body, page);
    }
    scan.running = false;
    scan.cancelled = controller.signal.aborted;
    mount(body, page);
  }

  const comparable = (value) => String(value || "").replace(/\s+/g, " ").trim().toLocaleUpperCase("pt-BR");
  const lessonFingerprint = (detail) => JSON.stringify([detail.methodology, detail.evaluation, detail.skills, detail.contents, detail.observation]);
  function eligibleBulkLessons(report, action, approvedIds) {
    const group = report.lessons.filter((lesson) => comparable(lesson.subject) === comparable(action.subject));
    const pending = group.filter((lesson) => lesson.state === "waiting");
    return pending.length >= 2 && !group.some((lesson) => lesson.state === "unknown") &&
      pending.every((lesson) => approvedIds.has(lesson.planId)) ? pending : [];
  }
  async function openLesson(calendar, lesson, signal) {
    const postback = window.AssistenteSiapCore.parsePostBack(lesson.postback);
    if (!postback || !window.AssistenteSiapCore.isAllowedPostBackTarget(postback.target) ||
      !/^\d+\|\d+\|\d+\|\d+$/.test(postback.argument) || !lesson.planId)
      throw new Error(`Não foi possível abrir a aula ${lesson.number} com segurança.`);
    const opened = await postForm(calendar, DETAIL_URL, postback.target, postback.argument, null, signal);
    if (opened.path !== LESSON_URL) throw new Error(`O SIAP não abriu a aula ${lesson.number}.`);
    const detail = Dom.lessonDetail(opened.doc);
    if (!detail || comparable(detail.subject) !== comparable(lesson.subject) ||
      comparable(detail.classroom) !== comparable(lesson.classroom) || detail.number !== lesson.number)
      throw new Error(`Os dados da aula ${lesson.number} não coincidem com o calendário.`);
    return { ...opened, detail };
  }

  async function runReview(body, page) {
    if (page !== "coordinator-planning" || review?.running || review?.saving || scan?.running) return;
    const report = Dom.planning(document);
    if (!report) return;
    const targets = report.lessons.filter((lesson) => lesson.state === "waiting");
    if (!targets.length || targets.length > 120 || targets.some((lesson) => !lesson.planId) ||
      new Set(targets.map((lesson) => lesson.planId)).size !== targets.length) return;
    const controller = new AbortController();
    review = { scope: reviewScope(report), total: targets.length, items: [], running: true, saving: false,
      saved: 0, error: "", controller, requestId: "" };
    mount(body, page);
    try {
      for (let offset = 0; offset < targets.length; offset += 8) {
        const batch = [];
        for (const lesson of targets.slice(offset, offset + 8)) {
          if (controller.signal.aborted) throw new Error("Conferência interrompida.");
          const opened = await openLesson(document, lesson, controller.signal);
          if (opened.detail.validated) throw new Error(`A aula ${lesson.number} já foi validada no SIAP. Atualize a página.`);
          batch.push({ id: lesson.planId, lesson, detail: opened.detail });
        }
        review.requestId = `coord_${Date.now()}_${offset}`;
        const answer = await chrome.runtime.sendMessage({ type: "ASSISTENTE_SIAP_COORDINATOR_REVIEW", requestId: review.requestId,
          payload: { action: "coordinator_review", lessons: batch.map(({ id, detail }) => ({ id, ...detail })) } });
        review.requestId = "";
        if (controller.signal.aborted) throw new Error("Conferência interrompida.");
        if (!answer?.ok || !Array.isArray(answer.reviews) || answer.reviews.length !== batch.length)
          throw new Error(answer?.message || "A análise das aulas não foi concluída.");
        for (const entry of batch) {
          const result = answer.reviews.find((item) => item.id === entry.id);
          if (!result || !["ready", "observe", "manual"].includes(result.verdict)) throw new Error("A análise retornou uma aula diferente.");
          review.items.push({ id: entry.id, ...entry.lesson, verdict: result.verdict, includeObservation: false, manualApproved: false,
            observation: String(result.observation || "").slice(0, 800), reason: String(result.reason || "").slice(0, 400),
            fingerprint: lessonFingerprint(entry.detail) });
        }
        mount(body, page);
      }
    } catch (error) { review.error = error?.message || "Conferência interrompida."; review.errorPhase = "review"; }
    review.running = false;
    mount(body, page);
  }

  async function approveReview(body, page) {
    if (page !== "coordinator-planning" || !review || review.running || review.saving || review.complete || review.cancelled ||
      review.error && review.errorPhase !== "save") return;
    if (!validationAvailability(review, review.items).enabled) return;
    const report = Dom.planning(document);
    const waiting = report?.lessons.filter((lesson) => lesson.state === "waiting") || [];
    const savedIds = new Set(review.savedIds || []);
    if (!report || review.scope !== reviewScope(report) || review.items.length !== review.total ||
      review.total !== waiting.length + savedIds.size || waiting.some((lesson) => !review.items.some((item) => item.id === lesson.planId)) ||
      [...savedIds].some((id) => !report.lessons.some((lesson) => lesson.planId === id && ["validated", "observed"].includes(lesson.state)))) {
      review.error = "O calendário mudou desde a conferência. Confira novamente as aulas ainda pendentes.";
      review.errorPhase = "save";
      mount(body, page);
      return;
    }
    const approved = approvalStatus(review.items, review.savedIds).approved;
    if (!approved.length || approved.some((item) => item.includeObservation && !item.observation.trim())) return;
    review.saving = true;
    review.error = "";
    review.errorPhase = "";
    review.paused = false;
    review.pauseRequested = false;
    review.cancelRequested = false;
    review.saved ||= 0;
    review.savedIds ||= [];
    review.pendingIds ||= [];
    review.saveTotal ||= review.total;
    mount(body, page);
    const controller = new AbortController();
    const markConfirmed = (item, observed) => {
      if (review.savedIds.includes(item.id)) return;
      const liveBlock = [...document.querySelectorAll(".aula")]
        .find((element) => element.getAttribute("codigoplanejamento") === item.id);
      liveBlock?.classList.add("validada");
      if (observed) liveBlock?.classList.add("observacao");
      review.savedIds.push(item.id);
      review.pendingIds = review.pendingIds.filter((id) => id !== item.id);
      review.saved = review.savedIds.length;
      mount(body, page);
    };
    const unsafeChange = (message) => Object.assign(new Error(message), { unsafe: true });
    let calendarBase = document;
    const refresh = async () => {
      const snapshot = await refreshPlanningSnapshot(calendarBase, report, controller.signal);
      calendarBase = snapshot.doc;
      return snapshot.report;
    };
    const reconcile = async (item, value) => {
      const fresh = await refresh();
      const state = fresh.lessons.find((lesson) => lesson.planId === item.id)?.state;
      if (confirmedState(state, value) && !value) {
        markConfirmed(item, state === "observed");
        return true;
      }
      const opened = await openLesson(calendarBase, item, controller.signal);
      if (lessonConfirms(opened.detail, item, value)) {
        markConfirmed(item, !!opened.detail.observation);
        return true;
      }
      if (opened.detail.validated)
        throw unsafeChange(`A aula ${item.number} foi validada com uma observação diferente. Confira no SIAP.`);
      if (lessonFingerprint(opened.detail) !== item.fingerprint)
        throw unsafeChange(`A aula ${item.number} mudou desde a conferência. Confira novamente antes de validar.`);
      return false;
    };
    try {
      const approvedIds = new Set(approved.map((item) => item.id));
      const bulkSubjects = new Set();
      for (const action of report.bulkActions || []) {
        if (review.pauseRequested || review.cancelRequested) break;
        const subject = comparable(action.subject);
        if (bulkSubjects.has(subject)) continue;
        bulkSubjects.add(subject);
        const pending = eligibleBulkLessons(report, action, approvedIds);
        if (!pending.length) continue;
        let sent = false;
        let retries = 0;
        while (!review.pauseRequested && !review.cancelRequested) {
          try {
            if (!sent) {
              const fresh = await refresh();
              const actual = fresh.lessons.filter((lesson) => comparable(lesson.subject) === subject && lesson.state === "waiting");
              if (actual.length !== pending.length || actual.some((lesson) => !pending.some((expected) => expected.planId === lesson.planId)))
                throw unsafeChange(`As aulas de ${action.subject} mudaram desde a conferência. Confira novamente antes de validar.`);
              const freshAction = fresh.bulkActions?.find((entry) => comparable(entry.subject) === subject);
              const postback = window.AssistenteSiapCore.parsePostBack(freshAction?.postback);
              const lessonPostback = window.AssistenteSiapCore.parsePostBack(pending[0].postback);
              if (!postback || !/^\d+$/.test(postback.argument) || postback.argument !== freshAction.disciplineId ||
                !window.AssistenteSiapCore.isAllowedPostBackTarget(postback.target) || postback.target !== lessonPostback?.target)
                throw unsafeChange(`O botão Validar de ${action.subject} não foi identificado com segurança.`);
              sent = true;
              await postForm(calendarBase, DETAIL_URL, postback.target, postback.argument, null, controller.signal);
            }
            const confirmed = await refresh();
            for (const lesson of pending) {
              const item = approved.find((entry) => entry.id === lesson.planId);
              const state = confirmed.lessons.find((entry) => entry.planId === lesson.planId)?.state;
              if (!item.includeObservation && confirmedState(state, "")) markConfirmed(item, state === "observed");
            }
            review.retryMessage = "";
            break;
          } catch (error) {
            if (error?.unsafe) throw error;
            retries++;
            review.retryMessage = `Conferindo a validação em lote de ${action.subject} no SIAP. Tentativa automática ${retries}.`;
            mount(body, page);
            await waitForSiap(Math.min(700 * 2 ** Math.min(retries - 1, 4), 10000));
          }
        }
      }
      for (const item of approved.filter((entry) => !savedIds.has(entry.id))) {
        if (review.pauseRequested || review.cancelRequested) break;
        const freshLesson = report.lessons.find((lesson) => lesson.planId === item.id);
        if (!freshLesson || freshLesson.state !== "waiting")
          throw unsafeChange(`A aula ${item.number} mudou no calendário. Confira novamente antes de validar.`);
        const selectedObservation = item.includeObservation ? item.observation.trim() : "";
        let pendingSave = review.pendingIds.includes(item.id);
        let retries = 0;
        while (!review.savedIds.includes(item.id) && !review.pauseRequested && !review.cancelRequested) {
          try {
            if (pendingSave && await reconcile(item, item.savedObservationValue)) break;
            const opened = await openLesson(calendarBase, freshLesson, controller.signal);
            if (opened.detail.validated) {
              if (lessonConfirms(opened.detail, item, item.savedObservationValue || selectedObservation)) {
                markConfirmed(item, !!opened.detail.observation);
                break;
              }
              if (!selectedObservation || lessonFingerprint(opened.detail) !== item.fingerprint)
                throw unsafeChange(`A aula ${item.number} foi validada com uma observação diferente. Confira no SIAP.`);
            }
            if (lessonFingerprint(opened.detail) !== item.fingerprint)
              throw unsafeChange(`A aula ${item.number} mudou desde a conferência. Confira novamente antes de validar.`);
            const checkbox = opened.doc.getElementById("cphFuncionalidade_cphCampos_chValidado");
            const observation = opened.doc.getElementById("cphFuncionalidade_cphCampos_txtObservacao");
            if (!checkbox?.name || !observation?.name)
              throw unsafeChange("Campos de validação não encontrados no SIAP.");
            const value = selectedObservation
              ? [opened.detail.observation, selectedObservation].filter(Boolean).join("\n").slice(0, 1200)
              : opened.detail.observation;
            item.savedObservationValue = value;
            pendingSave = true;
            if (!review.pendingIds.includes(item.id)) review.pendingIds.push(item.id);
            const saved = await postForm(opened.doc, LESSON_URL, "", "", "cphFuncionalidade_cphCampos_btnSalvarObservacoes",
              controller.signal, { [checkbox.name]: "on", [observation.name]: value });
            if (saveResponseConfirms(saved, report, item, value)) markConfirmed(item, !!value);
            else await reconcile(item, value);
            review.retryMessage = "";
          } catch (error) {
            if (error?.unsafe) throw error;
            retries++;
            review.retryMessage = `O SIAP ainda não confirmou a aula ${item.number}. Reconferindo e tentando novamente automaticamente (${retries}).`;
            mount(body, page);
            await waitForSiap(Math.min(700 * 2 ** Math.min(retries - 1, 4), 10000));
          }
        }
      }
    } catch (error) { review.error = error?.message || "O lote foi interrompido."; review.errorPhase = "save"; }
    review.retryMessage = "";
    review.saving = false;
    if (!review.error) {
      review.complete = approvalStatus(review.items, review.savedIds).complete;
      review.cancelled = !review.complete && !!review.cancelRequested;
      review.paused = !review.complete && !review.cancelled && !!review.pauseRequested;
    }
    mount(body, page);
  }

  function homeOverview() {
    const snapshots = readSnapshots();
    const counts = { missing: 0, waiting: 0, validated: 0, observed: 0 };
    for (const item of snapshots) for (const key of Object.keys(counts)) counts[key] += Number(item.counts?.[key] || 0);
    return `<section class="cm-card cm-coord"><h3>Acompanhamento da escola</h3>
      <p>Abra Planejamentos para consultar professores, turmas e períodos. As pendências aparecerão aqui enquanto você os analisa.</p>
      ${stats(counts)}<p class="cm-note">${snapshots.length} período(s) consultado(s) nesta aba. Os totais não representam toda a escola.</p></section>`;
  }

  function diaryListCard() {
    const { teacher, rows } = Dom.diaryList(document);
    const subjects = new Set(rows.map((row) => row.subject));
    const classrooms = new Set(rows.map((row) => `${row.series}|${row.shift}|${row.classroom}`));
    const scope = JSON.stringify([teacher, rows.map((row) => [row.bimester, row.series, row.shift, row.subject, row.classroom])]);
    const current = diaryReview?.scope === scope ? diaryReview : null;
    const progress = current ? `<div class="cm-coord-diary-progress" role="status">
      <strong>${current.running ? "Conferindo" : current.cancelled ? "Conferência cancelada" : "Conferência concluída"}: ${current.done} de ${current.total} diário(s)</strong>
      <div class="cm-coord-diary-track"><span style="width:${Math.round(current.done / Math.max(1, current.total) * 100)}%"></span></div>
      ${current.running ? '<button type="button" class="cm-btn" data-coord-diary-cancel>Cancelar conferência</button>' : ""}</div>` : "";
    const results = current?.results.length ? `<div class="cm-coord-diary-results">${current.results.map(({ row, report, error }) => {
      if (error) return `<details class="cm-coord-pending"><summary>${escape(row.subject)} · turma ${escape(row.classroom)} · não conferido</summary>
        <p class="cm-note">${escape(error)}</p></details>`;
      const grades = report.grades;
      const students = (items, score = false) => items.length ? `<ul class="cm-coord-snapshots">${items.map((item) =>
        `<li>nº ${item.order} · ${escape(item.name)}${score ? ` · ${item.score.toFixed(1).replace(".", ",")}` : ""}</li>`).join("")}</ul>` : "";
      const dates = (items) => [...new Set(items)].sort((left, right) => {
        const key = (value) => value.split("/").reverse().join("");
        return key(left).localeCompare(key(right));
      });
      const dateList = (items) => `<ul class="cm-coord-diary-dates">${dates(items).map((date) =>
        `<li>${escape(date)}</li>`).join("")}</ul>`;
      const alerts = report.missingAttendance.length + report.content.missing.length +
        grades.zero.length + grades.blank.length + grades.belowSix.length;
      return `<details class="cm-coord-pending"><summary>${escape(row.subject)} · turma ${escape(row.classroom)} <span>${alerts ? `${alerts} pontos para conferir` : "Em dia"}</span></summary>
        <div class="cm-coord-diary-detail">
          ${report.missingAttendance.length ? `<details class="cm-coord-diary-issue"><summary><strong>Frequência:</strong> <span>${report.missingAttendance.length} chamada(s) não realizada(s)</span></summary>${dateList(report.missingAttendance)}</details>`
            : '<p><strong>Frequência:</strong> <span class="cm-coord-diary-ok">OK</span></p>'}
          ${report.content.missing.length ? `<details class="cm-coord-diary-issue"><summary><strong>Conteúdo:</strong> <span>${report.content.missing.length} aula(s) não executada(s)</span></summary>${dateList(report.content.missing)}</details>`
            : '<p><strong>Conteúdo:</strong> <span class="cm-coord-diary-ok">OK</span></p>'}
          ${grades.zero.length ? `<details class="cm-coord-diary-issue"><summary><strong>Média Bimestral Final:</strong> <span>${grades.zero.length} aluno(s) com média 0,0 · conferir lançamento</span></summary>${students(grades.zero)}</details>`
            : !grades.blank.length ? '<p><strong>Média Bimestral Final:</strong> <span class="cm-coord-diary-ok">OK</span></p>' : ""}
          ${grades.blank.length ? `<details class="cm-coord-diary-issue"><summary><strong>${grades.zero.length ? "Outras médias:" : "Média Bimestral Final:"}</strong> <span>${grades.blank.length} sem valor legível</span></summary>${students(grades.blank)}</details>` : ""}
          ${grades.belowSix.length ? `<details><summary>Estudantes abaixo de 6,0</summary>${students(grades.belowSix, true)}</details>` : ""}
          <p class="cm-note">${alerts ? `${alerts} ponto(s) para conferir: soma de chamadas, aulas e estudantes sinalizados. ` : ""}Transferidos e remanejados não entram na contagem. Média 0,0 também pode ser nota registrada.</p>
        </div></details>`;
    }).join("")}</div>` : "";
    return `<section class="cm-card cm-coord"><h3>Diários · conteúdo e frequência</h3>
      <p>${teacher ? `Professor: <strong>${escape(teacher)}</strong>.` : "Selecione um professor no SIAP e clique em Listar."}</p>
      <div class="cm-coord-stats"><div><strong>${rows.length}</strong><span>Diários listados</span></div>
        <div><strong>${subjects.size}</strong><span>Disciplinas</span></div><div><strong>${classrooms.size}</strong><span>Turmas</span></div></div>
      ${rows.length ? `<details class="cm-coord-pending"><summary>Ver diários <span>${rows.length}</span></summary>
        <ul class="cm-coord-snapshots">${rows.slice(0, 100).map((row) => `<li><strong>${escape(row.subject)} · ${escape(row.classroom)}</strong>
          <small>${escape(row.bimester)} · ${escape(row.series)} · ${escape(row.shift)}</small></li>`).join("")}</ul>
        ${rows.length > 100 ? '<p class="cm-note">Mostrando os primeiros 100 registros.</p>' : ""}</details>` : ""}
      ${rows.length ? `<button type="button" class="cm-btn cm-primary cm-full cm-coord-diary-review-button" data-coord-diary-review ${current?.running ? "disabled" : ""}>Conferir ${rows.length} diário(s) listados</button>` : ""}
      ${progress}${results}
      <p class="cm-note">Use os filtros do SIAP e clique em Listar. A conferência analisa os relatórios das turmas exibidas, sem alterar registros.</p>
    </section>`;
  }

  async function postDiarySelection(doc, eventTarget, eventArgument, signal) {
    const form = doc.querySelector("form#FormularioPrincipal") || doc.querySelector("form");
    if (!form) throw new Error("Formulário do SIAP não encontrado.");
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form)) if (typeof value === "string") params.append(name, value);
    params.set("__EVENTTARGET", eventTarget || "");
    params.set("__EVENTARGUMENT", eventArgument || "");
    const year = doc.getElementById("cphFuncionalidade_cphCampos_txtAnoLetivo");
    if (year?.name && year.value) params.set(year.name, year.value);
    params.set("ctl00$ctl00$scmMaster", `ctl00$ctl00$cphFuncionalidade$UpdatePanel1|${eventTarget}`);
    params.set("__ASYNCPOST", "true");
    const url = new URL(form.getAttribute("action") || location.pathname, location.href);
    if (url.origin !== location.origin) throw new Error("A listagem deve ser do SIAP aberto.");
    const response = await fetch(url.href, { method: "POST", credentials: "include", body: params, signal,
      headers: { "X-MicrosoftAjax": "Delta=true", "X-Requested-With": "XMLHttpRequest" } });
    if (!response.ok || new URL(response.url).origin !== location.origin)
      throw new Error("O SIAP não respondeu à seleção do diário.");
    return response;
  }

  async function diaryReport(row, signal) {
    if (!row.selectTarget || !/^Select\$\d+$/.test(row.selectArgument))
      throw new Error("Não foi possível selecionar esta turma na listagem.");
    const selection = await postDiarySelection(document, row.selectTarget, row.selectArgument, signal);
    const delta = await selection.text();
    if (!delta.startsWith("1|#|")) throw new Error("O SIAP não confirmou a seleção da turma.");
    const viewState = delta.match(/\|\d+\|hiddenField\|__VIEWSTATE\|([^|]+)\|/)?.[1];
    if (!viewState) throw new Error("O SIAP não devolveu os dados da turma selecionada.");
    const form = document.querySelector("form#FormularioPrincipal") || document.querySelector("form");
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form)) if (typeof value === "string") params.append(name, value);
    for (const match of delta.matchAll(/\|\d+\|hiddenField\|(__[A-Z0-9]+)\|([^|]*)\|/g))
      params.set(match[1], match[2]);
    params.set("__EVENTTARGET", "");
    params.set("__EVENTARGUMENT", "");
    params.set("ctl00$ctl00$cphFuncionalidade$btnNovo", "Visualizar");
    const opening = await fetch(new URL("/DiarioEscolarAcompanhamentoListagem.aspx", location.href), {
      method: "POST", credentials: "include", body: params, signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" }
    });
    if (!opening.ok || new URL(opening.url).origin !== location.origin ||
      !/NotasModeloEdicao\.aspx\?rel=true/i.test(await opening.text()))
      throw new Error("O SIAP não abriu o relatório da turma selecionada.");
    const url = new URL("/NotasModeloEdicao.aspx?rel=true", location.href);
    const reportResponse = await fetch(url.href, { credentials: "include", cache: "no-store", signal });
    if (!reportResponse.ok || new URL(reportResponse.url).origin !== location.origin ||
      !/html/i.test(reportResponse.headers.get("content-type") || ""))
      throw new Error("O SIAP não entregou o relatório da turma.");
    const html = Pdf.decodeDiaryPage(await reportResponse.text());
    return Pdf.extractDiaryHtml(new DOMParser().parseFromString(html, "text/html"));
  }

  async function runDiaryReview(body, page) {
    const { teacher, rows } = Dom.diaryList(document);
    if (!teacher || !rows.length) return;
    const scope = JSON.stringify([teacher, rows.map((row) => [row.bimester, row.series, row.shift, row.subject, row.classroom])]);
    diaryReview?.controller?.abort();
    const state = { scope, total: rows.length, done: 0, running: true, cancelled: false,
      results: [], controller: new AbortController() };
    diaryReview = state;
    mount(body, page);
    const norm = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    for (const row of rows) {
      if (state.controller.signal.aborted) break;
      try {
        const report = await diaryReport(row, state.controller.signal);
        if (norm(report.classroom) !== norm(row.classroom) || norm(report.subject) !== norm(row.subject) ||
          norm(report.teacher) !== norm(teacher)) throw new Error("O PDF recebido não corresponde ao professor, turma e disciplina selecionados.");
        state.results.push({ row, report });
      } catch (error) {
        if (state.controller.signal.aborted) break;
        state.results.push({ row, error: error.message || "Falha na leitura do diário." });
      }
      state.done++;
      mount(body, page);
    }
    state.running = false;
    state.cancelled = state.controller.signal.aborted;
    mount(body, page);
  }

  function peiListCard() {
    const { rows } = Dom.peiList(document);
    const classrooms = new Set(rows.map((row) => `${row.series}|${row.shift}|${row.classroom}`));
    return `<section class="cm-card cm-coord"><h3>Conferência do PEI</h3>
      <p>O SIAP lista estudantes da Etapa 1. A conferência por professor fica no relatório PEI por estudante e bimestre.</p>
      <div class="cm-coord-stats"><div><strong>${rows.length}</strong><span>Estudantes listados</span></div>
        <div><strong>${classrooms.size}</strong><span>Turmas</span></div><div><strong>1</strong><span>Etapa consultada</span></div></div>
      ${rows.length ? `<details class="cm-coord-pending"><summary>Ver estudantes <span>${rows.length}</span></summary>
        <ul class="cm-coord-snapshots">${rows.slice(0, 100).map((row) => `<li><strong>${escape(row.student)}</strong>
          <small>${escape(row.series)} · turma ${escape(row.classroom)} · ${escape(row.shift)}</small></li>`).join("")}</ul>
        ${rows.length > 100 ? '<p class="cm-note">Mostrando os primeiros 100 registros.</p>' : ""}</details>` : ""}
      <a class="cm-btn cm-primary cm-full" href="/RelatorioPlanoEducacionalIndividualizadoPEI.aspx">Conferir relatório PEI</a>
      <p class="cm-note">A listagem da Etapa 1 não comprova quais componentes curriculares foram preenchidos.</p>
    </section>`;
  }

  function pdfFindings(page, source) {
    const result = documentReview?.result;
    if (!result) return "";
    if (page === "coordinator-diary-report") {
      const difference = result.expectedHours !== null && result.taughtHours !== null
        ? Math.max(0, result.expectedHours - result.taughtHours) : null;
      return `<p><strong>${escape(result.teacher || "Professor não identificado")}</strong> · ${escape(result.subject || "Disciplina não identificada")}
        · turma ${escape(result.classroom || "não identificada")}</p>
        <div class="cm-coord-stats"><div><strong>${result.expectedHours ?? "—"}</strong><span>Horas previstas</span></div>
          <div><strong>${result.taughtHours ?? "—"}</strong><span>Ministradas</span></div>
          <div><strong>${difference ?? "—"}</strong><span>Diferença</span></div></div>
        ${result.blankCells ? '<p>O quadro contém campos “--”. Confira notas e situação dos estudantes no PDF.</p>' : ""}
        <p class="cm-note">A diferença de horas e os campos “--” precisam ser comparados ao calendário e ao bimestre exigível. Nota 0,0 é um valor lançado.</p>
        <a href="${escape(source)}" target="_blank" rel="noopener noreferrer">Abrir documento original ↗</a>`;
    }
    const findings = (item) => {
      const reviewed = item.analysis?.findings || [];
      return [...reviewed, ...(item.copiedFindings || []).filter((local) =>
        !reviewed.some((finding) => finding.field === local.field && finding.kind === local.kind))];
    };
    const needsReview = (item) => findings(item).length > 0;
    const matchesFilter = (item, filter) => filter === "missing" ? ["ausente", "parcial"].includes(item.status) :
      filter === "review" ? needsReview(item) : filter === "filled" ? item.status === "preenchido" : true;
    const totals = { missing: 0, review: 0, filled: 0 };
    for (const item of result) {
      for (const filter of Object.keys(totals)) if (matchesFilter(item, filter)) totals[filter]++;
    }
    const unread = result.filter((item) => item.status === "conferir").length;
    const visible = result.filter((item) => matchesFilter(item, peiFilter));
    const groups = new Map();
    for (const item of visible) {
      if (!groups.has(item.teacher)) groups.set(item.teacher, []);
      groups.get(item.teacher).push(item);
    }
    const labels = ["Expectativas de aprendizagem", "Conteúdos propostos", "Estratégias/Metodologias",
      "Procedimentos e instrumentos de avaliação"];
    return `<div class="cm-coord-stats cm-coord-pei-filters" role="group" aria-label="Filtrar planejamentos do PEI">${[
      ["filled", "Preenchidos"], ["review", "Precisam de revisão"], ["missing", "Não feitos"]
    ].map(([key, title]) => `<button type="button" data-coord-pei-filter="${key}" aria-pressed="${peiFilter === key}" ${totals[key] ? "" : "disabled"}>
      <strong>${totals[key]}</strong><span>${title}</span></button>`).join("")}</div>
      <p class="cm-note">${peiFilter === "all" ? "Mostrando todos os planejamentos." : `Mostrando ${visible.length} planejamento(s) de ${groups.size} professor(es). Clique novamente no filtro para ver todos.`} “Precisam de revisão” mostra somente erros com evidência; esses planejamentos também contam em “Preenchidos”.${unread ? ` ${unread} seção(ões) não tiveram os quatro textos extraídos automaticamente; isso não é erro do professor.` : ""}</p>
      <div class="cm-coord-reviews">${[...groups].map(([teacher, items]) => `<section class="cm-coord-review">
        <strong>${escape(teacher)}</strong>${items.map((item) => `<p><strong>${escape(item.subject)}</strong> · <span class="${needsReview(item) ? "cm-coord-pei-status-error" : item.status !== "ausente" && item.status !== "parcial" && item.analysis?.status === "manual" ? "cm-coord-pei-status-manual" : item.status === "preenchido" && item.analysis?.status === "clear" ? "cm-coord-pei-status-clear" : ""}">${
          item.status === "ausente" ? "planejamento não realizado (***)" : item.status === "parcial" ? "preenchimento parcial (***)" :
          needsReview(item) ? "erro concreto a conferir" :
          item.analysis?.status === "manual" ? "análise textual sem conclusão técnica" :
          item.status === "conferir" ? "extração automática incompleta" :
          item.analysis?.status === "clear" ? "sem alertas na análise" :
          documentReview?.analysisError ? "texto presente; análise textual indisponível" : "aguardando análise textual"}</span> ·
          <a href="${escape(source)}#page=${item.page}" target="_blank" rel="noopener noreferrer">página ${item.page} ↗</a>
          ${findings(item).length ? `<ul>${findings(item).map((finding) => `<li><strong>${escape({expectations:"Expectativas de aprendizagem",contents:"Conteúdos propostos",methodology:"Estratégias/Metodologias",evaluation:"Procedimentos e instrumentos de avaliação"}[finding.field] || "Texto")}: ${escape({coherence:"Incoerência evidente",language:"Erro ortográfico",irrelevant:"Trecho alheio ao PEI"}[finding.kind] || "Alerta")}</strong>
            “${escape(finding.evidence)}” — ${escape(finding.explanation)} <a href="${escape(source)}#page=${finding.page || item.page}" target="_blank" rel="noopener noreferrer">ver no PDF ↗</a></li>`).join("")}</ul>` : ""}
          ${item.analysis?.status === "manual" && item.analysis.reason ? `<small>${escape(item.analysis.reason)}</small>` : ""}
          ${item.fields.some((field) => field === "ausente") ? `<small>Sem texto: ${labels.filter((_, index) => item.fields[index] === "ausente").join(", ")}.</small>` : ""}</p>`).join("")}
        </section>`).join("")}</div>`;
  }

  function pdfReportCard(page) {
    const isPei = page === "coordinator-pei-report";
    const source = Pdf?.pdfUrl(document, location.href) || "";
    const selection = isPei ? Dom.peiReportSelection(document) : null;
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem(PENDING_PDF_KEY) || "null"); } catch {}
    if (!source && pending?.page === page && Date.now() - pending.at >= 30000) {
      try { sessionStorage.removeItem(PENDING_PDF_KEY); } catch {}
      documentReview = { page, url: "", running: false, error: "O SIAP não exibiu o PDF. Confira os filtros e tente novamente." };
      pending = null;
    }
    const state = documentReview?.page === page && documentReview?.url === source ? documentReview : null;
    const generating = !source && pending?.page === page && Date.now() - pending.at < 30000;
    const title = isPei ? "Conferência do PEI" : "Conferência do diário";
    const context = isPei ? `${selection.student || "Selecione o estudante"} · ${selection.bimester || "bimestre"}` :
      "Selecione professor, turma e disciplina no SIAP.";
    return `<section class="cm-card cm-coord"><h3>${title}</h3><p>${escape(context)}</p>
      <p class="cm-note">${source ? "Relatório do SIAP pronto para leitura." : generating ? "Gerando o PDF no SIAP…" : "Escolha os filtros do SIAP. Conferir também gera o PDF, se necessário."} ${isPei ? "A conferência textual envia o contexto pedagógico e os campos do professor ao serviço de IA." : ""}</p>
      <button class="cm-btn cm-primary cm-full" type="button" data-coord-pdf-review ${state?.running || generating ? "disabled" : ""}>${state?.running || generating ? "Conferindo…" : isPei ? "Conferir PEI com IA" : "Conferir"}</button>
      ${state?.running ? `<div class="cm-coord-progress"><strong>${state.done} de ${state.total || "?"} ${state.phase === "pei" ? "planejamento(s) analisado(s)" : "página(s) lida(s)"}</strong>
        <progress value="${state.done}" max="${state.total || 1}"></progress></div>
        <button class="cm-btn cm-full" type="button" data-coord-pdf-cancel>Cancelar leitura</button>` : ""}
      ${state?.error ? `<p class="cm-note" role="alert">${escape(state.error)}</p>` : ""}
      ${state?.analysisError ? `<p class="cm-note" role="alert">${escape(state.analysisError)}</p>` : ""}
      ${state?.result && !state.error ? `${state.running ? "" : `<div class="cm-coord-progress complete"><strong>${state.analysisError ? "Leitura do PDF concluída" : "Conferência concluída"}</strong>
        <progress value="1" max="1"></progress></div>`}${pdfFindings(page, source)}` : ""}
      ${source ? `<p><a href="${escape(source)}" target="_blank" rel="noopener noreferrer">Abrir PDF do SIAP ↗</a></p>` : ""}
      <p class="cm-note">O PDF é lido no navegador. Para analisar coerência e escrita, somente o contexto pedagógico e os textos dos campos são enviados ao serviço de IA do Assistente SIAP. Nenhum PEI é alterado.</p>
    </section>`;
  }

  async function startPdfReview(body, page) {
    if (!Pdf?.readPdf) {
      documentReview = { page, url: "", running: false, error: "O leitor de PDF não está disponível nesta instalação." };
      mount(body, page);
      return;
    }
    const url = Pdf?.pdfUrl(document, location.href) || "";
    if (!url) {
      const button = document.getElementById("cphFuncionalidade_btnVisualizarRelatorio");
      if (!button) return;
      const missing = page === "coordinator-pei-report" ? !Dom.peiReportSelection(document).student ||
        ["ddlComposicao", "ddlSerie", "ddlTurno", "ddlTurma"].some((name) => {
          const value = document.getElementById(`cphFuncionalidade_cphCampos_${name}`)?.value;
          return !value || /^(-?1|0)$/.test(value);
        }) :
        ["ddlComposicao", "ddlSerie", "ddlTurno", "ddlTurma", "ddlDisciplina"].some((name) => {
          const value = document.getElementById(`cphFuncionalidade_cphCampos_${name}`)?.value;
          return !value || /^(-?1|0)$/.test(value);
        });
      if (missing) {
        documentReview = { page, url: "", running: false, error: "Selecione os filtros obrigatórios no SIAP antes de conferir." };
        mount(body, page);
        return;
      }
      try { sessionStorage.setItem(PENDING_PDF_KEY, JSON.stringify({ page, at: Date.now() })); } catch {}
      button.click();
      mount(body, page);
      return;
    }
    const controller = new AbortController();
    peiFilter = "all";
    documentReview = { page, url, running: true, phase: "pdf", done: 0, total: 0, controller, result: null, error: "" };
    mount(body, page);
    try {
      const pages = await Pdf.readPdf(url, { signal: controller.signal, onProgress: (done, total) => {
        documentReview.done = done; documentReview.total = total; mount(body, page);
      } });
      documentReview.result = page === "coordinator-pei-report" ? Pdf.extractPei(pages) : Pdf.extractDiary(pages);
      if (page === "coordinator-pei-report" && !documentReview.result.length)
        documentReview.error = "O PDF não trouxe seções de professor legíveis. Confira o documento original.";
      if (page === "coordinator-pei-report" && !documentReview.error && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        documentReview.context = Pdf.extractPeiContext(pages);
        await analyzePeiTexts(body, page, documentReview);
      }
    } catch (error) { documentReview.error = error?.name === "AbortError" ? "Leitura cancelada." :
      (error?.message || "Não foi possível ler o PDF."); }
    documentReview.running = false;
    mount(body, page);
  }

  async function analyzePeiTexts(body, page, state) {
    const candidates = state.result.map((item, index) => ({ item, id: String(index + 1) }))
      .filter(({ item }) => item.status !== "ausente");
    state.phase = "pei"; state.done = 0; state.total = candidates.length;
    mount(body, page);
    for (let index = 0; index < candidates.length; index += 5) {
      if (state.controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
      const batch = candidates.slice(index, index + 5);
      const requestId = `pei_${Date.now()}_${index}`;
      state.requestId = requestId;
      let response;
      try { response = await chrome.runtime.sendMessage({ type:"ASSISTENTE_SIAP_COORDINATOR_REVIEW", requestId,
        payload:{ action:"coordinator_pei_review", context:state.context,
          sections:batch.map(({ item, id }) => ({ id, subject:item.subject, fields:item.fieldTexts })) } }); }
      catch { state.analysisError = "A conexão com a análise textual falhou. O PDF continua disponível para conferência."; break; }
      state.requestId = "";
      if (state.controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
      if (!response?.ok || !Array.isArray(response.reviews)) {
        state.analysisError = `A análise de coerência e escrita não terminou. ${response?.message || "Tente conferir novamente."}`;
        break;
      }
      for (const { item, id } of batch) {
        const analysis = response.reviews.find((entry) => entry.id === id);
        if (!analysis) continue;
        const fieldNames = ["expectations", "contents", "methodology", "evaluation"];
        item.analysis = { ...analysis, findings:(analysis.findings || []).map((finding) => {
          const fieldIndex = fieldNames.indexOf(finding.field);
          const normalized = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ").toLowerCase();
          const matched = item.fieldPageTexts?.[fieldIndex]?.find((entry) =>
            normalized(entry.text).includes(normalized(finding.evidence)));
          return { ...finding, page:matched?.page || item.fieldPages?.[fieldIndex]?.[0] || item.page };
        }) };
      }
      state.done += batch.length;
      mount(body, page);
    }
  }

  function attendanceReportCard() {
    const report = Dom.validationReport(document);
    const { scope, rows, overview } = report;
    const expected = rows.length ? rows.reduce((total, row) => total + row.expected, 0) : overview.expected;
    const planned = rows.length ? rows.reduce((total, row) => total + row.planned, 0) : overview.planned;
    const executed = rows.length ? rows.reduce((total, row) => total + row.executed, 0) : overview.executed;
    const context = [scope.series, scope.classroom, scope.subject].filter((value) => value &&
      !/^(selecione|todas?)$/i.test(value)).join(" · ");
    if ([expected, planned, executed].some((value) => value === null))
      return `<section class="cm-card cm-coord"><h3>Aulas, frequência e notas</h3>
        <p>Selecione turma e disciplina no SIAP e clique em Visualizar Relatório. O assistente lerá os totais exibidos.</p>
        <p class="cm-note">A aba Descritivo do SIAP mostra a diferença entre aulas previstas, planejadas e executadas, além da média de presença.</p></section>`;
    const notPlanned = Math.max(0, expected - planned);
    const notExecuted = rows.length ? rows.reduce((total, row) => total + row.notExecuted, 0) : Math.max(0, expected - executed);
    return `<section class="cm-card cm-coord"><h3>Acompanhamento da turma</h3>
      <p class="cm-note">Fonte: relatório do SIAP${context ? ` · ${escape(context)}` : ""}.</p>
      <div class="cm-coord-stats"><div><strong>${expected}</strong><span>Previstas</span></div>
        <div><strong>${planned}</strong><span>Planejadas</span></div><div><strong>${executed}</strong><span>Executadas</span></div></div>
      <p><strong>${notPlanned}</strong> aula(s) de diferença entre previstas e planejadas.</p>
      <p><strong>${notExecuted}</strong> aula(s) sem execução registrada no relatório.</p>
      ${rows.length ? `<p>Presença média dos estudantes: <strong>${escape(rows.map((row) => `${row.subject}: ${row.attendance}`).join(" · "))}</strong>.</p>`
        : '<p class="cm-note">Abra Descritivo no SIAP para conferir a média de presença.</p>'}
      <p class="cm-note">Estes totais não indicam, sozinhos, atraso, chamada não feita ou professor responsável. O relatório de resultados por estudante também não comprova ausência de lançamento de nota.</p>
      <p class="cm-note">Próxima etapa: vincular turma e disciplina ao diário do professor e conferir frequência e notas nas fontes específicas antes de apontar pendências por docente.</p>
    </section>`;
  }

  function otherPage(page) {
    if (page === "coordinator-attendance-report") return attendanceReportCard();
    if (page === "coordinator-diary") return diaryListCard();
    if (page === "coordinator-pei") return peiListCard();
    if (page === "coordinator-diary-report" || page === "coordinator-pei-report") return pdfReportCard(page);
    if (page === "coordinator-lesson") {
      const lesson = Dom.lessonDetail(document);
      if (!lesson) return `<section class="cm-card cm-coord"><h3>Conferência da aula</h3><p>O SIAP ainda não mostrou os campos da aula.</p></section>`;
      return `<section class="cm-card cm-coord"><h3>${escape(lesson.subject)} · turma ${escape(lesson.classroom)} · aula ${escape(lesson.number)}</h3>
        <p><strong>Metodologia</strong><br>${escape(lesson.methodology || "Não preenchida")}</p>
        <p><strong>Avaliação</strong><br>${escape(lesson.evaluation || "Não preenchida")}</p>
        <p class="cm-note">${lesson.validated ? "Esta aula está marcada como validada no SIAP." : "Esta aula ainda não está validada. A observação e a confirmação ficam no próprio formulário do SIAP."}</p></section>`;
    }
    const notes = {
      "coordinator-attendance-report": "O relatório de validação das aulas e frequências depende da seleção de turma e disciplina.",
      "coordinator-frequency-report": "O relatório de frequência por disciplina depende de período, turma e disciplina.",
      "coordinator-results-report": "O relatório de resultados é filtrado por turma e aluno. Nota zero não indica, por si só, ausência de lançamento."
    };
    return `<section class="cm-card cm-coord"><h3>${escape(Dom.PAGES[page])}</h3><p>${escape(notes[page] || "Consulte os registros no SIAP.")}</p></section>`;
  }

  function mount(body, page) {
    if (!body || !Dom.PAGES[page]) return;
    const activeArea = page.includes("pei") ? "coordinator-pei" : page.includes("diary") || page.includes("attendance-report")
      ? "coordinator-diary" : "coordinator-planning";
    body.innerHTML = `<nav class="cm-coord-areas" aria-label="Áreas da coordenação">${AREAS.map(([name, url, area]) =>
      `<a href="${url}" ${activeArea === area ? 'aria-current="page"' : ""}>${escape(name)}</a>`).join("")}</nav>
      ${page === "coordinator-planning" ? planningDetail() : page === "coordinator-planning-list" ? planningOverview() : page === "coordinator-home" ? homeOverview() : otherPage(page)}
      <nav class="cm-card cm-coord-nav" aria-label="Áreas da coordenação"><h3>Abrir no SIAP</h3>${LINKS.map(([label, url]) =>
        `<a href="${url}">${escape(label)} ↗</a>`).join("")}</nav>`;
    body.querySelector("[data-coord-pdf-review]")?.addEventListener("click", () => startPdfReview(body, page));
    body.querySelector("[data-coord-diary-review]")?.addEventListener("click", () => runDiaryReview(body, page));
    body.querySelector("[data-coord-diary-cancel]")?.addEventListener("click", () => diaryReview?.controller?.abort());
    body.querySelector("[data-coord-pdf-cancel]")?.addEventListener("click", () => {
      documentReview?.controller?.abort();
      if (documentReview?.requestId) chrome.runtime.sendMessage({ type:"ASSISTENTE_SIAP_AI_DRAFT_CANCEL",
        requestId:documentReview.requestId }).catch(() => {});
    });
    body.querySelectorAll("[data-coord-pei-filter]").forEach((button) => button.addEventListener("click", () => {
      peiFilter = peiFilter === button.dataset.coordPeiFilter ? "all" : button.dataset.coordPeiFilter;
      mount(body, page);
    }));
    if ((page === "coordinator-pei-report" || page === "coordinator-diary-report") && Pdf?.pdfUrl(document, location.href)) {
      let pending = null;
      try { pending = JSON.parse(sessionStorage.getItem(PENDING_PDF_KEY) || "null"); } catch {}
      if (pending?.page === page && Date.now() - pending.at < 30000) {
        try { sessionStorage.removeItem(PENDING_PDF_KEY); } catch {}
        queueMicrotask(() => startPdfReview(body, page));
      }
    }
    body.querySelector("[data-coord-scan]")?.addEventListener("click", () => runScan(body, page));
    body.querySelector("[data-coord-cancel]")?.addEventListener("click", () => scan?.controller.abort());
    body.querySelector("[data-coord-review]")?.addEventListener("click", () => runReview(body, page));
    body.querySelector("[data-coord-pending]")?.addEventListener("toggle", (event) => { pendingExpanded = event.target.open; });
    body.querySelector("[data-coord-review-stop]")?.addEventListener("click", () => {
      review?.controller?.abort();
      if (review?.requestId) chrome.runtime.sendMessage({ type: "ASSISTENTE_SIAP_AI_DRAFT_CANCEL", requestId: review.requestId }).catch(() => {});
    });
    body.querySelectorAll("[data-coord-observation]").forEach((field) => field.addEventListener("input", () => {
      const item = review?.items.find((entry) => entry.id === field.dataset.coordObservation);
      if (item) item.observation = field.value.slice(0, 800);
    }));
    body.querySelector("[data-coord-all-observations]")?.addEventListener("change", (event) => {
      for (const item of review?.items || []) if (item.verdict === "observe") item.includeObservation = event.target.checked;
      mount(body, page);
    });
    body.querySelector("[data-coord-all-manual]")?.addEventListener("change", (event) => {
      for (const item of review?.items || []) if (item.verdict === "manual") item.manualApproved = event.target.checked;
      mount(body, page);
    });
    body.querySelectorAll("[data-coord-approve-manual]").forEach((field) => field.addEventListener("change", () => {
      const item = review?.items.find((entry) => entry.id === field.dataset.coordApproveManual);
      if (item) item.manualApproved = field.checked;
      mount(body, page);
    }));
    body.querySelectorAll("[data-coord-include-observation]").forEach((field) => field.addEventListener("change", () => {
      const panel = body.closest?.("#assistente-siap-panel");
      const panelScroll = panel?.scrollTop;
      const reviewScroll = field.closest(".cm-coord-reviews")?.scrollTop;
      const item = review?.items.find((entry) => entry.id === field.dataset.coordIncludeObservation);
      if (item) item.includeObservation = field.checked;
      mount(body, page);
      const replacement = [...body.querySelectorAll("[data-coord-include-observation]")]
        .find((entry) => entry.dataset.coordIncludeObservation === field.dataset.coordIncludeObservation);
      replacement?.focus({ preventScroll: true });
      const reviewList = body.querySelector(".cm-coord-reviews");
      if (reviewList && reviewScroll !== undefined) reviewList.scrollTop = reviewScroll;
      if (panelScroll !== undefined) panel.scrollTop = panelScroll;
    }));
    body.querySelector("[data-coord-approve]")?.addEventListener("click", () => approveReview(body, page));
    body.querySelector("[data-coord-refresh]")?.addEventListener("click", () => location.reload());
    body.querySelector("[data-coord-pause]")?.addEventListener("click", () => {
      if (review?.saving) { review.pauseRequested = true; mount(body, page); }
    });
    body.querySelector("[data-coord-save-cancel]")?.addEventListener("click", () => {
      if (review?.saving || review?.paused) {
        review.cancelRequested = true;
        if (review.paused) { review.paused = false; review.cancelled = true; }
        mount(body, page);
      }
    });
  }

  window.SiapCoordinatorPanel = Object.freeze({ mount });
  if (typeof module === "object" && module.exports) module.exports = Object.freeze({
    saveResponseConfirms, refreshPlanningCalendar, approvalStatus, validationAvailability,
    eligibleBulkLessons, runReview, approveReview
  });
})();
