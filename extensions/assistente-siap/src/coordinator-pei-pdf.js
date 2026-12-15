(() => {
  "use strict";
  const FIELD = { expectations:"Expectativas de aprendizagem", contents:"Conteúdos propostos",
    methodology:"Estratégias/Metodologias", evaluation:"Procedimentos e instrumentos de avaliação" };
  const KIND = { coherence:"Incoerência evidente", language:"Erro ortográfico", irrelevant:"Trecho alheio ao PEI" };
  const FIELD_ORDER = Object.keys(FIELD);
  const NAVY = [25, 48, 88], INK = [38, 51, 70], MUTED = [92, 106, 121], RED = [159, 43, 49];
  const filename = (value) => String(value || "Professor").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 75);
  const findings = (item) => {
    const reviewed = item.analysis?.findings || [];
    return [...reviewed, ...(item.copiedFindings || []).filter((local) =>
      !reviewed.some((finding) => finding.field === local.field && finding.kind === local.kind))];
  };
  const pending = (item) => ["ausente", "parcial"].includes(item.status) || findings(item).length > 0;

  function build({ teacher, selection = {}, results, jsPDF, today = new Date() }) {
    if (!jsPDF) throw new Error("O gerador de PDF não está disponível.");
    const items = (results || []).filter((item) => item.teacher === teacher && pending(item));
    if (!items.length) throw new Error("Este professor não possui pendências para o relatório.");
    const pdf = new jsPDF({ unit:"mm", format:"a4", compress:true });
    const left = 17, right = 193, width = right - left;
    let y = 19;
    const page = () => { pdf.addPage(); pdf.setFillColor(...NAVY); pdf.rect(0, 0, 210, 8, "F"); y = 19; };
    const ensure = (height) => { if (y + height > 276) page(); };
    const text = (value, { size = 10, bold = false, tone = INK, indent = 0, gap = 2, height = 4.8 } = {}) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size); pdf.setTextColor(...tone);
      const lines = pdf.splitTextToSize(String(value ?? ""), width - indent);
      for (const line of lines) { ensure(height); pdf.text(line, left + indent, y); y += height; }
      y += gap;
    };
    const section = (value) => { ensure(15); pdf.setDrawColor(214, 225, 240); pdf.line(left, y, right, y); y += 6;
      text(value, { size:11, bold:true, tone:NAVY, gap:4, height:5.2 }); };
    pdf.setFillColor(...NAVY); pdf.rect(0, 0, 210, 8, "F");
    text("PENDÊNCIAS - PEI", { size:17, bold:true, tone:NAVY, height:7, gap:5 });
    text(`Aluno: ${selection.student || "Não identificado"}`, { size:11, bold:true, gap:1 });
    text(`Bimestre: ${selection.bimester || "Não identificado"}`, { gap:1 });
    text(`Série: ${selection.series || "Não identificada"}  |  Turma: ${selection.classroom || "Não identificada"}  |  Turno: ${selection.shift || "Não identificado"}`, { gap:1 });
    text(`Professor: ${teacher}`, { bold:true, gap:1 });
    text(`Gerado em ${today.toLocaleString("pt-BR")}`, { size:8.5, tone:MUTED, gap:6 });
    for (const item of items) {
      section(item.subject);
      if (item.status === "ausente") text(`PEI NÃO REALIZADO DA DISCIPLINA ${item.subject.toUpperCase()}`, { bold:true, tone:RED, gap:4 });
      else if (item.status === "parcial") {
        text("PEI COM PREENCHIMENTO PARCIAL", { bold:true, tone:RED, gap:2 });
        const missing = FIELD_ORDER.filter((_, index) => item.fields[index] === "ausente").map((field) => FIELD[field]);
        if (missing.length) text(`Campos não preenchidos: ${missing.join(", ")}.`, { gap:4 });
      }
      const issues = findings(item);
      if (issues.length) {
        text("ERRO CONCRETO A CONFERIR", { bold:true, tone:RED, gap:3 });
        for (const issue of issues) {
          text(`${FIELD[issue.field] || "Texto"}: ${KIND[issue.kind] || "Alerta"}`, { bold:true, tone:NAVY, gap:1 });
          if (issue.evidence) text(`Trecho: “${issue.evidence}”`, { indent:3, gap:1 });
          if (issue.explanation) text(`Ajuste necessário: ${issue.explanation}`, { indent:3, gap:4 });
        }
      }
    }
    const total = pdf.getNumberOfPages();
    for (let number = 1; number <= total; number++) {
      pdf.setPage(number); pdf.setDrawColor(214, 225, 240); pdf.line(left, 282, right, 282);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
      pdf.text("Assistente SIAP · Coordenação", left, 288);
      pdf.text(`Página ${number} de ${total}`, right, 288, { align:"right" });
    }
    return pdf;
  }

  function save(pdf, data) {
    const url = URL.createObjectURL(pdf.output("blob"));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `Pendencias-PEI-${filename(data.teacher)}-${filename(data.selection?.student)}.pdf`;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function download(data) {
    const pdf = build({ ...data, jsPDF:data.jsPDF || globalThis.jspdf?.jsPDF });
    save(pdf, data);
  }
  const api = Object.freeze({ build, save, download, pending, findings });
  if (typeof window !== "undefined") window.SiapCoordinatorPeiPdf = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})();
