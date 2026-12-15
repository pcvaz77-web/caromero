(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SiapCoordinatorDom = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PAGES = Object.freeze({
    "coordinator-home": "Acompanhamento da escola",
    "coordinator-planning-list": "Planejamentos",
    "coordinator-planning": "Planejamentos",
    "coordinator-lesson": "Conferência da aula",
    "coordinator-diary": "Diários",
    "coordinator-pei": "PEI",
    "coordinator-pei-report": "Relatório PEI",
    "coordinator-attendance-report": "Aulas e frequência",
    "coordinator-frequency-report": "Frequência por disciplina",
    "coordinator-diary-report": "Fechamento do diário",
    "coordinator-results-report": "Resultados"
  });

  const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
  const text = (element) => clean(element?.textContent);
  const selected = (doc, id) => {
    const element = doc.getElementById(id);
    return clean(element?.selectedOptions?.[0]?.textContent || element?.value);
  };
  const firstText = (element) => clean([...(element?.childNodes || [])]
    .filter((node) => node.nodeType === 3).map((node) => node.textContent).join(" "));

  function lessonState(block) {
    if (block.classList.contains("naoPlanejada")) return "missing";
    if (!block.classList.contains("planejada")) return "unknown";
    if (!block.classList.contains("validada")) return "waiting";
    return block.classList.contains("observacao") ? "observed" : "validated";
  }

  function planning(doc) {
    const root = doc.getElementById("cphFuncionalidade_cphCampos_ControleAcompanhamentoPlanejamentoProfessor");
    if (!root) return null;
    const teacher = text(doc.getElementById("h3TituloFuncionalidade"));
    const period = selected(doc, "cphFuncionalidade_cphCampos_ddlPeriodoReconhecer");
    const school = text(doc.querySelector(".nomeEscola")) || "Escola atual";
    const lessons = [];
    const bulkActions = [];
    let shift = "";
    for (const grid of root.querySelectorAll(".gridAula")) {
      let subject = "";
      for (const group of grid.children) {
        if (group.classList.contains("containerTituloDisciplina")) {
          subject = text(group.querySelector(".disciplina"));
          const button = group.querySelector(".botaoValidarDisciplina");
          if (subject && button) bulkActions.push({ subject, postback: button.getAttribute("onclick") || "",
            disciplineId: button.getAttribute("data-disciplina") || "" });
          continue;
        }
        if (!group.classList.contains("containerDisciplina")) continue;
        for (const row of group.querySelectorAll(".planejamentoContent")) {
        const classroom = firstText(row.querySelector(".turma")) || text(row.querySelector(".turma"));
        shift ||= text(row.querySelector(".turno"));
        for (const block of row.querySelectorAll(".aula")) {
          lessons.push({ subject, classroom, number: clean(block.getAttribute("numeroaula") || text(block)), state: lessonState(block),
            postback: block.getAttribute("onclick") || "", planId: block.getAttribute("codigoplanejamento") || "" });
        }
        }
      }
    }
    const counts = { missing: 0, waiting: 0, validated: 0, observed: 0, unknown: 0 };
    for (const lesson of lessons) counts[lesson.state]++;
    return { teacher, period, shift, school, lessons, bulkActions, counts };
  }

  function planningList(doc) {
    const table = doc.getElementById("cphFuncionalidade_gdvListagem");
    const rows = [...(table?.querySelectorAll("tr") || [])].slice(1).map((row) => ({
      teacher: text(row.querySelectorAll("td")[1]), postback: row.getAttribute("onclick") || ""
    })).filter((item) => item.teacher);
    return { teachers: rows.map((item) => item.teacher), rows,
      shift: selected(doc, "cphFuncionalidade_cphCampos_ddlTurno") };
  }

  function lessonDetail(doc) {
    if (!doc.getElementById("cphFuncionalidade_cphCampos_chValidado") ||
      !doc.getElementById("cphFuncionalidade_cphCampos_btnSalvarObservacoes")) return null;
    const read = (name) => clean(doc.getElementById(`cphFuncionalidade_cphCampos_${name}`)?.value);
    const skills = [...doc.querySelectorAll("#cphFuncionalidade_cphCampos_gdvExpectativas td")].map(text).filter(Boolean);
    const contents = [...doc.querySelectorAll(".conteudos [id*='divConteudo']")].map(text).filter(Boolean);
    return { grade: read("txtSerie"), subject: read("txtDisciplina"), classroom: read("txtTurma"),
      number: read("txtNumeroAula"), methodology: read("txtMetodologia"), evaluation: read("txtAvaliacao"),
      observation: read("txtObservacao"), validated: !!doc.getElementById("cphFuncionalidade_cphCampos_chValidado")?.checked,
      skills, contents };
  }

  function validationReport(doc) {
    const prefix = "cphFuncionalidade_cphCampos_";
    const scope = { composition: selected(doc, `${prefix}ddlComposicao`), series: selected(doc, `${prefix}ddlSerie`),
      shift: selected(doc, `${prefix}ddlTurno`), classroom: selected(doc, `${prefix}ddlTurma`),
      subject: selected(doc, `${prefix}ddlDisciplina`) };
    const overview = text(doc.getElementById("painelValidacao"));
    const count = (label) => {
      const match = overview.match(new RegExp(`Total de aulas ${label}:\\s*([\\d.,]+)`, "i"));
      return match ? Number(match[1].replace(/\D/g, "")) : null;
    };
    const table = doc.querySelector("#descritivoValidacao table");
    const rows = [];
    const headers = [...(table?.rows?.[0]?.cells || [])].map((cell) => text(cell).normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toUpperCase());
    if (["DISCIPLINA", "A. PREVISTAS", "A. PLANEJADAS", "A. EXECUTADAS", "A. NAO EXECUTADAS", "% FREQUENCIA"]
      .every((label) => headers.includes(label))) {
      const at = (cells, label) => text(cells[headers.indexOf(label)]);
      const numeric = (value) => /^\d[\d.,]*$/.test(value) ? Number(value.replace(/\D/g, "")) : null;
      for (const row of [...table.rows].slice(1)) {
        const cells = [...row.cells];
        const expected = numeric(at(cells, "A. PREVISTAS"));
        const planned = numeric(at(cells, "A. PLANEJADAS"));
        const executed = numeric(at(cells, "A. EXECUTADAS"));
        const notExecuted = numeric(at(cells, "A. NAO EXECUTADAS"));
        if ([expected, planned, executed, notExecuted].some((value) => value === null)) continue;
        rows.push({ subject: at(cells, "DISCIPLINA"), expected, planned, executed, notExecuted,
          attendance: at(cells, "% FREQUENCIA") });
      }
    }
    return { scope, overview: { expected: count("previstas"), planned: count("planejadas"),
      executed: count("executadas") }, rows };
  }

  function diaryList(doc) {
    const prefix = "cphFuncionalidade_cphCampos_";
    const teacher = selected(doc, `${prefix}ddlProfessor`).replace(/^\d{8,14}\s*-\s*/, "");
    const table = doc.getElementById("cphFuncionalidade_gdvListagem");
    const rows = [...(table?.rows || [])].slice(1).map((row) => {
      const cells = [...row.cells].map(text);
      const action = row.getAttribute?.("onclick")?.match(/__doPostBack\('([^']+)'\s*,\s*'([^']+)'\)/);
      return cells.length >= 8 ? { bimester: cells[2], composition: cells[3], series: cells[4], shift: cells[5],
        subject: cells[6], classroom: cells[7], ...(action ? { selectTarget: action[1],
          selectArgument: action[2] } : {}) } : null;
    }).filter(Boolean);
    return { teacher: /^selecione$/i.test(teacher) ? "" : teacher, rows };
  }

  function peiList(doc) {
    const table = doc.getElementById("cphFuncionalidade_gdvListagem");
    const rows = [...(table?.rows || [])].slice(1).map((row) => {
      const cells = [...row.cells].map(text);
      return cells.length >= 9 ? { series: cells[3], shift: cells[4], classroom: cells[5], student: cells[7] } : null;
    }).filter((row) => row?.student);
    return { rows };
  }

  function peiReportSelection(doc) {
    const prefix = "cphFuncionalidade_cphCampos_";
    const student = selected(doc, `${prefix}ddlEstudante`).replace(/^\d[\d-]*\s*-\s*/, "");
    return { student: /^selecione$/i.test(student) ? "" : student,
      bimester: selected(doc, `${prefix}ddlBimestre`), series: selected(doc, `${prefix}ddlSerie`),
      shift: selected(doc, `${prefix}ddlTurno`), classroom: selected(doc, `${prefix}ddlTurma`) };
  }

  return Object.freeze({ PAGES, lessonState, planning, planningList, lessonDetail, validationReport,
    diaryList, peiList, peiReportSelection });
});
