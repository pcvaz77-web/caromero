(() => {
  "use strict";
  const Dom = window.SiapCoordinatorDom;
  const Pdf = window.SiapCoordinatorPdf;
  const STORE_KEY = "assistenteSiapCoordinatorPlanningV1";
  const REVIEW_KEY = "assistenteSiapCoordinatorReviewV1";
  const ACTIVE_REVIEW_SCOPE_KEY = "assistenteSiapCoordinatorActiveReviewScopeV1";
  const PENDING_PDF_KEY = "assistenteSiapCoordinatorPendingPdfV1";
  const PLANNING_NAV_KEY = "assistenteSiapCoordinatorPlanningNavigationV1";
  const navigationPage = `${Date.now()}-${Math.random()}`;
  const PLAN_URL = "/PlanejamentoProfessorEscolaListagem.aspx";
  const DETAIL_URL = "/PlanejamentoProfessorEscolaEdicao.aspx";
  const LESSON_URL = "/PlanejamentoProfessorPlanejamentoAulaEdicao.aspx";
  let scan = null;
  let planningNavigationError = "";
  let selectedPlanningTeachers = new Set();
  let planningSelectionScope = "";
  let paidOnlyNotice = false;
  let review = null;
  let planningGuidance = "";
  let planningGuidanceScope = "";
  let documentReview = null;
  let peiPdfDownload = null;
  let diaryReview = null;
  let diarySearch = null;
  let diaryCompositions = null;
  let diaryPicker = { school: "", teacher: "", bimester: "", notice: "", requestedCompositions: new Set(),
    composition: new Set(), series: new Set(), shift: new Set(), subject: new Set() };
  let diaryPickerOpen = true;
  let diaryCompositionOpen = false;
  let peiFilter = "all";
  let pendingExpanded = false;
  let coordinatorLicense = null;
  function oldDiaryContentDate(value, today = new Date()) {
    const [day, month, year] = value.split("/").map(Number);
    if (!day || !month || !year) return false;
    const cutoff = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    return cutoff - Date.UTC(year, month - 1, day) >= 45 * 86400000;
  }
  const trialRuns = new Map();
  const TRIAL_RUNS_KEY = "assistenteSiapCoordinatorTrialRunsV1";
  function getTrialRun(key) {
    if (trialRuns.has(key)) return trialRuns.get(key);
    try {
      const saved = JSON.parse(sessionStorage.getItem(TRIAL_RUNS_KEY) || "{}");
      if (saved[key]?.at > Date.now() - 6 * 3600000) return saved[key].id;
    } catch {}
    return crypto.randomUUID();
  }
  function rememberTrialRun(key, id) {
    trialRuns.set(key, id);
    try {
      const saved = JSON.parse(sessionStorage.getItem(TRIAL_RUNS_KEY) || "{}");
      saved[key] = { id, at: Date.now() };
      sessionStorage.setItem(TRIAL_RUNS_KEY, JSON.stringify(saved));
    } catch {}
  }
  function finishTrialRun(key) {
    trialRuns.delete(key);
    try {
      const saved = JSON.parse(sessionStorage.getItem(TRIAL_RUNS_KEY) || "{}");
      delete saved[key];
      sessionStorage.setItem(TRIAL_RUNS_KEY, JSON.stringify(saved));
    } catch {}
  }
  const trialNames = { coordinator_planning: "Planejamentos", coordinator_diary: "Diários", coordinator_pei: "PEI" };
  async function beginConference(feature, scope) {
    const key = `${feature}|${scope}`;
    const runId = getTrialRun(key);
    rememberTrialRun(key, runId);
    const response = await chrome.runtime.sendMessage({ type: "ASSISTENTE_SIAP_COORDINATOR_REVIEW",
      payload: { action: "coordinator_trial_start", feature, runId } });
    if (response?.license) coordinatorLicense = response.license;
    if (!response?.ok) throw new Error(response?.code === "free_limit_reached"
      ? `Teste grátis de ${trialNames[feature]} encerrado: os 2 usos desta área foram utilizados. Os usos das outras áreas continuam independentes.`
      : response?.message || "Não foi possível iniciar a conferência. Tente novamente.");
    return { runId, key };
  }
  function trialCard() {
    if (coordinatorLicense?.mode !== "external" || coordinatorLicense?.status !== "free") return "";
    const uses = coordinatorLicense.coordinatorFreeUses || {};
    const exhausted = ["planning", "diary", "pei"].every((key) => Number(uses[key] ?? 2) <= 0);
    return `<section class="cm-card cm-coord cm-coord-trial"><h3>Teste grátis da coordenação</h3><div class="cm-coord-stats">${[
      ["planning", "Planejamentos"], ["diary", "Diários"], ["pei", "PEI"]
    ].map(([key, label]) => `<div><strong>${Math.max(0, Number(uses[key] ?? 2))}</strong><span>${label} · uso(s) restante(s)</span></div>`).join("")}</div>${exhausted ? `<p class="cm-coord-paid-only" role="alert">SEU TESTE GRÁTIS TERMINOU. OS 2 USOS DE CADA ÁREA FORAM UTILIZADOS.</p>${salesActions()}` : ""}</section>`;
  }
  const freeCoordinator = () => coordinatorLicense?.mode === "external" && coordinatorLicense?.status === "free";
  function salesActions() {
    const plansUrl = new URL("https://sistemacarometro.com.br/assistente-siap#planos");
    const whatsappUrl = new URL("https://wa.me/5561998971069");
    whatsappUrl.searchParams.set("text", "Olá! Quero contratar o Assistente SIAP diretamente com o proprietário.");
    return `<div class="cm-sales-actions"><a class="cm-btn cm-sales-plans-link" href="${plansUrl.href}" target="_blank" rel="noopener noreferrer">VER PLANOS</a><a class="cm-btn cm-sales-owner-link" href="${whatsappUrl.href}" target="_blank" rel="noopener noreferrer" aria-label="Fale conosco pelo WhatsApp para comprar diretamente com o dono">COMPRE DIRETO COM O DONO</a></div>`;
  }
  function expiringGrantCard() {
    const license = coordinatorLicense;
    const days = Number(license?.daysRemaining);
    if (license?.mode !== "carometro" || license.active !== true || license.permanent === true ||
      license.daysRemaining == null || !Number.isFinite(days) || days < 1 || days > 3) return "";
    return `<section class="cm-card cm-license cm-license-warning"><h3>Acesso concedido pelo Carômetro</h3><span class="cm-badge cm-green">${days} dia(s) restante(s)</span><p>Sua concessão termina em breve. Peça a renovação ao responsável ou escolha um plano individual.</p>${salesActions()}</section>`;
  }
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
    const header = document.getElementById?.("FormularioPrincipal")?.innerText || "";
    const year = header.match(/Ano base\/Semestre:\s*(\d{4}\/\d)/)?.[1] || "ano-atual";
    const lines = header.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const siapLine = lines.findIndex((line) => line === "SIAP");
    const school = siapLine >= 0 ? lines[siapLine + 1] : location.host;
    return `${year}|${String(school || location.host).slice(0, 100)}`;
  }
  function coordinatorExportButtons() {
    return `<div class="cm-cre-downloads" role="group" aria-label="Baixar relatório pedagógico">
      <button type="button" class="cm-btn cm-primary cm-cre-download" data-coord-export="pdf">Baixar PDF organizado</button>
      <button type="button" class="cm-btn cm-primary cm-cre-download" data-coord-export="xlsx">Baixar planilha Excel</button>
      <button type="button" class="cm-btn cm-primary cm-cre-download" data-coord-export="csv">Baixar CSV para planilha</button>
    </div>`;
  }
  function coordinatorExportData(page) {
    const exporter = window.SiapCoordinatorExport;
    const school = schoolKey().split("|").slice(1).join("|") || "Escola atual";
    const today = new Date();
    if (page === "coordinator-planning-list" && scan && !scan.running && !scan.cancelled && scan.completed) {
      return {rows:exporter.planningRows(scan.results.filter((item) => !item.error), school, scan.period,
        Dom.planningList(document).shift), meta:{area:"Planejamento", school, period:scan.period || "Período do SIAP", today}};
    }
    if (page === "coordinator-planning" && review?.items?.length && !review.running && !review.error) {
      const plan = Dom.planning(document);
      if (!plan || review.scope !== reviewScope(plan)) return null;
      const rows = exporter.planningRows([{teacher:plan.teacher, shift:plan.shift, lessons:plan.lessons}],
        plan.school || school, plan.period, plan.shift);
      return {rows, meta:{area:"Planejamento", school:plan.school || school, period:plan.period, today}};
    }
    if (page === "coordinator-diary" && diaryReview?.results?.length && !diaryReview.running &&
      !diaryReview.cancelled && diaryReview.results.every((item) => item.report && !item.error)) {
      const teacher = diarySearch?.teacherName || Dom.diaryList(document).teacher;
      const period = diaryOptions(document, "bimester").find((option) => option.value === diaryPicker.bimester)?.label ||
        diaryReview.results[0].row.bimester;
      return {rows:exporter.diaryRows(diaryReview.results, school, teacher),
        meta:{area:"Diário", school, period, today}};
    }
    if (page === "coordinator-pei-report" && documentReview?.result && !documentReview.running &&
      !documentReview.error && !documentReview.analysisError) {
      const selection = Dom.peiReportSelection(document);
      return {rows:exporter.peiRows(documentReview.result, school, selection),
        meta:{area:"PEI", school, period:selection.bimester, today}};
    }
    return null;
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
  function savedReviews() {
    try {
      const entries = JSON.parse(sessionStorage.getItem(REVIEW_KEY) || "{}");
      return entries && typeof entries === "object" && !Array.isArray(entries) ? entries : {};
    } catch { return {}; }
  }
  function saveReviewSnapshot() {
    if (!review?.scope || review.items?.length !== review.total ||
      review.error && review.errorPhase === "review") return;
    try {
      const entries = savedReviews();
      const now = Date.now();
      entries[review.scope] = { scope: review.scope, total: review.total, items: review.items,
        savedIds: review.savedIds || [], pendingIds: review.pendingIds || [], saved: review.saved || 0,
        saveTotal: review.saveTotal || 0, complete: !!review.complete, paused: !!review.paused,
        cancelled: !!review.cancelled, error: review.error || "", errorPhase: review.errorPhase || "", at: now };
      const recent = Object.entries(entries).filter(([, entry]) => entry?.at > now - 6 * 3600000)
        .sort((a, b) => b[1].at - a[1].at).slice(0, 12);
      sessionStorage.setItem(REVIEW_KEY, JSON.stringify(Object.fromEntries(recent)));
    } catch { /* A conferência atual permanece disponível mesmo sem armazenamento. */ }
  }
  function clearReviewSnapshot(scope) {
    try {
      const entries = savedReviews();
      delete entries[scope];
      sessionStorage.setItem(REVIEW_KEY, JSON.stringify(entries));
    } catch { /* A tela atual pode continuar sem armazenamento. */ }
  }
  function restoreReviewSnapshot(report) {
    const scope = reviewScope(report);
    if (review?.scope === scope) return;
    const saved = savedReviews()[scope];
    if (!saved || saved.at <= Date.now() - 6 * 3600000 || !Array.isArray(saved.items) ||
      !Number.isInteger(saved.total) || saved.total < 1 || saved.total > 120 ||
      saved.items.length !== saved.total || saved.errorPhase === "review" || !Array.isArray(saved.savedIds)) return;
    const lessons = new Map(report.lessons.filter((lesson) => lesson.planId)
      .map((lesson) => [lesson.planId, lesson]));
    const savedIds = new Set(saved.savedIds);
    if (savedIds.size !== saved.savedIds.length || saved.total !== report.lessons.filter((lesson) => lesson.state === "waiting").length + savedIds.size ||
      saved.items.some((item) => !item?.id || !lessons.has(item.id) ||
        (savedIds.has(item.id) ? !["validated", "observed"].includes(lessons.get(item.id).state) : lessons.get(item.id).state !== "waiting")) ||
      new Set(saved.items.map((item) => item.id)).size !== saved.items.length) return;
    review = { ...saved, scope, running: false, saving: false, requestId: "", controller: null };
  }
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
    const scope = reviewScope(report);
    if (planningGuidanceScope !== scope) {
      planningGuidanceScope = scope;
      planningGuidance = "";
    }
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
    const reviewPercent = current?.total ? Math.round(items.length / current.total * 100) : 0;
    return `<h4>Conferência dos planejamentos</h4>
      <p class="cm-note">O assistente abre as aulas vermelhas para analisar metodologia, avaliação, habilidade e conteúdo. A sugestão de IA é uma prévia para a decisão do coordenador.</p>
      <label class="cm-coord-guidance"><strong>Como você quer a análise? <span>(opcional)</span></strong><textarea data-coord-guidance rows="4" maxlength="1200" ${current?.running || current?.saving ? "disabled" : ""} placeholder="Ex.: Faça uma análise mais simples. Ou descreva os critérios técnicos que quer aplicar à metodologia e à avaliação.">${escape(planningGuidance)}</textarea><small>Vale para a próxima conferência deste professor. Mesmo na análise simples, o assistente aponta erros de escrita, frases deslocadas e incoerência com a habilidade.</small></label>
      <button type="button" class="cm-btn cm-primary" data-coord-review ${!waiting.length || current?.running || scan?.running ? "disabled" : ""}>Conferir ${waiting.length} aula(s) planejada(s)</button>
      ${current ? `<p class="cm-note" role="status">${current.running ? `Conferindo: ${items.length} de ${current.total} aula(s). ${current.opened || 0} aula(s) lida(s) no SIAP.` : `Conferência: ${items.length} de ${current.total} aula(s).`} ${current.retryMessage ? escape(current.retryMessage) : current.error ? `${current.errorPhase === "save" ? "Validação" : "Conferência"} interrompida: ${escape(current.error)}` : current.complete ? "Validação concluída." : current.cancelled ? "Validação cancelada." : current.paused ? "Validação pausada." : reviewReady ? "Pronta para validação." : escape(availability.message)}</p>${current.running || current.errorPhase === "review" ? `<button type="button" class="cm-btn" data-coord-review-reset>${current.running ? "Cancelar conferência" : "Limpar conferência interrompida"}</button>` : ""}${current.complete ? '<button type="button" class="cm-btn" data-coord-refresh>Atualizar contagem no SIAP</button>' : ""}` : ""}
      ${current ? `<div class="cm-coord-diary-progress cm-coord-planning-progress"><strong>${reviewPercent}% conferido</strong><div class="cm-coord-diary-track" role="progressbar" aria-label="Progresso da conferência dos planejamentos" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${reviewPercent}"><span style="width:${reviewPercent}%"></span></div></div>` : ""}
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
    if (planningNavigationError) return `<section class="cm-card cm-coord"><h3>Planejamentos</h3><p class="cm-coord-scan-failures" role="alert">${escape(planningNavigationError)}</p><a href="${PLAN_URL}">Voltar à lista de professores</a></section>`;
    const report = Dom.planning(document);
    if (!report) return `<section class="cm-card"><h3>Planejamentos</h3><p>Carregando o calendário do SIAP…</p></section>`;
    capturePlanning(report);
    restoreReviewSnapshot(report);
    try { sessionStorage.setItem(ACTIVE_REVIEW_SCOPE_KEY, reviewScope(report)); } catch {}
    const tasks = report.lessons.filter((lesson) => ["missing", "waiting"].includes(lesson.state));
    return `<section class="cm-card cm-coord"><h3>${escape(report.teacher)}</h3><p>Período: ${escape(report.period)}</p>
      ${stats(report.counts)}
      <p class="cm-note">O SIAP mostra número da aula; a data só deve aparecer após conferência com o calendário escolar.</p>
      <details class="cm-coord-pending" data-coord-pending ${pendingExpanded ? "open" : ""}><summary>Pendências deste professor <span>${tasks.length}</span></summary>${taskList(tasks)}</details>
      ${reviewCard(report)}
      ${review?.scope === reviewScope(report) && review.items?.length && !review.running && !review.error ? coordinatorExportButtons() : ""}</section>`;
  }

  function planningOverview() {
    const listing = Dom.planningList(document);
    const picker = document.getElementById("cphFuncionalidade_cphCampos_ddlProfessor");
    const allTeachers = [...new Map([...(picker?.options || [])]
      .filter((option) => comparable(option.textContent) !== "SELECIONE")
      .map((option) => String(option.textContent || "").replace(/^\s*\d+\s*-\s*/, "").trim())
      .filter(Boolean).map((name) => [comparable(name), name])).entries()];
    const selectionScope = `${schoolKey()}|${listing.shift}`;
    if (planningSelectionScope !== selectionScope) {
      planningSelectionScope = selectionScope;
      selectedPlanningTeachers = new Set();
      scan = null;
    }
    const available = new Set(allTeachers.map(([key]) => key));
    selectedPlanningTeachers = new Set([...selectedPlanningTeachers].filter((key) => available.has(key)));
    const currentScan = freeCoordinator() ? null : scan;
    const results = currentScan?.results || [];
    const pendingTeachers = results.filter((item) => item.counts &&
      (Number(item.counts.missing || 0) > 0 || Number(item.counts.waiting || 0) > 0));
    const failedTeachers = results.filter((item) => item.error);
    const totals = { missing: 0, waiting: 0 };
    for (const item of results) if (item.counts) for (const key of Object.keys(totals)) totals[key] += Number(item.counts[key] || 0);
    const completed = results.filter((item) => item.counts).length;
    const withoutCalendar = results.filter((item) => item.noCalendar).length;
    const processed = currentScan ? Math.min(currentScan.total, currentScan.completed + currentScan.failures) : 0;
    const progress = currentScan?.total ? Math.round(processed / currentScan.total * 100) : 0;
    const scanFinished = !!currentScan && !currentScan.running && !currentScan.cancelled &&
      currentScan.total > 0 && processed === currentScan.total;
    const hasShift = !["", "Selecione"].includes(listing.shift);
    const canScan = hasShift && selectedPlanningTeachers.size > 0;
    const lessonLines = (tasks) => tasks.length ? `<ul class="cm-coord-school-lessons">${tasks.map((task) =>
      `<li>${escape(task.subject)} · turma ${escape(task.classroom)} · aula ${escape(task.number)}</li>`).join("")}</ul>` : "";
    return `<section class="cm-card cm-coord"><h3>Acompanhamento da escola</h3>
      <p>Selecione o turno e marque os professores que deseja analisar. A análise usa o período exibido pelo SIAP para o primeiro professor selecionado e compara o mesmo período nos demais.</p>
      ${hasShift ? `<div class="cm-coord-teacher-picker"><div class="cm-coord-teacher-picker-title"><strong>Professores para analisar</strong><span>${selectedPlanningTeachers.size} de ${allTeachers.length} selecionado(s)</span></div>
        ${allTeachers.length ? `<div class="cm-coord-teacher-picker-actions"><button type="button" data-coord-teachers-all ${currentScan?.running ? "disabled" : ""}>Selecionar todos</button><button type="button" data-coord-teachers-none ${!selectedPlanningTeachers.size || currentScan?.running ? "disabled" : ""}>Limpar seleção</button></div>
        <div class="cm-coord-teacher-options">${allTeachers.map(([key, name]) => `<label><input type="checkbox" data-coord-teacher="${escape(key)}" ${selectedPlanningTeachers.has(key) ? "checked" : ""} ${currentScan?.running ? "disabled" : ""}><span>${escape(name)}</span></label>`).join("")}</div>` : '<p class="cm-note">O SIAP não apresentou professores para este turno.</p>'}</div>` : '<p class="cm-note">Selecione um turno para ver os professores.</p>'}
      <button type="button" class="cm-btn cm-primary cm-full" data-coord-scan ${!canScan || currentScan?.running ? "disabled" : ""}>${currentScan?.running ? "Analisando…" : `Analisar ${selectedPlanningTeachers.size} professor(es) selecionado(s)`}</button>
      <div class="cm-coord-stats cm-coord-pending-stats" aria-label="Pendências de planejamento">
        <div><strong>${totals.missing}</strong><span>Sem plano</span></div>
        <div><strong>${totals.waiting}</strong><span>A validar</span></div>
      </div>
      <p class="cm-note">${completed} de ${currentScan?.total || selectedPlanningTeachers.size} professor(es) consultado(s) nesta análise${currentScan?.period ? ` · período ${escape(currentScan.period)}` : ""}.${withoutCalendar ? ` ${withoutCalendar} sem quadradinhos no SIAP, ignorado(s).` : ""} Os totais acima incluem somente os calendários com aulas reconhecidas.</p>
      ${freeCoordinator() && paidOnlyNotice ? `<p class="cm-coord-paid-only" role="alert">ESSE RECURSO ESTÁ DISPONÍVEL SOMENTE NO PLANO PAGO</p>${salesActions()}` : ""}
      ${currentScan ? `<div class="cm-coord-scan-progress"><div class="cm-coord-scan-progress-label"><strong>Progresso da consulta</strong><span>${processed} de ${currentScan.total} · ${progress}%</span></div><div class="cm-coord-scan-progress-track" role="progressbar" aria-label="Progresso da consulta dos professores" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div></div><p class="cm-note${scanFinished ? " cm-coord-scan-complete" : ""}" role="status">${currentScan.running ? "Analisando" : currentScan.cancelled ? "Análise interrompida" : currentScan.failures ? "Consulta finalizada com pendências" : "Análise concluída"}: ${currentScan.completed}/${currentScan.total} professor(es) · ${currentScan.skipped || 0} sem calendário de aulas · ${currentScan.failures} não conferido(s).</p>${currentScan.failures ? '<p class="cm-note">Os totais acima são parciais. Os professores não conferidos não entraram na contagem.</p>' : ""}${currentScan.error && !failedTeachers.length ? `<p class="cm-note">Falha ao listar professores: ${escape(currentScan.error)}</p>` : ""}${currentScan.running ? '<button type="button" class="cm-btn cm-full" data-coord-cancel>Parar análise</button>' : ""}` : ""}
      ${scanFinished && !failedTeachers.length ? coordinatorExportButtons() : ""}
      ${failedTeachers.length ? `<div class="cm-coord-scan-failures" role="alert"><strong>Professores não conferidos · ${failedTeachers.length}</strong><ul>${failedTeachers.map((item) => `<li><b>${escape(item.teacher)}</b><span>${escape(item.error)}</span></li>`).join("")}</ul></div>` : ""}
      ${planningNavigationError ? `<p class="cm-coord-scan-failures" role="alert">${escape(planningNavigationError)}</p>` : ""}
      ${pendingTeachers.length ? `<h4>Professores com pendências · ${pendingTeachers.length}</h4><div class="cm-coord-school-list">${pendingTeachers.map((item) => {
        const missing = (item.tasks || []).filter((task) => task.state === "missing");
        const waiting = (item.tasks || []).filter((task) => task.state === "waiting");
        return `<div class="cm-coord-school-teacher"><details><summary><strong>${escape(item.teacher)}</strong><span>${item.counts.missing || 0} sem plano · ${item.counts.waiting || 0} a validar</span></summary>
          <div class="cm-coord-school-detail">${missing.length ? `<b>Sem planejamento · ${missing.length}</b>${lessonLines(missing)}` : ""}${waiting.length ? `<b>Aguardando validação · ${waiting.length}</b>${lessonLines(waiting)}` : ""}
          </div></details><button type="button" class="cm-btn cm-coord-open-calendar" data-coord-open-teacher="${escape(item.teacher)}">Abrir calendário ↗</button></div>`;
      }).join("")}</div>` : currentScan && !currentScan.running && !currentScan.failures ? '<p class="cm-note">Nenhum professor com planejamento pendente neste período.</p>' : ""}
    </section>`;
  }

  function pendingPlanningNavigation() {
    try {
      const pending = JSON.parse(sessionStorage.getItem(PLANNING_NAV_KEY) || "null");
      if (pending?.teacher && pending.at > Date.now() - 120000) return pending;
      if (pending) sessionStorage.removeItem(PLANNING_NAV_KEY);
    } catch {}
    return null;
  }

  function stopPlanningNavigation(body, page, message) {
    try { sessionStorage.removeItem(PLANNING_NAV_KEY); } catch {}
    planningNavigationError = message;
    if (body) mount(body, page);
  }

  function openPlanningTeacher(body, page, teacher) {
    if (page !== "coordinator-planning-list" || scan?.running ||
      !scan?.results.some((item) => comparable(item.teacher) === comparable(teacher) && item.counts)) return;
    const picker = document.getElementById("cphFuncionalidade_cphCampos_ddlProfessor");
    const option = [...(picker?.options || [])].find((item) =>
      comparable(String(item.textContent || "").replace(/^\s*\d+\s*-\s*/, "")) === comparable(teacher));
    const listButton = document.getElementById("cphFuncionalidade_btnListar");
    if (!option || !listButton) {
      stopPlanningNavigation(body, page, `Não foi possível localizar ${teacher} nos filtros do SIAP.`);
      return;
    }
    try {
      sessionStorage.setItem(PLANNING_NAV_KEY, JSON.stringify({ teacher, stage: "select",
        page: navigationPage, school: schoolKey(), at: Date.now() }));
      planningNavigationError = "";
      picker.value = option.value;
      listButton.click();
    } catch {
      stopPlanningNavigation(body, page, "Não foi possível abrir o calendário no SIAP.");
    }
  }

  function resumePlanningNavigation(body, page, allowSamePage = false) {
    const pending = pendingPlanningNavigation();
    if (!pending || (pending.page === navigationPage && !allowSamePage)) return;
    if (page === "coordinator-planning") {
      const opened = Dom.planning(document);
      if (pending.stage !== "detail" || !opened ||
        !comparable(document.body?.textContent).includes(comparable(pending.teacher))) {
        stopPlanningNavigation(body, page, `O SIAP não confirmou o calendário de ${pending.teacher}.`);
      } else {
        try { sessionStorage.removeItem(PLANNING_NAV_KEY); } catch {}
      }
      return;
    }
    if (page !== "coordinator-planning-list") return;
    if (pending.school !== schoolKey()) {
      stopPlanningNavigation(body, page, "A escola mudou antes de abrir o calendário. Escolha o professor novamente.");
      return;
    }
    if (pending.stage === "select") {
      const rows = Dom.planningList(document).rows;
      const position = rows.findIndex((row) => comparable(row.teacher) === comparable(pending.teacher));
      const tableRow = [...(document.getElementById("cphFuncionalidade_gdvListagem")?.querySelectorAll("tr") || [])]
        .slice(1).find((row) => comparable(row.querySelectorAll("td")[1]?.textContent) === comparable(pending.teacher));
      const postback = position >= 0 && window.AssistenteSiapCore.parsePostBack(rows[position].postback);
      if (!tableRow || !postback || !window.AssistenteSiapCore.isAllowedPostBackTarget(postback.target) ||
        !/^Select\$\d+$/.test(postback.argument)) {
        stopPlanningNavigation(body, page, `O SIAP não listou ${pending.teacher} para abrir o calendário.`);
        return;
      }
      sessionStorage.setItem(PLANNING_NAV_KEY, JSON.stringify({ ...pending, stage: "open", page: navigationPage }));
      tableRow.click();
      // Alguns postbacks do SIAP atualizam a listagem sem criar outro documento.
      // Nesse caso, espere a resposta substituir o estado da página antes de abrir.
      const currentDocument = document;
      const viewState = document.querySelector?.('input[name="__VIEWSTATE"]')?.value;
      const currentRow = tableRow;
      const started = Date.now();
      const continueAfterPartialPostback = () => {
        if (document !== currentDocument || !currentDocument.isConnected ||
          pendingPlanningNavigation()?.stage !== "open" ||
          pendingPlanningNavigation()?.page !== navigationPage) return;
        const changed = !currentRow.isConnected ||
          (viewState && currentDocument.querySelector('input[name="__VIEWSTATE"]')?.value !== viewState);
        if (changed) {
          resumePlanningNavigation(body, page, true);
        } else if (Date.now() - started < 10000) {
          setTimeout(continueAfterPartialPostback, 250);
        }
      };
      if (typeof currentRow.isConnected === "boolean") setTimeout(continueAfterPartialPostback, 250);
      return;
    }
    if (pending.stage === "open") {
      const picker = document.getElementById("cphFuncionalidade_cphCampos_ddlProfessor");
      const selectedName = String(picker?.selectedOptions?.[0]?.textContent || "").replace(/^\s*\d+\s*-\s*/, "");
      const button = document.getElementById("cphFuncionalidade_btnEditar");
      if (comparable(selectedName) !== comparable(pending.teacher) || !button || button.disabled) {
        stopPlanningNavigation(body, page, `O botão Visualizar não ficou disponível para ${pending.teacher}.`);
        return;
      }
      sessionStorage.setItem(PLANNING_NAV_KEY, JSON.stringify({ ...pending, stage: "detail", page: navigationPage }));
      button.click();
      return;
    }
    stopPlanningNavigation(body, page, `O SIAP não abriu o calendário de ${pending.teacher}.`);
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
    if (!response.ok || finalUrl.origin !== location.origin) {
      const error = new Error(response.status >= 500
        ? "O SIAP apresentou um erro interno ao consultar a aula."
        : "O SIAP não confirmou a consulta.");
      error.siapStatus = response.status;
      throw error;
    }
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

  async function scanTeacher(base, row, period, signal, includeDocument = false) {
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
    if (!report) throw new Error("O SIAP não retornou o calendário de aulas em formato reconhecido.");
    if (!confirmsTeacher(detail.doc)) throw new Error("O calendário aberto não confirma o nome deste professor.");
    report.teacher = row.teacher;
    if (!report.lessons.length && !includeDocument &&
      /Nenhum planejamento foi encontrado\.?/i.test(detail.doc.body?.textContent || "")) {
      report.noCalendar = true;
      return report;
    }
    if (!report.lessons.length) throw new Error("O calendário abriu, mas nenhuma aula foi encontrada neste período.");
    if (report.counts.unknown) throw new Error("Há aula com cor ou situação não reconhecida no calendário do SIAP.");
    if (period && report.period !== period) {
      const picker = detail.doc.getElementById("cphFuncionalidade_cphCampos_ddlPeriodoReconhecer");
      const option = [...(picker?.options || [])].find((item) => item.textContent.trim() === period);
      if (!picker?.name || !option) throw new Error("Período indisponível para este professor.");
      picker.value = option.value;
      detail = await postForm(detail.doc, DETAIL_URL, picker.name, "", null, signal);
      if (detail.path !== DETAIL_URL) throw new Error("O SIAP mudou o período inesperadamente.");
      report = Dom.planning(detail.doc);
      if (!report) throw new Error("O SIAP não retornou o calendário do período selecionado.");
      if (!confirmsTeacher(detail.doc)) throw new Error("O calendário do período aberto não confirma o nome deste professor.");
      if (report.period !== period) throw new Error("O SIAP não confirmou o período selecionado para este professor.");
      if (!report.lessons.length) throw new Error("O calendário do período selecionado não apresenta aulas reconhecíveis.");
      if (report.counts.unknown) throw new Error("Há aula com cor ou situação não reconhecida no período selecionado.");
      report.teacher = row.teacher;
    }
    return includeDocument ? { doc: detail.doc, report } : report;
  }

  async function restorePlanningContext(expected, signal) {
    const response = await fetch(new URL(PLAN_URL, location.origin), {
      credentials: "same-origin", redirect: "follow",
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)])
    });
    const finalUrl = new URL(response.url);
    if (!response.ok || finalUrl.origin !== location.origin || finalUrl.pathname !== PLAN_URL)
      throw new Error("O SIAP não reabriu a lista de professores.");
    let base = new DOMParser().parseFromString(await response.text(), "text/html");
    const shiftPicker = base.getElementById("cphFuncionalidade_cphCampos_ddlTurno");
    const shift = [...(shiftPicker?.options || [])].find((option) => comparable(option.textContent) === comparable(expected.shift));
    if (!shiftPicker?.name || !shift) throw new Error("O turno do professor não está disponível na lista do SIAP.");
    base = (await postForm(base, PLAN_URL, shiftPicker.name, "", null, signal,
      { [shiftPicker.name]: shift.value })).doc;
    const teacherPicker = base.getElementById("cphFuncionalidade_cphCampos_ddlProfessor");
    const teacher = [...(teacherPicker?.options || [])].find((option) =>
      comparable(option.textContent).endsWith(comparable(expected.teacher)));
    if (!teacherPicker?.name || !teacher) throw new Error("O professor não está disponível na lista do SIAP.");
    const listed = await postForm(base, PLAN_URL, "", "", "cphFuncionalidade_btnListar", signal,
      { [teacherPicker.name]: teacher.value });
    if (listed.path !== PLAN_URL) throw new Error("O SIAP não retornou à lista de professores.");
    const row = Dom.planningList(listed.doc).rows.find((item) => comparable(item.teacher) === comparable(expected.teacher));
    if (!row) throw new Error("O SIAP não listou o professor após a recuperação.");
    const restored = await scanTeacher(listed.doc, row, expected.period, signal, true);
    if (comparable(restored.report.teacher) !== comparable(expected.teacher) || restored.report.period !== expected.period)
      throw new Error("O SIAP retornou outro professor ou período após a recuperação.");
    return restored;
  }

  async function reloadPlanningContext(base, expected, signal) {
    try { return await refreshPlanningSnapshot(base, expected, signal); }
    catch (error) {
      if (signal.aborted) throw error;
      return restorePlanningContext(expected, signal);
    }
  }

  async function runScan(body, page) {
    if (scan?.running || page !== "coordinator-planning-list") return;
    const selected = new Set(selectedPlanningTeachers);
    if (!selected.size) return;
    if (freeCoordinator()) {
      paidOnlyNotice = true;
      mount(body, page);
      return;
    }
    let listing = Dom.planningList(document);
    if (["", "Selecione"].includes(listing.shift)) return;
    const controller = new AbortController();
    scan = { running: true, cancelled: false, completed: 0, total: selected.size, failures: 0, skipped: 0,
      period: "", controller,
      teachers: [], results: [] };
    mount(body, page);
    let base = document;
    try {
      const teacherPicker = document.getElementById("cphFuncionalidade_cphCampos_ddlProfessor");
      const allOption = [...(teacherPicker?.options || [])].find((option) => comparable(option.textContent) === "SELECIONE");
      if (!teacherPicker?.name || !allOption) throw new Error("Filtro de professores não encontrado no SIAP.");
      const listed = await postForm(document, PLAN_URL, "", "", "cphFuncionalidade_btnListar", controller.signal,
        { [teacherPicker.name]: allOption.value });
      if (listed.path !== PLAN_URL) throw new Error("O SIAP não retornou à lista de professores.");
      base = listed.doc;
      listing = Dom.planningList(base);
      if (!listing.rows.length || listing.rows.length > 80) throw new Error("O SIAP não retornou uma lista válida de professores.");
      const selectedRows = listing.rows.filter((row) => selected.has(comparable(row.teacher)));
      if (new Set(selectedRows.map((row) => comparable(row.teacher))).size !== selected.size)
        throw new Error("Um professor selecionado não aparece neste turno. Atualize os filtros do SIAP e selecione novamente.");
      listing = { ...listing, rows: selectedRows };
      scan.total = selectedRows.length;
      scan.teachers = selectedRows.map((row) => row.teacher);
      mount(body, page);
    } catch (error) {
      scan.running = false;
      scan.cancelled = controller.signal.aborted;
      scan.error = error?.message || "Não foi possível listar os professores.";
      mount(body, page);
      return;
    }
    const resultsByIndex = [];
    const inspectTeacher = async (index) => {
      if (controller.signal.aborted) return;
      const row = listing.rows[index];
      try {
        let report;
        try { report = await scanTeacher(base, row, scan.period, controller.signal); }
        catch (error) {
          if (controller.signal.aborted || error?.unsafe || /Período indisponível/.test(error?.message || "")) throw error;
          report = await scanTeacher(base, row, scan.period, controller.signal);
        }
        if (!report.noCalendar) scan.period ||= report.period;
        capturePlanning(report);
        if (report.noCalendar) scan.skipped++;
        resultsByIndex[index] = { teacher: row.teacher, counts: report.counts,
          noCalendar: !!report.noCalendar,
          lessons: report.lessons.map(({subject, classroom, number, state}) => ({subject, classroom, number, state})),
          tasks: report.lessons.filter((lesson) => ["missing", "waiting"].includes(lesson.state)) };
        scan.completed++;
      } catch (error) {
        if (controller.signal.aborted) return;
        scan.failures++;
        scan.error ||= error?.message || "Consulta não concluída.";
        resultsByIndex[index] = { teacher: row.teacher, error: error?.message || "Consulta não concluída." };
      }
      scan.results = resultsByIndex.filter(Boolean);
      mount(body, page);
    };
    for (let index = 0; index < listing.rows.length && !controller.signal.aborted; index++)
      await inspectTeacher(index);
    scan.running = false;
    scan.cancelled = controller.signal.aborted;
    mount(body, page);
  }

  const comparable = (value) => String(value || "").replace(/\s+/g, " ").trim().toLocaleUpperCase("pt-BR");
  const lessonFingerprint = (detail) => JSON.stringify([detail.methodology, detail.evaluation, detail.skills, detail.contents, detail.observation]);
  function reviewedLesson(detail) {
    let scope = "";
    try { scope = sessionStorage.getItem(ACTIVE_REVIEW_SCOPE_KEY) || ""; } catch { return null; }
    if (!scope.startsWith(`${schoolKey()}|`)) return null;
    const saved = savedReviews()[scope];
    if (!saved || saved.at <= Date.now() - 6 * 3600000 || !Array.isArray(saved.items) ||
      saved.items.length !== saved.total || saved.errorPhase === "review") return null;
    const actual = JSON.parse(lessonFingerprint(detail));
    const matches = saved.items.filter((item) => {
      if (!lessonMatches(detail, item)) return false;
      try {
        const reviewed = JSON.parse(item.fingerprint);
        return Array.isArray(reviewed) && reviewed.slice(0, 4).every((value, index) =>
          JSON.stringify(value) === JSON.stringify(actual[index]));
      } catch { return false; }
    });
    return matches.length === 1 ? matches[0] : null;
  }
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
    if (opened.path !== LESSON_URL) throw Object.assign(new Error(`O SIAP não abriu a aula ${lesson.number}.`),
      { siapContextMismatch: true });
    const detail = Dom.lessonDetail(opened.doc);
    if (!detail || comparable(detail.subject) !== comparable(lesson.subject) ||
      comparable(detail.classroom) !== comparable(lesson.classroom) || detail.number !== lesson.number)
      throw Object.assign(new Error(`Os dados da aula ${lesson.number} não coincidem com o calendário.`),
        { siapContextMismatch: true });
    return { ...opened, detail };
  }

  async function runReview(body, page) {
    if (page !== "coordinator-planning" || review?.running || review?.saving || scan?.running) return;
    const report = Dom.planning(document);
    if (!report) return;
    restoreReviewSnapshot(report);
    const scope = reviewScope(report);
    if (planningGuidanceScope !== scope) {
      planningGuidanceScope = scope;
      planningGuidance = "";
    }
    const guidance = String(body.querySelector?.("[data-coord-guidance]")?.value ?? planningGuidance).trim().slice(0, 1200);
    planningGuidance = guidance;
    const targets = report.lessons.filter((lesson) => lesson.state === "waiting");
    if (!targets.length || targets.length > 120 || targets.some((lesson) => !lesson.planId) ||
      new Set(targets.map((lesson) => lesson.planId)).size !== targets.length) return;
    const controller = new AbortController();
    let trial;
    try { trial = await beginConference("coordinator_planning", scope); }
    catch (error) {
      review = { scope, total: targets.length, items: [], running: false, saving: false,
        error: error.message, errorPhase: "review" };
      mount(body, page); return;
    }
    clearReviewSnapshot(scope);
    review = { scope, total: targets.length, items: [], opened: 0,
      running: true, saving: false, saved: 0, error: "", controller, requestId: "", guidance };
    const activeReview = review;
    mount(body, page);
    let pendingAnalysis = null;
    const applyAnalysis = async ({ batch, promise }) => {
      const answer = await promise;
      if (review !== activeReview) throw new Error("Conferência cancelada.");
      review.requestId = "";
      if (controller.signal.aborted) throw new Error("Conferência interrompida.");
      if (!answer?.ok || !Array.isArray(answer.reviews) || answer.reviews.length !== batch.length)
        throw new Error(answer?.message || "A análise das aulas não foi concluída.");
      for (const entry of batch) {
        const result = answer.reviews.find((item) => item.id === entry.id);
        if (!result || !["ready", "observe", "manual"].includes(result.verdict)) throw new Error("A análise retornou uma aula diferente.");
        review.items.push({ id: entry.id, ...entry.lesson, verdict: result.verdict, includeObservation: false, manualApproved: false,
          observation: String(result.observation || ""), reason: String(result.reason || ""),
          fingerprint: lessonFingerprint(entry.detail) });
      }
      mount(body, page);
    };
    try {
      let calendar = document;
      let calendarLessons = null;
      let previousSubject = "";
      for (let offset = 0; offset < targets.length; offset += 8) {
        const batch = [];
        const lessons = targets.slice(offset, offset + 8);
        for (const lesson of lessons) {
          if (controller.signal.aborted || review !== activeReview) throw new Error("Conferência interrompida.");
          if (previousSubject && comparable(lesson.subject) !== comparable(previousSubject)) {
            const refreshed = await reloadPlanningContext(calendar, report, controller.signal);
            calendar = refreshed.doc;
            calendarLessons = new Map(refreshed.report.lessons.map((item) => [item.planId, item]));
          }
          previousSubject = lesson.subject;
          const currentLesson = calendarLessons ? calendarLessons.get(lesson.planId) : lesson;
          if (!currentLesson || !lessonMatches(currentLesson, lesson) || currentLesson.state !== "waiting")
            throw new Error(`A aula ${lesson.number} mudou no SIAP. Atualize a página antes de continuar.`);
          let opened;
          try { opened = await openLesson(calendar, currentLesson, controller.signal); }
          catch (error) {
            if (!(error?.siapStatus >= 500 || error?.siapContextMismatch)) throw error;
            review.retryMessage = "O SIAP perdeu o contexto da aula. Reabrindo o professor automaticamente…";
            mount(body, page);
            const restored = error.siapContextMismatch
              ? await reloadPlanningContext(calendar, report, controller.signal)
              : await restorePlanningContext(report, controller.signal);
            const fresh = restored.report.lessons.find((item) => item.planId === lesson.planId &&
              lessonMatches(item, lesson) && item.state === "waiting");
            if (!fresh) throw new Error(`A aula ${lesson.number} mudou no SIAP. Atualize a página antes de continuar.`);
            calendar = restored.doc;
            calendarLessons = new Map(restored.report.lessons.map((item) => [item.planId, item]));
            review.calendarDoc = calendar;
            opened = await openLesson(calendar, fresh, controller.signal);
            review.retryMessage = "";
          }
          if (opened.detail.validated) throw new Error(`A aula ${lesson.number} já foi validada no SIAP. Atualize a página.`);
          batch.push({ id: lesson.planId, lesson, detail: opened.detail });
          review.opened++;
          if (review.opened % 3 === 0 || review.opened === review.total) mount(body, page);
        }
        if (pendingAnalysis) {
          await applyAnalysis(pendingAnalysis);
          pendingAnalysis = null;
        }
        const requestId = `coord_${Date.now()}_${offset}`;
        review.requestId = requestId;
        pendingAnalysis = { batch, promise: chrome.runtime.sendMessage({ type: "ASSISTENTE_SIAP_COORDINATOR_REVIEW", requestId,
          payload: { action: "coordinator_review", runId: trial.runId,
            guidance,
            lessons: batch.map(({ id, detail }) => ({ id, ...detail })) } }).catch((error) => ({
              ok: false, message: error?.message || "A conexão com a análise das aulas falhou." })) };
      }
      if (pendingAnalysis) {
        await applyAnalysis(pendingAnalysis);
        pendingAnalysis = null;
      }
    } catch (error) {
      if (review !== activeReview) return;
      if (pendingAnalysis && review.requestId) {
        try { await applyAnalysis(pendingAnalysis); } catch { /* conserva a primeira falha */ }
      }
      review.retryMessage = ""; review.error = error?.message || "Conferência interrompida."; review.errorPhase = "review";
    }
    if (review !== activeReview) return;
    review.running = false;
    if (!review.error) finishTrialRun(trial.key);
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
    let calendarBase = review.calendarDoc || document;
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
    return `<section class="cm-card cm-coord cm-coord-home"><h3>Escolha uma ação</h3></section>`;
  }

  const diaryFields = { teacher: "ddlProfessor", bimester: "ddlBimestre", composition: "ddlComposicao",
    series: "ddlSerie", shift: "ddlTurno", subject: "ddlDisciplina" };
  const diaryShiftOrder = ["MATUTINO", "VESPERTINO", "NOTURNO", "INTERMEDIARIO"];
  function diarySelect(doc, field) {
    return doc.getElementById?.(`cphFuncionalidade_cphCampos_${diaryFields[field]}`);
  }
  function diaryOptions(doc, field) {
    return [...(diarySelect(doc, field)?.options || [])].filter((option) => option.value && option.value !== "0")
      .map((option) => ({ value: option.value, label: String(option.textContent || "").trim() }));
  }
  function diaryYearUpdate(doc) {
    const year = doc.getElementById?.("cphFuncionalidade_cphCampos_txtAnoLetivo");
    return year?.name && year.value ? { [year.name]: year.value } : {};
  }
  function diaryPickerForSchool() {
    const school = schoolKey();
    if (diaryPicker.school !== school) {
      diaryCompositions?.controller?.abort();
      diaryCompositions = null;
      diaryPicker = { school, teacher: "", bimester: "", notice: "", requestedCompositions: new Set(),
        composition: new Set(), series: new Set(), shift: new Set(), subject: new Set() };
      diarySearch = null;
      diaryReview = null;
      diaryCompositionOpen = false;
    }
    return diaryPicker;
  }
  function diaryChoices(rows, field) {
    const values = [...new Set(rows.map((row) => row[field]).filter(Boolean))];
    if (field === "shift") return values.sort((a, b) => {
      const rank = (value) => { const index = diaryShiftOrder.indexOf(comparable(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")); return index < 0 ? 99 : index; };
      return rank(a) - rank(b) || a.localeCompare(b, "pt-BR");
    });
    if (field === "series") return values.sort((a, b) => {
      const rank = (value) => { const number = Number(String(value).match(/\d+/)?.[0]);
        return number >= 6 && number <= 9 ? number - 6 : number >= 1 && number <= 3 ? number + 3 : 99; };
      return rank(a) - rank(b) || a.localeCompare(b, "pt-BR", { numeric: true });
    });
    return values.sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  }
  function selectedDiaryRows() {
    if (!diarySearch?.rows || diarySearch.teacher !== diaryPicker.teacher ||
      diarySearch.bimester !== diaryPicker.bimester) return [];
    return diarySearch.rows.filter((row) => ["composition", "series", "shift", "subject"]
      .every((field) => diaryPicker[field].has(row[field]))).sort((a, b) => {
        const shifts = diaryChoices([a, b], "shift");
        const shiftDiff = shifts.indexOf(a.shift) - shifts.indexOf(b.shift);
        if (shiftDiff) return shiftDiff;
        const series = diaryChoices([a, b], "series");
        return series.indexOf(a.series) - series.indexOf(b.series) ||
          a.subject.localeCompare(b.subject, "pt-BR") || a.classroom.localeCompare(b.classroom, "pt-BR", { numeric: true });
      });
  }
  function diaryPickerCard() {
    const picker = diaryPickerForSchool();
    const availableCompositions = diaryCompositions?.teacher === picker.teacher ? diaryCompositions.options :
      diarySelect(document, "teacher")?.value === picker.teacher ? diaryOptions(document, "composition") : [];
    const select = (field, title) => `<label><span>${title}</span><select data-coord-diary-select="${field}" ${diarySearch?.running || diaryReview?.running ? "disabled" : ""}><option value="">Selecione</option>${diaryOptions(document, field).map((option) =>
      `<option value="${escape(option.value)}" ${picker[field] === option.value ? "selected" : ""}>${escape(field === "teacher" ? option.label.replace(/^\d{8,14}\s*-\s*/, "") : option.label)}</option>`).join("")}</select></label>`;
    const requested = `<div class="cm-coord-diary-composition"><span>Composição de ensino</span><details data-coord-diary-composition-picker ${diaryCompositionOpen ? "open" : ""}><summary>Selecione as composições <small>${picker.requestedCompositions.size ? `${picker.requestedCompositions.size} selecionada(s)` : ""}</small></summary><div class="cm-coord-diary-composition-options">${availableCompositions.map((option) =>
      `<label><input type="checkbox" data-coord-diary-request-composition value="${escape(option.value)}" ${picker.requestedCompositions.has(option.value) ? "checked" : ""} ${diarySearch?.running || diaryReview?.running ? "disabled" : ""}><span>${escape(option.label)}</span></label>`).join("")}
      ${picker.teacher && diaryCompositions?.teacher === picker.teacher && diaryCompositions.loading ? '<p class="cm-note" role="status">Carregando as composições desta professora no SIAP…</p>' : ""}
      ${picker.teacher && diaryCompositions?.teacher === picker.teacher && diaryCompositions.error ? `<p class="cm-coord-trial-error" role="alert">${escape(diaryCompositions.error)}</p><button type="button" class="cm-btn" data-coord-diary-composition-retry>Tentar novamente</button>` : ""}
      ${picker.teacher && !availableCompositions.length && !diaryCompositions?.loading && !diaryCompositions?.error ? '<p class="cm-note">O SIAP não informou composições para esta professora.</p>' : ""}</div></details></div>`;
    const groups = diarySearch?.rows ? [
      ["series", "Série"], ["shift", "Turno"], ["subject", "Disciplina"]
    ].map(([field, title]) => `<fieldset class="cm-coord-diary-choice"><legend>${title}</legend><div class="cm-coord-diary-chips">${diaryChoices(diarySearch.rows, field).map((value) =>
      `<label><input type="checkbox" data-coord-diary-choice="${field}" value="${escape(value)}" ${picker[field].has(value) ? "checked" : ""} ${diaryReview?.running ? "disabled" : ""}><span>${escape(value)}</span></label>`).join("")}</div></fieldset>`).join("") : "";
    return `<details class="cm-coord-diary-picker" data-coord-diary-picker ${diaryPickerOpen ? "open" : ""}><summary>Escolher professor e filtros <span>${diarySearch?.rows ? `${selectedDiaryRows().length} diário(s)` : ""}</span></summary><div class="cm-coord-diary-picker-body">
      <div class="cm-coord-diary-selects">${select("teacher", "Professor")}${select("bimester", "Bimestre")}</div>
      ${requested}
      ${!picker.requestedCompositions.size && !diaryCompositions?.loading ? '<p class="cm-note">Marque pelo menos uma composição de ensino para buscar.</p>' : ""}
      <button type="button" class="cm-btn cm-primary cm-full" data-coord-diary-search ${!picker.teacher || !picker.bimester || !picker.requestedCompositions.size || diaryCompositions?.loading || diarySearch?.running || diaryReview?.running ? "disabled" : ""}>${diarySearch?.running ? "Buscando diários no SIAP…" : "Buscar diários deste professor"}</button>
      ${diarySearch?.running ? '<button type="button" class="cm-btn cm-full" data-coord-diary-search-cancel>Cancelar busca</button>' : ""}
      ${diarySearch?.running ? `<p class="cm-note" role="status">Consultando ${diarySearch.done} de ${diarySearch.total || "?"} série(s) no SIAP…</p>` : ""}
      ${diarySearch?.error ? `<p class="cm-coord-trial-error" role="alert">${escape(diarySearch.error)}</p>` : ""}
      ${diarySearch?.rows ? `<p class="cm-note">${diarySearch.rows.length ? `${diarySearch.rows.length} diário(s) encontrado(s) no bimestre. Marque as opções que deseja conferir.` : "Nenhum diário encontrado para este professor, bimestre e composição."}</p>${diarySearch.rows.length ? groups : ""}` : ""}
      ${picker.notice ? `<p class="cm-note cm-coord-diary-selection-note" role="alert">${escape(picker.notice)}</p>` : ""}
    </div></details>`;
  }

  function diaryListCard() {
    diaryPickerForSchool();
    const legacy = !diarySearch && !!diaryReview;
    const listed = legacy ? Dom.diaryList(document) : null;
    const rows = legacy ? listed.rows : selectedDiaryRows();
    const teacher = legacy ? listed.teacher : diarySearch?.teacherName || "";
    const scope = JSON.stringify([teacher, diaryPicker.bimester, rows.map((row) =>
      [row.bimester, row.composition, row.series, row.shift, row.subject, row.classroom])]);
    const current = diaryReview?.scope === scope ? diaryReview : null;
    const progress = current ? `<div class="cm-coord-diary-progress" role="status">
      <strong>${current.running ? "Conferindo" : current.cancelled ? "Conferência cancelada" : "Conferência concluída"}: ${current.done} de ${current.total} diário(s)</strong>
      <div class="cm-coord-diary-track"><span style="width:${Math.round(current.done / Math.max(1, current.total) * 100)}%"></span></div>
      ${current.running ? '<button type="button" class="cm-btn" data-coord-diary-cancel>Cancelar conferência</button>' : ""}</div>` : "";
    const results = current?.results.length ? `<div class="cm-coord-diary-results">${diaryChoices(current.results.map(({ row }) => row), "shift").map((shift) => `<section class="cm-coord-diary-shift"><h4>${escape(shift)}</h4><div class="cm-coord-diary-shift-grid">${current.results.filter(({ row }) => row.shift === shift).map(({ row, report, error }) => {
      if (error) return `<details class="cm-coord-pending"><summary>${escape(row.subject)} · turma ${escape(row.classroom)} · não conferido</summary>
        <p class="cm-note">${escape(error)}</p></details>`;
      const grades = report.grades;
      const unconfirmedAttendance = report.unconfirmedAttendance || [];
      const students = (items, score = false) => items.length ? `<ul class="cm-coord-snapshots">${items.map((item) =>
        `<li>nº ${item.order} · ${escape(item.name)}${score ? ` · ${item.score.toFixed(1).replace(".", ",")}` : ""}</li>`).join("")}</ul>` : "";
      const dates = (items) => [...new Set(items)].sort((left, right) => {
        const key = (value) => value.split("/").reverse().join("");
        return key(left).localeCompare(key(right));
      });
      const dateList = (items) => `<ul class="cm-coord-diary-dates">${dates(items).map((date) =>
        `<li>${escape(date)}</li>`).join("")}</ul>`;
      const oldContentDates = report.content.missing.filter((value) => oldDiaryContentDate(value));
      const recentContentDates = report.content.missing.filter((value) => !oldContentDates.includes(value));
      const alerts = dates(report.missingAttendance).length + dates(unconfirmedAttendance).length + report.content.missing.length +
        grades.zero.length + grades.blank.length + grades.belowSix.length;
      return `<details class="cm-coord-pending"><summary>${escape(row.subject)} · turma ${escape(row.classroom)} <span>${alerts ? `${alerts} pontos para conferir` : report.attendanceDates === 0 ? "Sem chamadas verificáveis" : "Em dia"}</span></summary>
        <div class="cm-coord-diary-detail">
          ${report.missingAttendance.length ? `<details class="cm-coord-diary-issue"><summary><strong>Frequência:</strong> <span>${dates(report.missingAttendance).length} data(s) sem marcação no PDF</span></summary>${dateList(report.missingAttendance)}</details>` : ""}
          ${unconfirmedAttendance.length ? `<details class="cm-coord-diary-issue cm-coord-diary-uncertain"><summary><strong>Frequência:</strong> <span>${dates(unconfirmedAttendance).length} data(s) sem comprovação no PDF</span></summary>${dateList(unconfirmedAttendance)}<p class="cm-coord-diary-warning"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.5 22 20.5H2Z" fill="#ffd83d" stroke="#243146" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 8v6.5" stroke="#182338" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18" r="1.2" fill="#182338"/></svg><strong>ATENÇÃO: O PDF NÃO COMPROVA ESTAS CHAMADAS. O PROFESSOR PODE TER SALVO TODOS COMO PRESENTES SEM CONFERIR AS FALTAS, OU AINDA NÃO TER REALIZADO A FREQUÊNCIA. CONFIRA NO SIAP.</strong></p></details>` : ""}
          ${!report.missingAttendance.length && !unconfirmedAttendance.length ? `<p><strong>Frequência:</strong> ${report.attendanceDates === 0 ? "sem chamadas verificáveis no PDF" : '<span class="cm-coord-diary-ok">OK</span>'}</p>` : ""}
          ${recentContentDates.length ? `<details class="cm-coord-diary-issue"><summary><strong>Conteúdo:</strong> <span>${recentContentDates.length} aula(s) não executada(s)</span></summary>${dateList(recentContentDates)}</details>` : ""}
          ${oldContentDates.length ? `<details class="cm-coord-diary-issue cm-coord-diary-uncertain"><summary><strong>Conteúdo:</strong> <span>${oldContentDates.length} aula(s) antiga(s) sem execução no PDF · conferir</span></summary>${dateList(oldContentDates)}<p class="cm-coord-diary-old-note">Motivo possível: mudança de modulação. Verifique o PDF e o calendário do SIAP.</p></details>` : ""}
          ${!report.content.missing.length ? '<p><strong>Conteúdo:</strong> <span class="cm-coord-diary-ok">OK</span></p>' : ""}
          ${grades.applicable === false ? '<p><strong>Notas:</strong> não se aplica a Estudo Orientado.</p>' : grades.zero.length ? `<details class="cm-coord-diary-issue"><summary><strong>Notas do bimestre:</strong> <span>${grades.zero.length} aluno(s) com média 0,0 · conferir lançamento</span></summary>${students(grades.zero)}</details>`
            : !grades.blank.length ? '<p><strong>Notas do bimestre:</strong> <span class="cm-coord-diary-ok">OK</span></p>' : ""}
          ${grades.blank.length ? `<details class="cm-coord-diary-issue"><summary><strong>${grades.zero.length ? "Outras médias:" : "Notas do bimestre:"}</strong> <span>${grades.blank.length} sem valor legível</span></summary>${students(grades.blank)}</details>` : ""}
          ${grades.belowSix.length ? `<details><summary>Estudantes abaixo de 6,0</summary>${students(grades.belowSix, true)}</details>` : ""}
          <p class="cm-note">${alerts ? `${alerts} ponto(s) para conferir: soma de datas de frequência, aulas e estudantes sinalizados. ` : ""}Transferidos e remanejados não entram na contagem.${grades.applicable === false ? "" : " Média 0,0 também pode ser nota registrada."}</p>
        </div></details>`;
    }).join("")}</div></section>`).join("")}</div>` : "";
    return `<section class="cm-card cm-coord"><h3>Diários · conteúdo e frequência</h3>
      ${diaryPickerCard()}
      <p>${teacher ? `Professor: <strong>${escape(teacher)}</strong> · ${escape(diaryOptions(document, "bimester").find((option) => option.value === diaryPicker.bimester)?.label || "bimestre selecionado")}.` : "Escolha um professor e um bimestre acima."}</p>
      ${rows.length ? `<details class="cm-coord-pending"><summary>Ver diários <span>${rows.length}</span></summary>
        <ul class="cm-coord-snapshots">${rows.slice(0, 100).map((row) => `<li><strong>${escape(row.subject)} · ${escape(row.classroom)}</strong>
          <small>${escape(row.bimester)} · ${escape(row.series)} · ${escape(row.shift)}</small></li>`).join("")}</ul>
        ${rows.length > 100 ? '<p class="cm-note">Mostrando os primeiros 100 registros.</p>' : ""}</details>` : ""}
      ${rows.length ? `<button type="button" class="cm-btn cm-primary cm-full cm-coord-diary-review-button" data-coord-diary-review ${current?.running ? "disabled" : ""}>Conferir ${rows.length} diário(s) listados</button>` : ""}
      ${current?.error ? `<p class="cm-coord-trial-error" role="alert">${escape(current.error)}</p>` : ""}${progress}${results}
      ${current && !current.running && !current.cancelled && current.done === current.total && current.results.length && current.results.every((item) => item.report && !item.error)
        ? coordinatorExportButtons() : ""}
      <p class="cm-note">A conferência lê somente os diários selecionados e não altera registros no SIAP.</p>
    </section>`;
  }

  async function loadDiaryCompositions(body, page) {
    if (page !== "coordinator-diary") return;
    const picker = diaryPickerForSchool();
    const teacher = picker.teacher;
    diaryCompositions?.controller?.abort();
    if (!teacher) { diaryCompositions = null; mount(body, page); return; }
    const state = { teacher, options: [], base: null, loading: true, error: "", controller: new AbortController() };
    diaryCompositions = state;
    const selectedInSiap = diarySelect(document, "teacher")?.value === teacher;
    if (selectedInSiap) {
      state.options = diaryOptions(document, "composition");
      if (state.options.length) { state.base = document; state.loading = false; mount(body, page); return; }
    }
    const panel = body.closest?.("#assistente-siap-panel");
    const scroll = panel?.scrollTop;
    mount(body, page);
    if (scroll != null) panel.scrollTop = scroll;
    try {
      const control = diarySelect(document, "teacher");
      if (!control?.name || !diaryOptions(document, "teacher").some((option) => option.value === teacher))
        throw new Error("Esta professora não está disponível no filtro do SIAP.");
      const response = await postForm(document, "/DiarioEscolarAcompanhamentoListagem.aspx",
        control.name, "", null, state.controller.signal, { ...diaryYearUpdate(document), [control.name]: teacher });
      if (response.path !== "/DiarioEscolarAcompanhamentoListagem.aspx")
        throw new Error("O SIAP saiu da lista de diários ao carregar as composições.");
      state.base = response.doc;
      state.options = diaryOptions(response.doc, "composition");
      if (!state.options.length) state.error = "O SIAP não informou composições para esta professora. Tente novamente.";
    } catch (error) {
      if (!state.controller.signal.aborted) state.error = error?.message || "Não foi possível carregar as composições do SIAP.";
    }
    if (state !== diaryCompositions || state.controller.signal.aborted) return;
    state.loading = false;
    const refreshedScroll = panel?.scrollTop;
    mount(body, page);
    if (refreshedScroll != null) panel.scrollTop = refreshedScroll;
  }

  async function runDiarySearch(body, page) {
    if (page !== "coordinator-diary" || diarySearch?.running || diaryReview?.running) return;
    const picker = diaryPickerForSchool();
    const teacherOption = diaryOptions(document, "teacher").find((option) => option.value === picker.teacher);
    const bimesterOption = diaryOptions(document, "bimester").find((option) => option.value === picker.bimester);
    if (!teacherOption || !bimesterOption) return;
    const compositions = (diaryCompositions?.teacher === picker.teacher ? diaryCompositions.options :
      diarySelect(document, "teacher")?.value === picker.teacher ? diaryOptions(document, "composition") : [])
      .filter((option) => picker.requestedCompositions.has(option.value));
    if (!compositions.length) return;
    const state = { teacher: picker.teacher, teacherName: teacherOption.label.replace(/^\d{8,14}\s*-\s*/, ""),
      bimester: picker.bimester, rows: null, running: true, error: "", done: 0, total: 0,
      controller: new AbortController() };
    diarySearch = state;
    diaryReview = null;
    mount(body, page);
    const signal = state.controller.signal;
    const path = "/DiarioEscolarAcompanhamentoListagem.aspx";
    const choose = async (base, field, value) => {
      const control = diarySelect(base, field);
      if (!control?.name || ![...(control.options || [])].some((option) => option.value === value))
        throw new Error(`O filtro ${field} não está disponível no SIAP.`);
      const response = await postForm(base, path, control.name, "", null, signal,
        { ...diaryYearUpdate(base), [control.name]: value });
      if (response.path !== path) throw new Error("O SIAP saiu da lista de diários durante a busca.");
      return response.doc;
    };
    try {
      const teacherBase = diaryCompositions?.teacher === picker.teacher && diaryCompositions.base ||
        diarySelect(document, "teacher")?.value === picker.teacher && document ||
        await choose(document, "teacher", picker.teacher);
      const allRows = [];
      for (const composition of compositions) {
        if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
        const base = await choose(teacherBase, "composition", composition.value);
        const series = diaryOptions(base, "series");
        state.total += series.length;
        mount(body, page);
        for (const grade of series) {
          if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
          const updates = diaryYearUpdate(base);
          for (const [field, value] of [["teacher", picker.teacher], ["composition", composition.value],
            ["series", grade.value], ["bimester", picker.bimester], ["shift", "0"], ["subject", "0"]]) {
            const control = diarySelect(base, field);
            if (!control?.name || ![...(control.options || [])].some((option) => option.value === value))
              throw new Error(`O filtro ${field} não está disponível para este professor no SIAP.`);
            updates[control.name] = value;
          }
          const listed = await postForm(base, path, "", "", "cphFuncionalidade_btnListar", signal, updates);
          if (listed.path !== path) throw new Error("O SIAP saiu da lista de diários durante a busca.");
          const found = Dom.diaryList(listed.doc);
          if (comparable(found.teacher) !== comparable(state.teacherName) ||
            found.rows.some((row) => comparable(row.bimester) !== comparable(bimesterOption.label) ||
              comparable(row.series) !== comparable(grade.label)))
            throw new Error("A listagem recebida não corresponde aos filtros escolhidos.");
          allRows.push(...found.rows.map((row) => ({ ...row, sourceDoc: listed.doc })));
          state.done++;
          mount(body, page);
        }
      }
      state.rows = allRows;
      for (const field of ["composition", "series", "shift", "subject"])
        picker[field] = new Set(diaryChoices(state.rows, field).slice(0, field === "shift" ? 3 : undefined));
    } catch (error) {
      state.error = signal.aborted ? "Busca cancelada." : error?.message || "Não foi possível buscar os diários.";
    }
    state.running = false;
    mount(body, page);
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

  async function diaryReport(row, signal, base = document) {
    if (!row.selectTarget || !/^Select\$\d+$/.test(row.selectArgument))
      throw new Error("Não foi possível selecionar esta turma na listagem.");
    const selection = await postDiarySelection(base, row.selectTarget, row.selectArgument, signal);
    const delta = await selection.text();
    if (!delta.startsWith("1|#|")) throw new Error("O SIAP não confirmou a seleção da turma.");
    const viewState = delta.match(/\|\d+\|hiddenField\|__VIEWSTATE\|([^|]+)\|/)?.[1];
    if (!viewState) throw new Error("O SIAP não devolveu os dados da turma selecionada.");
    const form = base.querySelector("form#FormularioPrincipal") || base.querySelector("form");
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
    const reportPath = Pdf.diaryReportPath(await opening.text());
    if (!opening.ok || new URL(opening.url).origin !== location.origin || !reportPath)
      throw new Error("O SIAP não abriu o relatório da turma selecionada.");
    const url = new URL(`/${reportPath}`, location.href);
    const reportResponse = await fetch(url.href, { credentials: "include", cache: "no-store", signal });
    if (!reportResponse.ok || new URL(reportResponse.url).origin !== location.origin ||
      !/html/i.test(reportResponse.headers.get("content-type") || ""))
      throw new Error("O SIAP não entregou o relatório da turma.");
    const html = Pdf.decodeDiaryPage(await reportResponse.text());
    return Pdf.extractDiaryHtml(new DOMParser().parseFromString(html, "text/html"));
  }

  async function runDiaryReview(body, page) {
    diaryPickerForSchool();
    const listed = Dom.diaryList(document);
    const teacher = diarySearch ? diarySearch.teacherName : listed.teacher;
    const rows = diarySearch ? selectedDiaryRows() : listed.rows;
    if (!teacher || !rows.length) return;
    const scope = JSON.stringify([teacher, diaryPicker.bimester, rows.map((row) =>
      [row.bimester, row.composition, row.series, row.shift, row.subject, row.classroom])]);
    let trial;
    try { trial = await beginConference("coordinator_diary", scope); }
    catch (error) {
      diaryReview = { scope, total: rows.length, done: 0, running: false, cancelled: false,
        results: [], error: error.message };
      mount(body, page); return;
    }
    diaryReview?.controller?.abort();
    const state = { scope, total: rows.length, done: 0, running: true, cancelled: false,
      results: [], controller: new AbortController() };
    diaryReview = state;
    mount(body, page);
    const norm = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    for (const row of rows) {
      if (state.controller.signal.aborted) break;
      try {
        const report = await diaryReport(row, state.controller.signal, row.sourceDoc || document);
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
    if (!state.cancelled && state.results.every((item) => !item.error)) finishTrialRun(trial.key);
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
    const peiPending = (item) => ["ausente", "parcial"].includes(item.status) || findings(item).length > 0;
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
        ${!documentReview?.running && !documentReview?.error && !documentReview?.analysisError && result.some((item) => item.teacher === teacher && peiPending(item))
          ? `<button type="button" class="cm-btn cm-primary cm-full cm-coord-pei-download" data-coord-pei-download="${escape(teacher)}" ${peiPdfDownload?.running ? "disabled" : ""}>Baixar relatório em PDF · ${escape(teacher)}</button>` : ""}
        </section>`).join("")}</div>
      ${!documentReview?.running && !documentReview?.error && !documentReview?.analysisError ? coordinatorExportButtons() : ""}
      ${!documentReview?.running && !documentReview?.error && !documentReview?.analysisError && result.some(peiPending)
        ? `<button type="button" class="cm-btn cm-primary cm-full cm-coord-pei-download" data-coord-pei-download-all ${peiPdfDownload?.running ? "disabled" : ""}>Baixar PDFs individuais de todos os professores com pendências</button>` : ""}
      ${peiPdfDownload?.source === source ? `<div class="cm-coord-progress${peiPdfDownload.done === peiPdfDownload.total && !peiPdfDownload.error ? " complete" : ""}" role="status">
        <strong>${Math.round(100 * peiPdfDownload.steps / Math.max(1, peiPdfDownload.total * 2))}% · ${peiPdfDownload.done} de ${peiPdfDownload.total} PDF(s) gerado(s)</strong>
        <progress value="${peiPdfDownload.steps}" max="${Math.max(1, peiPdfDownload.total * 2)}"></progress>
        ${peiPdfDownload.teacher && peiPdfDownload.running ? `<small>Gerando: ${escape(peiPdfDownload.teacher)}</small>` : ""}
        ${peiPdfDownload.error ? `<small role="alert">${escape(peiPdfDownload.error)}</small>` : ""}</div>` : ""}`;
  }

  async function downloadPeiReports(body, page, onlyTeacher = "") {
    const state = documentReview;
    if (page !== "coordinator-pei-report" || !state?.result || state.running || state.error || state.analysisError || peiPdfDownload?.running) return;
    const generator = window.SiapCoordinatorPeiPdf;
    const teachers = [...new Set(state.result.filter(generator.pending).map((item) => item.teacher))]
      .filter((teacher) => !onlyTeacher || teacher === onlyTeacher);
    if (!teachers.length) return;
    const selection = Dom.peiReportSelection(document);
    const progress = { source:state.url, total:teachers.length, done:0, steps:0, teacher:"", running:true, error:"" };
    peiPdfDownload = progress;
    mount(body, page);
    const paint = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    try {
      for (const teacher of teachers) {
        progress.teacher = teacher;
        mount(body, page);
        await paint();
        const data = { teacher, selection, results:state.result };
        const pdf = generator.build({ ...data, jsPDF:globalThis.jspdf?.jsPDF });
        progress.steps++;
        mount(body, page);
        await paint();
        generator.save(pdf, data);
        progress.done++;
        progress.steps++;
        mount(body, page);
        await paint();
      }
    } catch (error) { progress.error = error.message || "Não foi possível gerar os PDFs."; }
    progress.running = false;
    progress.teacher = "";
    mount(body, page);
  }

  function peiProgress(state) {
    if (!state) return 0;
    if (!state.running && state.result && !state.error && !state.analysisError) return 100;
    if (state.phase === "pei") return Math.round(40 + 60 * state.done / Math.max(1, state.total));
    return Math.round(40 * state.done / Math.max(1, state.total));
  }

  function peiFiltersReady(doc) {
    return !!Dom.peiReportSelection(doc).student &&
      ["ddlComposicao", "ddlSerie", "ddlTurno", "ddlTurma"].every((name) => {
        const value = doc.getElementById(`cphFuncionalidade_cphCampos_${name}`)?.value;
        return !!value && !/^(?:-1|0)$/.test(value);
      });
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
      <p class="cm-note">${source ? "Relatório do SIAP pronto para leitura." : generating ? "Gerando o PDF no SIAP…" : isPei && peiFiltersReady(document) ? "Filtros do SIAP selecionados. Clique em Conferir para gerar e analisar o PDF." : "Escolha os filtros do SIAP. Conferir também gera o PDF, se necessário."} ${isPei ? "A conferência textual envia o contexto pedagógico e os campos do professor ao serviço de IA." : ""}</p>
      <button class="cm-btn cm-primary cm-full${isPei ? " cm-coord-pei-review-button" : ""}" type="button" data-coord-pdf-review ${state?.running || generating ? "disabled" : ""}>${state?.running || generating ? "Conferindo…" : isPei ? "Conferir PEI com IA" : "Conferir"}</button>
      ${state?.running ? `<div class="cm-coord-progress"><strong>${isPei ? `${peiProgress(state)}% · ` : ""}${state.done} de ${state.total || "?"} ${state.phase === "pei" ? "planejamento(s) analisado(s)" : "página(s) lida(s)"}</strong>
        <progress value="${isPei ? peiProgress(state) : state.done}" max="${isPei ? 100 : state.total || 1}"></progress></div>
        <button class="cm-btn cm-full" type="button" data-coord-pdf-cancel>Cancelar leitura</button>` : ""}
      ${state?.error ? `<p class="${state.error.includes("Teste grátis") ? "cm-coord-trial-error" : "cm-note"}" role="alert">${escape(state.error)}</p>` : ""}
      ${state?.analysisError ? `<p class="cm-note" role="alert">${escape(state.analysisError)}</p>` : ""}
      ${state?.result && !state.error ? `${state.running ? "" : state.analysisError && isPei
        ? `<div class="cm-coord-progress"><strong>${peiProgress(state)}% · Análise textual interrompida</strong><progress value="${peiProgress(state)}" max="100"></progress></div>`
        : `<div class="cm-coord-progress complete"><strong>${isPei ? "100% · Conferência concluída" : "Conferência concluída"}</strong><progress value="1" max="1"></progress></div>`}${pdfFindings(page, source)}` : ""}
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
      const missing = page === "coordinator-pei-report" ? !peiFiltersReady(document) :
        ["ddlComposicao", "ddlSerie", "ddlTurno", "ddlTurma", "ddlDisciplina"].some((name) => {
          const value = document.getElementById(`cphFuncionalidade_cphCampos_${name}`)?.value;
          return !value || /^(?:-1|0)$/.test(value);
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
    peiPdfDownload = null;
    documentReview = { page, url, running: true, phase: "pdf", done: 0, total: 0, controller,
      requestIds: new Set(), result: null, error: "" };
    mount(body, page);
    try {
      const pages = await Pdf.readPdf(url, { signal: controller.signal,
        concurrency: page === "coordinator-pei-report" ? 3 : 1, onProgress: (done, total) => {
        documentReview.done = done; documentReview.total = total; mount(body, page);
      } });
      documentReview.result = page === "coordinator-pei-report" ? Pdf.extractPei(pages) : Pdf.extractDiary(pages);
      if (page === "coordinator-pei-report" && !documentReview.result.length)
        documentReview.error = "O PDF não trouxe seções de professor legíveis. Confira o documento original.";
      if (page === "coordinator-pei-report" && !documentReview.error && typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        documentReview.context = Pdf.extractPeiContext(pages);
        documentReview.trial = await beginConference("coordinator_pei", url);
        await analyzePeiTexts(body, page, documentReview);
        if (!documentReview.analysisError) finishTrialRun(documentReview.trial.key);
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
    for (let index = 0; index < candidates.length; index += 10) {
      if (state.controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
      const batches = [candidates.slice(index, index + 5), candidates.slice(index + 5, index + 10)]
        .filter((batch) => batch.length);
      const responses = await Promise.allSettled(batches.map(async (batch, offset) => {
        const requestId = `pei_${Date.now()}_${index + offset * 5}`;
        state.requestIds.add(requestId);
        try {
          const response = await chrome.runtime.sendMessage({ type:"ASSISTENTE_SIAP_COORDINATOR_REVIEW", requestId,
          payload:{ action:"coordinator_pei_review", runId:state.trial.runId, context:state.context,
            sections:batch.map(({ item, id }) => ({ id, subject:item.subject, fields:item.fieldTexts })) } });
          if (response?.ok && Array.isArray(response.reviews) && !state.controller.signal.aborted) {
            state.done += batch.length;
            mount(body, page);
          }
          return response;
        }
        finally { state.requestIds.delete(requestId); }
      }));
      if (state.controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
      for (let offset = 0; offset < batches.length; offset++) {
        const result = responses[offset];
        if (result.status === "rejected") {
          state.analysisError = "A conexão com a análise textual falhou. O PDF continua disponível para conferência.";
          break;
        }
        const response = result.value;
        if (!response?.ok || !Array.isArray(response.reviews)) {
          state.analysisError = `A análise de coerência e escrita não terminou. ${response?.message || "Tente conferir novamente."}`;
          break;
        }
        for (const { item, id } of batches[offset]) {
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
      }
      if (state.analysisError) break;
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
      const result = reviewedLesson(lesson);
      return `<section class="cm-card cm-coord"><h3>${escape(lesson.subject)} · turma ${escape(lesson.classroom)} · aula ${escape(lesson.number)}</h3>
        <p><strong>Metodologia</strong><br>${escape(lesson.methodology || "Não preenchida")}</p>
        <p><strong>Avaliação</strong><br>${escape(lesson.evaluation || "Não preenchida")}</p>
        ${result ? `<div class="cm-coord-lesson-result"><strong>Resultado da conferência</strong><p class="${result.verdict === "ready" ? "cm-coord-verdict-ready" : result.verdict === "observe" ? "cm-coord-verdict-observe" : "cm-coord-pei-status-manual"}">${result.verdict === "ready" ? "Nenhuma observação sugerida." : result.verdict === "observe" ? "Observação sugerida" : "Conferência manual necessária"}</p><p>${escape(result.reason)}</p>${result.verdict === "observe" && result.observation ? `<p><strong>Sugestão para a Observação Escola</strong><br>${escape(result.observation)}</p>` : ""}</div>` : `<p class="cm-note">Esta aula ainda não tem resultado de conferência disponível nesta aba.</p>`}
        <p class="cm-note">${lesson.validated ? "Esta aula está marcada como validada no SIAP." : "Esta aula ainda não está validada. A observação e a confirmação ficam no próprio formulário do SIAP."}</p></section>`;
    }
    const notes = {
      "coordinator-attendance-report": "O relatório de validação das aulas e frequências depende da seleção de turma e disciplina.",
      "coordinator-frequency-report": "O relatório de frequência por disciplina depende de período, turma e disciplina.",
      "coordinator-results-report": "O relatório de resultados é filtrado por turma e aluno. Nota zero não indica, por si só, ausência de lançamento."
    };
    return `<section class="cm-card cm-coord"><h3>${escape(Dom.PAGES[page])}</h3><p>${escape(notes[page] || "Consulte os registros no SIAP.")}</p></section>`;
  }

  function mount(body, page, license) {
    if (!body || !Dom.PAGES[page]) return;
    const planningScroll = page === "coordinator-planning-list" ? {
      scope: planningSelectionScope,
      panel: body.scrollTop,
      teachers: body.querySelector(".cm-coord-teacher-options")?.scrollTop
    } : null;
    if (license) coordinatorLicense = license;
    if (page === "coordinator-planning") saveReviewSnapshot();
    if (!freeCoordinator()) paidOnlyNotice = false;
    if (page === "coordinator-planning-list" && freeCoordinator()) {
      if (scan?.running) scan.controller.abort();
      else scan = null;
    }
    const activeArea = page === "coordinator-home" ? "" : page.includes("pei") ? "coordinator-pei" : page.includes("diary") || page.includes("attendance-report")
      ? "coordinator-diary" : "coordinator-planning";
    body.innerHTML = `${page === "coordinator-home" ? homeOverview() : ""}${trialCard()}${expiringGrantCard()}<nav class="cm-coord-areas${page === "coordinator-home" ? " cm-coord-home-areas" : ""}" aria-label="Áreas da coordenação">${AREAS.map(([name, url, area]) =>
      `<a href="${url}" ${activeArea === area ? 'aria-current="page"' : ""}>${escape(name)}</a>`).join("")}</nav>
      ${page === "coordinator-home" ? "" : page === "coordinator-planning" ? planningDetail() : page === "coordinator-planning-list" ? planningOverview() : otherPage(page)}
      ${page === "coordinator-home" ? "" : `<nav class="cm-card cm-coord-nav" aria-label="Áreas da coordenação"><h3>Abrir no SIAP</h3>${LINKS.map(([label, url]) =>
        `<a href="${url}">${escape(label)} ↗</a>`).join("")}</nav>`}`;
    if (planningScroll?.scope === planningSelectionScope) {
      const teacherList = body.querySelector(".cm-coord-teacher-options");
      if (teacherList && planningScroll.teachers != null) teacherList.scrollTop = planningScroll.teachers;
      if (planningScroll.panel != null) body.scrollTop = planningScroll.panel;
    }
    body.querySelector("[data-coord-pdf-review]")?.addEventListener("click", () => startPdfReview(body, page));
    body.querySelectorAll("[data-coord-export]").forEach((button) => button.addEventListener("click", () => {
      try {
        const data = coordinatorExportData(page);
        if (!data) throw new Error("Conclua a conferência antes de baixar o relatório.");
        window.SiapCoordinatorExport.download(button.dataset.coordExport, data.rows, data.meta);
      } catch (error) {
        button.insertAdjacentHTML("afterend", `<p class="cm-coord-trial-error" role="alert">${escape(error.message || "Não foi possível gerar o arquivo.")}</p>`);
      }
    }));
    body.querySelectorAll("[data-coord-pei-download]").forEach((button) => button.addEventListener("click", () =>
      downloadPeiReports(body, page, button.dataset.coordPeiDownload)));
    body.querySelector("[data-coord-pei-download-all]")?.addEventListener("click", () => downloadPeiReports(body, page));
    body.querySelector("[data-coord-diary-picker]")?.addEventListener("toggle", (event) => {
      diaryPickerOpen = event.target.open;
    });
    body.querySelector("[data-coord-diary-composition-picker]")?.addEventListener("toggle", (event) => {
      diaryCompositionOpen = event.target.open;
    });
    body.querySelectorAll("[data-coord-diary-select]").forEach((control) => control.addEventListener("change", async () => {
      const field = control.dataset.coordDiarySelect;
      if (field !== "teacher" && field !== "bimester") return;
      const oldTeacher = diaryPickerForSchool().teacher;
      diaryPickerForSchool()[field] = control.value;
      diarySearch = null;
      diaryReview = null;
      if (field === "teacher" && control.value !== oldTeacher) {
        diaryPicker.requestedCompositions.clear();
        diaryCompositions?.controller?.abort();
        diaryCompositions = null;
      }
      const panel = body.closest?.("#assistente-siap-panel");
      const scroll = panel?.scrollTop;
      mount(body, page);
      if (scroll != null) panel.scrollTop = scroll;
      if (field === "teacher" && control.value !== oldTeacher) await loadDiaryCompositions(body, page);
    }));
    body.querySelector("[data-coord-diary-composition-retry]")?.addEventListener("click", () => loadDiaryCompositions(body, page));
    body.querySelectorAll("[data-coord-diary-request-composition]").forEach((control) => control.addEventListener("change", () => {
      if (control.checked) diaryPicker.requestedCompositions.add(control.value);
      else diaryPicker.requestedCompositions.delete(control.value);
      diarySearch = null;
      diaryReview = null;
      const panel = body.closest?.("#assistente-siap-panel");
      const scroll = panel?.scrollTop;
      diaryCompositionOpen = !!control.closest("[data-coord-diary-composition-picker]")?.open;
      const optionsScroll = control.closest(".cm-coord-diary-composition-options")?.scrollTop;
      mount(body, page);
      const options = body.querySelector(".cm-coord-diary-composition-options");
      if (options && optionsScroll != null) options.scrollTop = optionsScroll;
      if (scroll != null) panel.scrollTop = scroll;
    }));
    body.querySelectorAll("[data-coord-diary-choice]").forEach((control) => control.addEventListener("change", () => {
      const field = control.dataset.coordDiaryChoice;
      if (!diaryPicker[field] || diaryReview?.running) return;
      const limitReached = field === "shift" && control.checked && !diaryPicker.shift.has(control.value) &&
        diaryPicker.shift.size >= 3;
      if (limitReached) {
        control.checked = false;
        diaryPicker.notice = "Selecione até três turnos por conferência.";
      } else {
        if (control.checked) diaryPicker[field].add(control.value);
        else diaryPicker[field].delete(control.value);
        diaryPicker.notice = "";
        diaryReview = null;
      }
      const panel = body.closest?.("#assistente-siap-panel");
      const scroll = panel?.scrollTop;
      const choices = [...body.querySelectorAll(".cm-coord-diary-chips")].map((list) => list.scrollTop);
      mount(body, page);
      [...body.querySelectorAll(".cm-coord-diary-chips")].forEach((list, index) => { list.scrollTop = choices[index] || 0; });
      if (scroll != null) panel.scrollTop = scroll;
    }));
    body.querySelector("[data-coord-diary-search]")?.addEventListener("click", () => runDiarySearch(body, page));
    body.querySelector("[data-coord-diary-search-cancel]")?.addEventListener("click", () => diarySearch?.controller?.abort());
    body.querySelector("[data-coord-diary-review]")?.addEventListener("click", () => runDiaryReview(body, page));
    body.querySelector("[data-coord-diary-download-pdf]")?.addEventListener("click", () => {
      try {
        window.SiapCoordinatorDiaryPdf.download({
          teacher: diarySearch?.teacherName || Dom.diaryList(document).teacher,
          bimester: diaryOptions(document, "bimester").find((option) => option.value === diaryPicker.bimester)?.label || diaryReview.results[0]?.row.bimester,
          results: diaryReview.results
        });
      } catch (error) {
        const button = body.querySelector("[data-coord-diary-download-pdf]");
        button?.insertAdjacentHTML("afterend", `<p class="cm-coord-trial-error" role="alert">${escape(error.message || "Não foi possível criar o PDF.")}</p>`);
      }
    });
    body.querySelector("[data-coord-diary-cancel]")?.addEventListener("click", () => diaryReview?.controller?.abort());
    body.querySelector("[data-coord-pdf-cancel]")?.addEventListener("click", () => {
      documentReview?.controller?.abort();
      for (const requestId of documentReview?.requestIds || [])
        chrome.runtime.sendMessage({ type:"ASSISTENTE_SIAP_AI_DRAFT_CANCEL", requestId }).catch(() => {});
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
    body.querySelectorAll("[data-coord-open-teacher]").forEach((button) => button.addEventListener("click", () =>
      openPlanningTeacher(body, page, button.dataset.coordOpenTeacher)));
    body.querySelectorAll("[data-coord-teacher]").forEach((checkbox) => checkbox.addEventListener("change", () => {
      if (scan?.running) return;
      if (checkbox.checked) selectedPlanningTeachers.add(checkbox.dataset.coordTeacher);
      else selectedPlanningTeachers.delete(checkbox.dataset.coordTeacher);
      scan = null;
      mount(body, page);
    }));
    body.querySelector("[data-coord-teachers-all]")?.addEventListener("click", () => {
      if (scan?.running) return;
      selectedPlanningTeachers = new Set([...body.querySelectorAll("[data-coord-teacher]")]
        .map((checkbox) => checkbox.dataset.coordTeacher));
      scan = null;
      mount(body, page);
    });
    body.querySelector("[data-coord-teachers-none]")?.addEventListener("click", () => {
      if (scan?.running) return;
      selectedPlanningTeachers.clear();
      scan = null;
      mount(body, page);
    });
    body.querySelector("[data-coord-cancel]")?.addEventListener("click", () => scan?.controller.abort());
    if ((page === "coordinator-planning-list" || page === "coordinator-planning") && pendingPlanningNavigation())
      queueMicrotask(() => {
        try { resumePlanningNavigation(body, page); }
        catch { stopPlanningNavigation(body, page, "Não foi possível continuar a abertura do calendário no SIAP."); }
      });
    body.querySelector("[data-coord-review]")?.addEventListener("click", () => runReview(body, page));
    body.querySelector("[data-coord-guidance]")?.addEventListener("input", (event) => {
      planningGuidance = String(event.target.value || "").slice(0, 1200);
    });
    body.querySelector("[data-coord-pending]")?.addEventListener("toggle", (event) => { pendingExpanded = event.target.open; });
    body.querySelector("[data-coord-review-reset]")?.addEventListener("click", () => {
      const previous = review;
      previous?.controller?.abort();
      if (previous?.requestId) chrome.runtime.sendMessage({ type: "ASSISTENTE_SIAP_AI_DRAFT_CANCEL", requestId: previous.requestId }).catch(() => {});
      if (previous?.scope) clearReviewSnapshot(previous.scope);
      review = null;
      mount(body, page);
    });
    body.querySelectorAll("[data-coord-observation]").forEach((field) => field.addEventListener("input", () => {
      const item = review?.items.find((entry) => entry.id === field.dataset.coordObservation);
      if (item) { item.observation = field.value.slice(0, 800); saveReviewSnapshot(); }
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
  // O painel pode estar recolhido depois do postback; a navegação pendente
  // precisa continuar mesmo antes de uma nova renderização do assistente.
  if (pendingPlanningNavigation() && /\/PlanejamentoProfessorEscola(?:Listagem|Edicao)\.aspx$/i.test(location.pathname || "")) {
    setTimeout(() => {
      const page = /Edicao\.aspx$/i.test(location.pathname) ? "coordinator-planning" : "coordinator-planning-list";
      const body = document.querySelector("#assistente-siap-panel .cm-body");
      try { resumePlanningNavigation(body, page); }
      catch { stopPlanningNavigation(body, page, "Não foi possível continuar a abertura do calendário no SIAP."); }
    }, 100);
  }
  if (typeof module === "object" && module.exports) module.exports = Object.freeze({
    saveResponseConfirms, refreshPlanningCalendar, approvalStatus, validationAvailability,
    eligibleBulkLessons, runReview, runDiaryReview, runDiarySearch, diaryChoices, approveReview, planningOverview, runScan,
    openPlanningTeacher, resumePlanningNavigation,
    oldDiaryContentDate, peiProgress
  });
})();
