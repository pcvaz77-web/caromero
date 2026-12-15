(() => {
  "use strict";
  const CAUTION = "ATENÇÃO: O PDF NÃO COMPROVA ESTAS CHAMADAS. O PROFESSOR PODE TER SALVO TODOS COMO PRESENTES SEM CONFERIR AS FALTAS, OU AINDA NÃO TER REALIZADO A FREQUÊNCIA. CONFIRA NO SIAP.";
  const OLD_CONTENT = "Motivo possível: mudança de modulação. Verifique o PDF e o calendário do SIAP.";
  const COLORS = { navy: [25, 48, 88], blue: [36, 99, 188], pale: [237, 244, 253], ink: [38, 51, 70], muted: [92, 106, 121], green: [20, 116, 75], amber: [139, 82, 0], yellow: [255, 247, 216], border: [213, 225, 240] };
  const fmt = (value) => Number(value).toFixed(1).replace(".", ",");
  const uniqueDates = (items = []) => [...new Set(items)].sort((a, b) =>
    a.split("/").reverse().join("").localeCompare(b.split("/").reverse().join("")));
  const isOld = (value, today) => {
    const [day, month, year] = String(value).split("/").map(Number);
    if (!day || !month || !year) return false;
    return Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(year, month - 1, day) >= 45 * 86400000;
  };
  const safeFilename = (value) => String(value || "Professor").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 75);

  function build({ teacher, bimester, results, today = new Date(), jsPDF }) {
    if (!jsPDF) throw new Error("O gerador de PDF não está disponível.");
    if (!results?.length || results.some((item) => !item.report || item.error))
      throw new Error("Conclua a conferência de todos os diários antes de baixar o relatório.");
    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    const pageWidth = 210, pageHeight = 297, left = 17, right = 193, width = right - left;
    let y = 19;
    const color = (value) => pdf.setTextColor(...value);
    const page = () => { pdf.addPage(); y = 19; pdf.setFillColor(...COLORS.navy); pdf.rect(0, 0, pageWidth, 8, "F"); };
    const ensure = (height) => { if (y + height > pageHeight - 20) page(); };
    const lines = (value, maxWidth = width) => pdf.splitTextToSize(String(value ?? ""), maxWidth);
    const text = (value, { size = 10, bold = false, tone = COLORS.ink, indent = 0, gap = 2, lineHeight = 4.8 } = {}) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size); color(tone);
      const items = lines(value, width - indent);
      for (const item of items) { ensure(lineHeight); pdf.text(item, left + indent, y); y += lineHeight; }
      y += gap;
    };
    const heading = (value) => { ensure(14); pdf.setDrawColor(...COLORS.border); pdf.line(left, y, right, y); y += 6;
      text(value, { size: 12, bold: true, tone: COLORS.navy, gap: 3, lineHeight: 5.5 }); };
    const label = (value) => text(value, { size: 10, bold: true, tone: COLORS.blue, gap: 1 });
    const itemList = (items, render) => items.forEach((item) => text(`• ${render(item)}`, { size: 9.4, indent: 3, gap: 0, lineHeight: 4.5 }));
    const warning = (value) => {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
      const wrapped = lines(value, width - 10);
      const height = wrapped.length * 4.5 + 6;
      ensure(height + 3);
      pdf.setFillColor(...COLORS.yellow); pdf.setDrawColor(234, 204, 123);
      pdf.roundedRect(left, y - 2, width, height, 2, 2, "FD");
      color(COLORS.amber); wrapped.forEach((line, index) => pdf.text(line, left + 5, y + 3 + index * 4.5));
      y += height + 3;
    };
    const dates = (items) => itemList(uniqueDates(items), (date) => date);
    const students = (items, withScore = false) => itemList(items, (student) =>
      `nº ${student.order} · ${student.name}${withScore ? ` · média ${fmt(student.score)}` : ""}`);
    const shifts = [...new Set(results.map(({ row }) => row.shift))];
    const subjects = [...new Set(results.map(({ row }) => row.subject))];
    pdf.setFillColor(...COLORS.navy); pdf.rect(0, 0, pageWidth, 8, "F");
    text("PENDÊNCIAS DO DIÁRIO DO SIAP", { size: 16, bold: true, tone: COLORS.navy, lineHeight: 7, gap: 5 });
    text(`Professor: ${teacher || results[0].report.teacher}`, { size: 11, bold: true, gap: 1 });
    text(`Bimestre: ${bimester || results[0].row.bimester}  |  Turmas conferidas: ${results.length}`, { gap: 1 });
    text(`Disciplina${subjects.length === 1 ? "" : "s"} conferida${subjects.length === 1 ? "" : "s"}: ${subjects.join(", ")}`, { gap: 1 });
    text(`Turnos: ${shifts.join(", ")}`, { gap: 1 });
    text(`Gerado em ${today.toLocaleString("pt-BR")}`, { size: 8.5, tone: COLORS.muted, gap: 5 });
    text("Resultado da conferência dos relatórios do SIAP. As sinalizações abaixo requerem verificação pelo professor e pela coordenação.",
      { size: 9.5, tone: COLORS.muted, gap: 5 });
    for (const shift of shifts) {
      ensure(14); pdf.setFillColor(...COLORS.pale); pdf.roundedRect(left, y - 4, width, 11, 2, 2, "F");
      text(shift.toUpperCase(), { size: 11, bold: true, tone: COLORS.navy, indent: 4, gap: 8, lineHeight: 5 });
      for (const { row, report } of results.filter((item) => item.row.shift === shift)) {
        heading(`${row.series} · turma ${row.classroom} · ${row.subject}`);
        label("Frequência");
        const missing = uniqueDates(report.missingAttendance);
        const uncertain = uniqueDates(report.unconfirmedAttendance || []);
        if (missing.length) { text(`${missing.length} data(s) sem marcação no PDF:`, { gap: 1 }); dates(missing); }
        if (uncertain.length) { text(`${uncertain.length} data(s) sem comprovação no PDF:`, { gap: 1 }); dates(uncertain); warning(CAUTION); }
        if (!missing.length && !uncertain.length) text(report.attendanceDates === 0 ? "Sem chamadas verificáveis no PDF." : "OK", { tone: report.attendanceDates === 0 ? COLORS.amber : COLORS.green });
        label("Conteúdo executado");
        const contentDates = uniqueDates(report.content.missing);
        const old = contentDates.filter((date) => isOld(date, today));
        const recent = contentDates.filter((date) => !old.includes(date));
        if (recent.length) { text(`${recent.length} aula(s) não executada(s):`, { gap: 1 }); dates(recent); }
        if (old.length) { text(`${old.length} aula(s) antiga(s) sem execução no PDF · conferir:`, { gap: 1 }); dates(old);
          text(OLD_CONTENT, { size: 9, tone: COLORS.amber }); }
        if (!contentDates.length) text("OK", { tone: COLORS.green });
        label("Notas do bimestre");
        const grades = report.grades;
        if (grades.applicable === false) text("Não se aplica a Estudo Orientado.");
        else {
          if (grades.zero.length) { text(`${grades.zero.length} aluno(s) com média 0,0 · conferir lançamento:`, { gap: 1 }); students(grades.zero); }
          if (grades.blank.length) { text(`${grades.blank.length} aluno(s) sem valor legível:`, { gap: 1 }); students(grades.blank); }
          if (grades.belowSix.length) { text(`${grades.belowSix.length} estudante(s) abaixo de 6,0:`, { gap: 1 }); students(grades.belowSix, true); }
          if (!grades.zero.length && !grades.blank.length) text("OK", { tone: COLORS.green });
          text("Transferidos e remanejados não entram na contagem. Média 0,0 também pode ser nota registrada.",
            { size: 8.5, tone: COLORS.muted, gap: 4 });
        }
      }
    }
    const pages = pdf.getNumberOfPages();
    for (let number = 1; number <= pages; number++) {
      pdf.setPage(number); pdf.setDrawColor(...COLORS.border); pdf.line(left, 282, right, 282);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); color(COLORS.muted);
      pdf.text("Assistente SIAP · Coordenação", left, 288);
      pdf.text(`Página ${number} de ${pages}`, right, 288, { align: "right" });
    }
    return pdf;
  }

  function download(data) {
    const constructor = data.jsPDF || globalThis.jspdf?.jsPDF;
    const pdf = build({ ...data, jsPDF: constructor });
    const blob = pdf.output("blob");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `Pendencias-do-diario-do-SIAP-${safeFilename(data.teacher)}-${safeFilename(data.bimester)}.pdf`;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const api = Object.freeze({ build, download, uniqueDates, CAUTION });
  if (typeof window !== "undefined") window.SiapCoordinatorDiaryPdf = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})();
