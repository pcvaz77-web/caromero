(() => {
  "use strict";
  const REPORT = "/RelatorioPlanoEducacionalIndividualizadoPEI.aspx";
  const Pdf = window.SiapCoordinatorPdf;
  const Export = window.SiapCrePeiExport;
  const fields = ["Municipio", "Escola", "Composicao", "Serie", "Turno", "Turma", "Bimestre", "Estudante"];
  const state = { frame:null, running:false, stop:false, ready:false, epoch:0, choices:{}, filters:{municipality:"",school:"",bimester:""}, results:[], checked:0, progress:0, completed:false, view:"", errors:[], position:"", message:"", trialError:"", exportError:"", pendingRunId:"" };
  let body = null;
  let creLicense = null;
  let openingReport = false;
  const escape = (value) => String(value || "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&#39;"}[char]));
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const freeTrial = () => creLicense?.mode === "external" && creLicense?.status === "free";
  const hasAccess = () => creLicense?.active === true;
  const accessMessage = "ENTRE COM SEU E-MAIL E ATIVE O TESTE GRÁTIS, UM PLANO OU UMA CONCESSÃO PARA USAR A AUDITORIA DE PEI - CRE.";
  const remaining = () => Math.max(0, Number(creLicense?.creFreeUses?.pei ?? 0));
  const trialSelection = (filters, choices) => [["municipality", "município"], ["school", "escola"], ["bimester", "bimestre"]]
    .find(([key]) => !filters[key] || !choices[key]?.some((item) => item.value === filters[key]))?.[1] || "";
  const salesActions = () => `<div class="cm-sales-actions"><a class="cm-btn cm-sales-plans-link" href="https://sistemacarometro.com.br/assistente-siap#planos" target="_blank" rel="noopener noreferrer">VER PLANOS</a><a class="cm-btn cm-sales-owner-link" href="https://wa.me/5561998971069?text=${encodeURIComponent("Olá! Quero contratar o Assistente SIAP diretamente com o proprietário.")}" target="_blank" rel="noopener noreferrer">COMPRE DIRETO COM O DONO</a></div>`;
  const frameDoc = () => {
    try { return state.frame?.contentDocument; } catch { return null; }
  };
  const control = (name) => {
    const doc = frameDoc();
    return doc?.getElementById(`cphFuncionalidade_cphCampos_ddl${name}`) ||
      doc?.querySelector(`select[id$="ddl${name}"], select[name$="$ddl${name}"]`);
  };
  function options(name) {
    return [...(control(name)?.options || [])].filter((option) => option.value && !/^(?:-1|0)$/.test(option.value) &&
      !/^(?:selecione|escolha|todos?\b|todas?\b)/i.test(option.textContent.trim()))
      .map((option) => ({value:option.value, label:option.textContent.trim()}));
  }
  function snapshot() {
    state.choices.municipality = options("Municipio");
    state.choices.school = options("Escola");
    state.choices.bimester = options("Bimestre");
  }
  function ensureFrame() {
    if (state.frame?.isConnected) return;
    const frame = document.createElement("iframe");
    frame.title = "Consulta de PEI da CRE";
    frame.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;border:0";
    frame.src = REPORT;
    document.documentElement.append(frame);
    state.frame = frame;
  }
  async function waitReady() {
    for (let i = 0; i < 100; i++) {
      if (state.stop) throw new Error("Varredura interrompida.");
      if (control("Municipio") && control("Bimestre")) return;
      if (/login\.aspx/i.test(frameDoc()?.location?.pathname || "")) throw new Error("Sessão do SIAP encerrada. Entre novamente.");
      await pause(200);
    }
    throw new Error("A tela de relatório PEI não carregou os filtros esperados.");
  }
  async function choose(name, value) {
    const select = control(name);
    if (!select || ![...select.options].some((item) => item.value === value))
      throw new Error(`Filtro ${name} indisponível após atualizar o SIAP.`);
    if (select.value === value) return;
    const loaded = new Promise((resolve) => state.frame.addEventListener("load", resolve, {once:true}));
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles:true}));
    await Promise.race([loaded, pause(3000)]);
    await waitReady();
  }
  async function resetReport() {
    const loaded = new Promise((resolve) => state.frame.addEventListener("load", () => resolve(true), {once:true}));
    state.frame.src = REPORT;
    if (!await Promise.race([loaded, pause(20000).then(() => false)]))
      throw new Error("O relatório PEI não respondeu ao recarregamento.");
    await waitReady();
  }
  async function availableOptions(name) {
    let choices = options(name);
    for (let attempt = 0; !choices.length && attempt < 4 && !state.stop; attempt++) {
      await pause(250);
      choices = options(name);
    }
    return choices;
  }
  function render() {
    if (!body) return;
    const select = (key, title, choices, allLabel) => {
      const selected = choices?.find((item) => item.value === state.filters[key])?.label || (freeTrial() ? `Selecione ${title.toLowerCase()}` : allLabel);
      return `<label class="cm-cre-filter"><span class="cm-cre-filter-title">${title}</span><span class="cm-cre-select-wrap"><select data-cre-filter="${key}" aria-label="${title}" title="${escape(selected)}" ${state.running ? "disabled" : ""}><option value="" ${freeTrial() ? "disabled" : ""} ${!state.filters[key] ? "selected" : ""}>${freeTrial() ? `Selecione ${title.toLowerCase()}` : allLabel}</option>${(choices || []).map((item) => `<option value="${escape(item.value)}" ${state.filters[key] === item.value ? "selected" : ""}>${escape(item.label)}</option>`).join("")}</select></span><span class="cm-cre-filter-value">${escape(selected)}</span></label>`;
    };
    const rows = state.results.filter((item) => item.status === "ausente" || item.status === "parcial");
    const teachers = new Set(rows.filter((item) => item.teacher && item.teacher !== "Professor não identificado")
      .map((item) => `${item.school}|${item.teacher}`)).size;
    const percentage = Math.max(0, Math.min(100, Math.round(state.progress)));
    const complete = percentage === 100 && state.completed;
    const resultItem = (item) => `<article class="cm-coord-review cm-cre-result-item"><strong class="cm-cre-result-school">${escape(item.school)}</strong><p>Município: ${escape(item.municipality || "Não identificado")}</p><p><strong>Professor:</strong> ${escape(item.teacher)}</p><p><strong>Estudante:</strong> ${escape(item.student)}</p><p>${escape(item.composition)} · ${escape(item.series)} · ${escape(item.shift)} · turma ${escape(item.classroom)} · ${escape(item.bimester)}</p><p><strong class="cm-cre-pei-status">${item.status === "ausente" ? "PEI NÃO REALIZADO" : "PEI PARCIALMENTE PREENCHIDO"}</strong> · ${escape(item.subject)} · <a class="cm-cre-pdf-link" href="${escape(item.url)}#page=${item.page}" target="_blank" rel="noopener noreferrer">PDF, PÁGINA ${item.page} ↗</a></p></article>`;
    const groups = new Map();
    for (const item of rows.filter((row) => row.teacher && row.teacher !== "Professor não identificado")) {
      const key = `${item.school}|${item.teacher}`;
      if (!groups.has(key)) groups.set(key, {teacher:item.teacher, school:item.school, items:[]});
      groups.get(key).items.push(item);
    }
    const stat = (value, label, view = "") => view ? `<button type="button" data-cre-view="${view}" aria-pressed="${state.view === view}" ${value ? "" : "disabled"}><strong>${value}</strong><span>${label}</span></button>` : `<div><strong>${value}</strong><span>${label}</span></div>`;
    const results = state.view === "pending" ? `<section id="cm-cre-results" class="cm-cre-results"><h4>Pendências de PEI</h4><p>${rows.length} seção(ões) ausente(s) ou parcial(is) nos relatórios lidos.</p><div class="cm-coord-reviews">${rows.map(resultItem).join("")}</div></section>` :
      state.view === "teachers" ? `<section id="cm-cre-results" class="cm-cre-results"><h4>Professores com pendência</h4><div class="cm-cre-teacher-list">${[...groups.values()].map((group) => `<article class="cm-cre-teacher-row"><strong>${escape(group.teacher)} <span class="cm-cre-teacher-count">- ${group.items.length} ${group.items.length === 1 ? "pendência" : "pendências"}</span></strong><span class="cm-cre-teacher-school">${escape(group.school)}</span></article>`).join("")}</div></section>` : "";
    const trialCard = freeTrial() ? `<section class="cm-card cm-license ${remaining() ? "cm-license-warning" : "cm-license-expired"}"><h3>Teste grátis da Auditoria de PEI - CRE</h3>${remaining() ? `<p>${remaining()} de 2 varredura(s) restante(s). Escolha um município, uma escola e um bimestre por varredura.</p>` : `<p class="cm-coord-paid-only" role="alert">SEU TESTE GRÁTIS TERMINOU. AS 2 VARREDURAS DA AUDITORIA DE PEI - CRE FORAM UTILIZADAS.</p>${salesActions()}`}</section>` : "";
    body.innerHTML = `${trialCard}<section class="cm-card"><h3>Auditoria de PEI - CRE</h3><p>Selecione o município, a escola e o bimestre. O assistente percorrerá as demais opções do relatório do SIAP e lerá o PDF de cada estudante.</p>
      ${state.ready ? `<div class="cm-cre-filters">${select("municipality", "Município", state.choices.municipality, "Todos os municípios")}${select("school", "Escola", state.choices.school, "Todas as escolas")}${select("bimester", "Bimestre", state.choices.bimester, "Todos os bimestres")}</div>` : '<button class="cm-btn cm-full" data-cre-retry>Carregar filtros do SIAP</button>'}
      <div class="cm-actions"><button class="cm-btn cm-primary cm-full cm-cre-start" data-cre-start ${!state.ready || state.running || !hasAccess() || freeTrial() && remaining() === 0 ? "disabled" : ""}>Iniciar varredura</button>${state.running ? '<button class="cm-btn cm-full" data-cre-stop>Parar</button>' : ""}</div>
      ${state.trialError ? `<p class="cm-cre-trial-error" role="alert">${escape(state.trialError)}</p>` : ""}
      ${complete && state.message === "Varredura concluída." ? "" : `<p role="status" class="cm-cre-message">${escape(state.message || (state.ready ? "Pronto para consultar." : "Abrindo relatório PEI."))}</p>`}
      ${state.position ? `<p class="cm-note">Consultando: ${escape(state.position)}</p>` : ""}
      <div class="cm-cre-progress" data-complete="${complete}"><div class="cm-cre-progress-label"><strong>Percurso da varredura${complete ? " concluída" : ""}</strong><span>${percentage}%</span></div><div class="cm-cre-progress-track" role="progressbar" aria-label="Percurso da varredura" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percentage}"><span style="width:${percentage}%"></span></div></div>
      <div class="cm-coord-stats cm-cre-stats">${stat(state.checked, "Relatórios lidos")}${stat(rows.length, "Pendências de PEI", "pending")}${stat(teachers, "Professores com pendência", "teachers")}</div>
      ${rows.length && !state.view ? '<p class="cm-cre-results-hint">Clique em um dos contadores de pendências para ver os resultados.</p>' : ""}
      ${results}
      ${rows.length ? `<div class="cm-cre-downloads" role="group" aria-label="Baixar resultados"><button class="cm-btn cm-primary cm-cre-download" type="button" data-cre-pdf>Baixar PDF organizado</button><button class="cm-btn cm-primary cm-cre-download" type="button" data-cre-xlsx>Baixar planilha Excel</button>${state.exportError ? `<p class="cm-cre-trial-error" role="alert">${escape(state.exportError)}</p>` : ""}<button class="cm-btn cm-primary cm-cre-download" type="button" data-cre-csv>Baixar CSV para planilha</button></div>` : ""}
      ${state.errors.length ? `<details><summary>Falhas de consulta (${state.errors.length})</summary><ul>${state.errors.map((item) => `<li>${escape(item)}</li>`).join("")}</ul></details>` : ""}
      <p class="cm-note">Apenas seções do professor marcadas como ausentes ou parciais no PDF entram na lista. Filtros sem turma ou estudante são ignorados. Relatórios que não puderam ser lidos aparecem nas falhas.</p></section>`;
    body.querySelectorAll("[data-cre-filter]").forEach((element) => element.addEventListener("change", async () => {
      const key = element.dataset.creFilter;
      if (state.filters[key] !== element.value) state.pendingRunId = "";
      state.filters[key] = element.value;
      if (key === "municipality" && element.value) {
        try { await choose("Municipio", element.value); snapshot(); state.filters.school = ""; } catch (error) { state.message = error.message; }
      }
      render();
    }));
    body.querySelector("[data-cre-start]")?.addEventListener("click", start);
    body.querySelector("[data-cre-stop]")?.addEventListener("click", () => { state.stop = true; state.message = "Parando após a consulta atual…"; render(); });
    body.querySelector("[data-cre-retry]")?.addEventListener("click", prepare);
    body.querySelectorAll("[data-cre-view]").forEach((button) => button.addEventListener("click", () => {
      state.view = button.dataset.creView;
      render();
      body.querySelector("#cm-cre-results")?.scrollIntoView({block:"nearest", behavior:"smooth"});
    }));
    body.querySelector("[data-cre-pdf]")?.addEventListener("click", downloadPdf);
    body.querySelector("[data-cre-xlsx]")?.addEventListener("click", downloadXlsx);
    body.querySelector("[data-cre-csv]")?.addEventListener("click", downloadCsv);
  }
  function setProgress(value) {
    state.progress = Math.max(state.progress, Math.min(100, value));
    const percentage = Math.round(state.progress);
    const track = body?.querySelector(".cm-cre-progress-track");
    track?.setAttribute("aria-valuenow", String(percentage));
    if (track?.firstElementChild) track.firstElementChild.style.width = `${percentage}%`;
    const label = body?.querySelector(".cm-cre-progress-label span");
    if (label) label.textContent = `${percentage}%`;
  }
  function buildPdf(results, selection = {}, PdfClass = globalThis.jspdf?.jsPDF, today = new Date()) {
    if (!PdfClass) throw new Error("O gerador de PDF não está disponível nesta instalação.");
    const rows = (results || []).filter((item) => ["ausente", "parcial"].includes(item.status))
      .sort((a, b) => [a.school, a.teacher, a.student, a.subject].join("|").localeCompare(
        [b.school, b.teacher, b.student, b.subject].join("|"), "pt-BR", {numeric:true}));
    if (!rows.length) throw new Error("Ainda não há pendências de PEI para baixar.");
    const pdf = new PdfClass({unit:"mm", format:"a4", compress:true});
    const left = 16, right = 194, width = right - left;
    let y = 18, school = "", teacher = "";
    const page = () => { pdf.addPage(); pdf.setFillColor(18, 48, 92); pdf.rect(0, 0, 210, 7, "F"); y = 18; school = ""; teacher = ""; };
    pdf.setFillColor(18, 48, 92); pdf.rect(0, 0, 210, 7, "F");
    const ensure = (height) => { if (y + height > 276) page(); };
    const write = (value, {size=9, bold=false, color=[38, 51, 70], gap=2, height=4.6} = {}) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(size); pdf.setTextColor(...color);
      for (const part of pdf.splitTextToSize(String(value ?? ""), width)) {
        ensure(height); pdf.text(part, left, y); y += height;
      }
      y += gap;
    };
    const measure = (value, {size=9, bold=false, gap=2, height=4.6} = {}) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size);
      return pdf.splitTextToSize(String(value ?? ""), width).length * height + gap;
    };
    const selectedLabel = (key, fallback) => selection[key] || fallback;
    write("PENDÊNCIAS DE PEI - CRE", {size:17, bold:true, color:[18, 48, 92], height:7, gap:4});
    write(`Município: ${selectedLabel("municipality", "todos")}  |  Escola: ${selectedLabel("school", "todas")}`, {size:9, gap:1});
    write(`Bimestre: ${selectedLabel("bimester", "todos")}  |  Gerado em: ${today.toLocaleString("pt-BR")}`, {size:9, gap:1});
    write(`${rows.length} pendência(s) identificada(s) nos relatórios lidos.`, {bold:true, gap:5});
    for (const item of rows) {
      const studentText = `Estudante: ${item.student || "Não identificado"}`;
      const scopeText = `${item.composition || "Composição não identificada"}  |  ${item.series || "Série não identificada"}  |  ${item.shift || "Turno não identificado"}  |  Turma ${item.classroom || "?"}`;
      const subjectText = `${item.bimester || "Bimestre não identificado"}  |  ${item.subject || "Componente não identificado"}`;
      const statusText = item.status === "ausente" ? "PEI NÃO REALIZADO" : "PEI PARCIALMENTE PREENCHIDO";
      const sourceText = `PDF do SIAP, p. ${item.page || "?"}`;
      const itemHeight = measure(studentText, {bold:true, gap:1}) + measure(scopeText, {size:8.5, gap:1}) +
        measure(subjectText, {size:8.5, gap:1}) + 8;
      const teacherHeight = measure(`PROFESSOR: ${item.teacher || "Não identificado"}`, {size:10, bold:true, gap:4});
      const headingHeight = item.school !== school ? 6 +
        measure(`ESCOLA: ${item.school || "Não identificada"}`, {size:11, bold:true, gap:1, height:5.2}) +
        measure(`Município: ${item.municipality || "Não identificado"}`, {size:8.5, gap:4}) + teacherHeight :
        item.teacher !== teacher ? teacherHeight : 0;
      ensure(itemHeight + headingHeight);
      if (item.school !== school) {
        pdf.setDrawColor(195, 213, 237); pdf.line(left, y, right, y); y += 6;
        write(`ESCOLA: ${item.school || "Não identificada"}`, {size:11, bold:true, color:[18, 48, 92], gap:1, height:5.2});
        write(`Município: ${item.municipality || "Não identificado"}`, {size:8.5, gap:4});
        school = item.school; teacher = "";
      }
      if (item.teacher !== teacher) {
        write(`PROFESSOR: ${item.teacher || "Não identificado"}`, {size:10, bold:true, color:[18, 48, 92], gap:4});
        teacher = item.teacher;
      }
      ensure(itemHeight);
      write(studentText, {bold:true, gap:1});
      write(scopeText, {size:8.5, gap:1});
      write(subjectText, {size:8.5, gap:1});
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.setTextColor(173, 31, 48);
      pdf.text(statusText, left, y);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(25, 89, 172);
      pdf.text(sourceText, right, y, {align:"right"});
      y += 8;
    }
    const total = pdf.getNumberOfPages();
    for (let number = 1; number <= total; number++) {
      pdf.setPage(number); pdf.setDrawColor(207, 220, 238); pdf.line(left, 282, right, 282);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(92, 106, 121);
      pdf.text("Assistente SIAP", left, 288);
      pdf.text(`Página ${number} de ${total}`, right, 288, {align:"right"});
    }
    return pdf;
  }
  function selectedScope() {
    const label = (key, fallback) => state.choices[key]?.find((item) => item.value === state.filters[key])?.label || fallback;
    return {municipality:label("municipality", "todos"), school:label("school", "todas"), bimester:label("bimester", "todos")};
  }
  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = filename;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function downloadPdf() {
    if (!hasAccess() && !(freeTrial() && state.completed)) { state.exportError = accessMessage; render(); return; }
    try {
      const pdf = buildPdf(state.results, selectedScope());
      saveBlob(pdf.output("blob"), "pendencias-pei-cre.pdf");
    } catch (error) { state.message = error.message || "Não foi possível gerar o PDF."; render(); }
  }
  function downloadXlsx() {
    if (!hasAccess()) { state.exportError = accessMessage; render(); return; }
    if (freeTrial()) { state.exportError = "O TESTE GRÁTIS NÃO PERMITE BAIXAR A PLANILHA EM EXCEL."; render(); return; }
    try {
      if (!Export?.buildXlsx) throw new Error("O gerador de planilha não foi carregado.");
      saveBlob(Export.buildXlsx(state.results, {...selectedScope(), reportsRead:state.checked}), "pendencias-pei-cre.xlsx");
    } catch (error) { state.message = error.message || "Não foi possível gerar a planilha."; render(); }
  }
  function downloadCsv() {
    if (!hasAccess() && !(freeTrial() && state.completed)) { state.exportError = accessMessage; render(); return; }
    try {
      if (!Export?.buildCsv) throw new Error("O gerador de CSV não foi carregado.");
      saveBlob(new Blob(["\uFEFF", Export.buildCsv(state.results)], {type:"text/csv;charset=utf-8"}), "pendencias-pei-cre.csv");
    } catch (error) { state.message = error.message || "Não foi possível gerar o CSV."; render(); }
  }
  async function prepare() {
    if (!hasAccess()) return;
    const epoch = state.epoch;
    try { ensureFrame(); await waitReady(); if (epoch !== state.epoch) return; snapshot(); state.ready = true; state.message = "Filtros carregados do SIAP."; }
    catch (error) { state.message = error.message; }
    render();
  }
  async function reportPdf() {
    const button = frameDoc()?.getElementById("cphFuncionalidade_btnVisualizarRelatorio");
    if (!button) throw new Error("Botão Visualizar Relatório não encontrado.");
    frameDoc().querySelectorAll('iframe[src*="PDFView/"], iframe[src$=".pdf"]').forEach((viewer) => viewer.remove());
    button.click();
    for (let i = 0; i < 100; i++) {
      if (state.stop) throw new Error("Varredura interrompida.");
      const url = Pdf?.pdfUrl(frameDoc(), state.frame.contentWindow.location.href);
      if (url) return url;
      await pause(200);
    }
    throw new Error("O SIAP não disponibilizou o PDF do estudante.");
  }
  async function visit(level, context, from = 0, to = 100) {
    if (state.stop) return;
    if (level === fields.length) {
      state.position = `${context.school} · ${context.student}`;
      render();
      try {
        const url = await reportPdf();
        const pages = await Pdf.readPdf(url);
        if (state.stop || !creLicense) return;
        const sections = Pdf.extractPei(pages);
        if (!sections.length) throw new Error("PDF sem seções de professor legíveis.");
        state.checked++;
        for (const section of sections) if (["ausente", "parcial"].includes(section.status))
          state.results.push({...context, teacher:section.teacher || "Professor não identificado", subject:section.subject || "Componente não identificado", status:section.status, page:section.page, url});
      } catch (error) { state.errors.push(`${state.position}: ${error.message}`); }
      setProgress(to);
      render();
      return;
    }
    const name = fields[level];
    const filter = {Municipio:"municipality",Escola:"school",Bimestre:"bimester"}[name];
    const offered = await availableOptions(name);
    const choices = offered.filter((item) => !filter || !state.filters[filter] || state.filters[filter] === item.value);
    if (!choices.length) {
      const description = [context.school, context.composition, context.series, context.shift, context.classroom].filter(Boolean).join(" · ") || context.municipality || "CRE";
      if (filter && state.filters[filter] && offered.length) {
        state.errors.push(`${description}: o filtro de ${name} selecionado não está disponível no SIAP.`);
        render();
      } else if (name === "Municipio") {
        state.errors.push("O SIAP não ofereceu municípios para a CRE.");
        render();
      }
      setProgress(to);
      return;
    }
    for (const [index, choice] of choices.entries()) {
      if (state.stop) return;
      try {
        await choose(name, choice.value);
        const key = {Municipio:"municipality",Escola:"school",Composicao:"composition",Serie:"series",Turno:"shift",Turma:"classroom",Bimestre:"bimester",Estudante:"student"}[name];
        const start = from + (to - from) * index / choices.length;
        const end = from + (to - from) * (index + 1) / choices.length;
        await visit(level + 1, {...context, [key]:choice.label}, start, end);
      } catch (error) { state.errors.push(`${context.school || context.municipality || "CRE"} · ${choice.label}: ${error.message}`); render(); }
      setProgress(from + (to - from) * (index + 1) / choices.length);
    }
  }
  async function start() {
    if (state.running) return;
    state.trialError = "";
    if (!hasAccess()) { state.trialError = accessMessage; render(); return; }
    const epoch = state.epoch;
    state.running = true; state.stop = false; render();
    const status = await chrome.runtime.sendMessage({type:"ASSISTENTE_SIAP_LICENSE_STATUS"}).catch(() => null);
    if (epoch !== state.epoch) return;
    if (!status?.ok || status.license?.active !== true) {
      creLicense = status?.license || null;
      state.running = false;
      state.trialError = accessMessage;
      render();
      return;
    }
    creLicense = status.license;
    window.dispatchEvent(new CustomEvent("assistente-siap-cre-license", {detail:creLicense}));
    if (freeTrial()) {
      if (!remaining()) { state.running = false; state.trialError = "SEU TESTE GRÁTIS TERMINOU. ESCOLHA UM PLANO PARA CONTINUAR."; render(); return; }
      const missing = trialSelection(state.filters, state.choices);
      if (missing) { state.running = false; state.trialError = `NO TESTE GRÁTIS, ESCOLHA UM ${missing} ESPECÍFICO ANTES DE INICIAR A VARREDURA.`; render(); return; }
    }
    if (freeTrial()) {
      state.pendingRunId ||= crypto.randomUUID();
      const response = await chrome.runtime.sendMessage({type:"ASSISTENTE_SIAP_COORDINATOR_REVIEW",
        payload:{action:"coordinator_trial_start", feature:"cre_pei", runId:state.pendingRunId,
          municipality:state.filters.municipality, school:state.filters.school, bimester:state.filters.bimester}}).catch(() => null);
      if (epoch !== state.epoch) return;
      if (response?.license) {
        creLicense = response.license;
        window.dispatchEvent(new CustomEvent("assistente-siap-cre-license", {detail:creLicense}));
      }
      if (!response?.ok) {
        if (response?.code === "free_limit_reached" || response?.code === "license_expired") state.pendingRunId = "";
        state.trialError = response?.code === "free_limit_reached"
          ? "SEU TESTE GRÁTIS TERMINOU. AS 2 VARREDURAS DA AUDITORIA DE PEI - CRE FORAM UTILIZADAS."
          : response?.message || "NÃO FOI POSSÍVEL CONFERIR OS USOS DO TESTE GRÁTIS. TENTE NOVAMENTE.";
        state.running = false; render(); return;
      }
      state.pendingRunId = "";
    }
    state.checked = 0; state.progress = 0; state.completed = false; state.view = ""; state.results = []; state.errors = []; state.exportError = ""; state.message = "Varredura em andamento…"; render();
    try { await resetReport(); if (epoch !== state.epoch) return; await visit(0, {}); if (epoch !== state.epoch) return; state.message = state.stop ? "Varredura interrompida; resultados parciais." : "Varredura concluída."; if (!state.stop) { state.progress = 100; state.completed = true; } }
    catch (error) { state.message = error.message; }
    state.running = false; state.position = ""; render();
  }
  function resetAccount() {
    state.epoch++;
    state.stop = true;
    state.running = false;
    state.frame?.remove?.();
    state.frame = null;
    state.ready = false;
    state.results = [];
    state.checked = 0;
    state.progress = 0;
    state.completed = false;
    state.pendingRunId = "";
    state.position = "";
    creLicense = null;
    body = null;
  }
  window.SiapCrePeiPanel = {buildPdf, trialSelection, resetAccount, hasResults:() => state.running || state.results.length > 0, mount(target, page, license) {
    body = target;
    creLicense = license || null;
    if (page === "cre-home") {
      target.innerHTML = `<section class="cm-card"><h3>Auditoria de PEI - CRE</h3><p>Consulte pendências por município, escola, estudante, bimestre e professor.</p><a class="cm-btn cm-primary cm-full" href="${REPORT}">Abrir relatório PEI e iniciar</a></section>`;
      if (!openingReport) {
        openingReport = true;
        setTimeout(() => location.assign(REPORT), 400);
      }
      return;
    }
    render();
    if (hasAccess() && !state.ready && !state.frame) prepare();
  }};
})();
