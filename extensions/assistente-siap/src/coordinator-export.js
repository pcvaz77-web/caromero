(() => {
  "use strict";
  const TITLE = "RELATÓRIO PEDAGÓGICO - PLANEJAMENTO, DIÁRIO E PEI";
  const COLUMNS = Object.freeze({
    Planejamento: [["teacher","Professor",38],["shift","Turno",17],["classroom","Turma",15],
      ["subject","Componente",34],["missing","Não planejado",21],["planned","Planejado",17],
      ["waiting","A validar",18]],
    Diário: [["teacher","Professor",38],["shift","Turno",17],["classroom","Turma",15],
      ["subject","Componente",31],["status","Pendência / situação",35],["count","Quantidade",16],
      ["detail","Datas ou estudantes",72]],
    PEI: [["teacher","Professor",38],["shift","Turno",17],["classroom","Turma",15],
      ["student","Estudante",36],["subject","Componente",32],["status","Pendência",30],
      ["detail","Detalhe",72]]
  });
  const columnsFor = (meta) => COLUMNS[meta?.area] || COLUMNS.Planejamento;
  const xml = (v) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/[&<>"']/g,
    (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
  const csvCell = (v) => `"${String(v ?? "").replace(/^\s*[=+@-]/, "'$&").replace(/"/g, '""')}"`;
  const filePart = (v) => String(v || "coordenacao").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 65);
  const unique = (items) => [...new Set(items || [])];
  function tableRows(rows, meta) {
    if (meta.area !== "Planejamento") {
      const sorted = [...rows].sort((a,b) => [a.teacher,a.shift,a.classroom,a.subject].join("|")
        .localeCompare([b.teacher,b.shift,b.classroom,b.subject].join("|"), "pt-BR", {numeric:true}));
      let previous = "";
      return sorted.map((row) => {
        const first = row.teacher !== previous;
        previous = row.teacher;
        return {...row, teacher:first ? row.teacher : ""};
      });
    }
    let teacher = "", shift = "", subject = "";
    return rows.map((row) => {
      const firstTeacher = row.teacher !== teacher;
      const firstShift = firstTeacher || row.shift !== shift;
      const firstSubject = firstShift || row.subject !== subject;
      teacher = row.teacher; shift = row.shift; subject = row.subject;
      return {...row, teacher:firstTeacher ? row.teacher : "", shift:firstShift ? row.shift : "",
        subject:firstSubject ? row.subject : "", missing:row.missing || "—",
        planned:row.planned || "—", waiting:row.waiting || "—"};
    });
  }
  function planningRows(results, school, period, shift) {
    const groups = new Map();
    for (const entry of results || []) for (const lesson of entry.lessons || entry.tasks || []) {
      if (lesson.state === "unknown") continue;
      const key = [entry.teacher, shift || entry.shift, lesson.classroom, lesson.subject].join("\u001f");
      if (!groups.has(key)) groups.set(key, {area:"Planejamento", teacher:entry.teacher,
        shift:shift || entry.shift, classroom:lesson.classroom, subject:lesson.subject,
        missing:0, planned:0, waiting:0});
      const row = groups.get(key);
      if (lesson.state === "missing") row.missing++;
      else if (lesson.state === "waiting") row.waiting++;
      else if (["validated", "observed"].includes(lesson.state)) row.planned++;
    }
    return [...groups.values()].sort((a,b) => [a.teacher,a.shift,a.subject,a.classroom].join("|")
      .localeCompare([b.teacher,b.shift,b.subject,b.classroom].join("|"), "pt-BR", {numeric:true}));
  }
  function diaryRows(results, school, teacher) {
    const out = [];
    for (const {row, report, error} of results || []) {
      if (!report || error) continue;
      const before = out.length;
      const base = {area:"Diário", teacher:teacher || report.teacher,
        shift:row.shift, classroom:row.classroom, subject:row.subject};
      const add = (status, values) => { const found = unique(values); if (found.length)
        out.push({...base, status, count:found.length, detail:found.join(", ")}); };
      add("FREQUÊNCIA SEM MARCAÇÃO", report.missingAttendance);
      add("FREQUÊNCIA A CONFERIR", report.unconfirmedAttendance);
      add("CONTEÚDO NÃO EXECUTADO", report.content?.missing);
      for (const [status, students] of [["MÉDIA 0,0 A CONFERIR", report.grades?.zero],
        ["NOTA SEM VALOR LEGÍVEL", report.grades?.blank], ["MÉDIA ABAIXO DE 6,0", report.grades?.belowSix]])
        add(status, (students || []).map((s) => `${s.order} - ${s.name}`));
      if (out.length === before)
        out.push({...base, status:report.attendanceDates === 0 ? "SEM CHAMADAS VERIFICÁVEIS" :
          "SEM PENDÊNCIA IDENTIFICADA", count:0, detail:""});
    }
    return out;
  }
  function peiRows(results, school, selection) {
    return (results || []).filter((item) => ["ausente", "parcial"].includes(item.status) ||
      item.analysis?.findings?.length || item.copiedFindings?.length).map((item) => ({
      area:"PEI", teacher:item.teacher, student:selection.student,
      shift:selection.shift, classroom:selection.classroom, subject:item.subject,
      status:item.status === "ausente" ? "PEI NÃO REALIZADO" : item.status === "parcial"
        ? "PEI PARCIAL" : "TEXTO A CONFERIR",
      detail:[...(item.analysis?.findings || []), ...(item.copiedFindings || [])]
        .map((finding) => `${finding.evidence || finding.kind || "Alerta"}: ${finding.explanation || ""}`).join(" | ") ||
        (item.status === "parcial" ? "Há campos sem preenchimento" : "Planejamento não realizado")
    }));
  }
  function buildCsv(rows, meta = {area:rows[0]?.area || "Planejamento"}) {
    const columns = columnsFor(meta);
    return "\ufeff" + [columns.map(([, title]) => csvCell(title)).join(";"), ...tableRows(rows, meta).map((row) =>
      columns.map(([key]) => csvCell(row[key])).join(";"))].join("\r\n");
  }
  const letter = (n) => String.fromCharCode(65 + n);
  const cell = (ref, value, style = 0) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  function sheet(rows, meta) {
    const columns = columnsFor(meta);
    const last = letter(columns.length - 1);
    const displayed = tableRows(rows, meta);
    const band = (n, value, style, height) => `<row r="${n}" ht="${height}" customHeight="1">${cell(`A${n}`, value, style)}</row>`;
    const body = displayed.map((row, i) => `<row r="${i + 6}" ht="${Math.min(400, Math.max(23, (row.lineCount || 1) * 19))}" customHeight="1">${columns.map(([key], j) =>
      cell(`${letter(j)}${i + 6}`, row[key], key === "missing" ? 6 :
        key === "planned" ? 7 : key === "waiting" ? 8 :
        key === "status" && /NÃO|SEM|PEND|CONFERIR|PARCIAL/.test(row[key]) ? 6 :
        j === 0 ? 4 : 2 + i % 2)).join("")}</row>`).join("");
    const summary = meta.area === "Planejamento"
      ? `${rows.reduce((sum,row) => sum + row.missing,0)} aula(s) sem plano    ${rows.reduce((sum,row) => sum + row.waiting,0)} a validar    ${rows.reduce((sum,row) => sum + row.planned,0)} planejada(s)`
      : `${rows.length} situação(ões)    ${new Set(rows.map((row) => row.teacher).filter(Boolean)).size} professor(es)`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="3" ySplit="5" topLeftCell="D6" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` +
      `<cols>${columns.map(([, , width], i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>` +
      band(1, TITLE, 1, 32) + band(2, `Escola: ${meta.school}    Bimestre / período: ${meta.period}    Gerado em: ${meta.today.toLocaleString("pt-BR")}`, 5, 26) +
      band(3, `Área: ${meta.area}    ${summary}`, 5, 24) +
      `<row r="5" ht="29" customHeight="1">${columns.map(([, label], i) => cell(`${letter(i)}5`, label, 1)).join("")}</row>${body}</sheetData>` +
      `<autoFilter ref="A5:${last}${Math.max(5, displayed.length + 5)}"/><mergeCells count="3"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/><mergeCell ref="A3:${last}3"/></mergeCells></worksheet>`;
  }
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="6"><font><sz val="10"/><name val="Aptos"/></font><font><b/><sz val="15"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FF153E73"/><name val="Aptos"/></font><font><b/><sz val="10"/><color rgb="FFAD2336"/><name val="Aptos"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FF13764B"/><name val="Aptos"/></font><font><b/><sz val="10"/><color rgb="FF1764B0"/><name val="Aptos"/></font></fonts>` +
    `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF12305C"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F6FF"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>`;
  function crc32(bytes) { let crc = -1; for (const byte of bytes) { crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
    return (crc ^ -1) >>> 0; }
  function zip(entries) {
    const encoder = new TextEncoder(), chunks = [], central = []; let offset = 0, centralSize = 0;
    for (const [name, content] of entries) {
      const nameBytes = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length), l = new DataView(local.buffer);
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
      l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true);
      l.setUint16(26, nameBytes.length, true); local.set(nameBytes, 30); chunks.push(local, data);
      const record = new Uint8Array(46 + nameBytes.length), c = new DataView(record.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nameBytes.length, true); c.setUint32(42, offset, true); record.set(nameBytes, 46);
      central.push(record); offset += local.length + data.length; centralSize += record.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
    e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, end], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  function buildXlsx(rows, meta) {
    return zip([
      ["[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ["_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Relatório pedagógico" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", styles], ["xl/worksheets/sheet1.xml", sheet(rows, meta)]
    ]);
  }
  function buildPdf(rows, meta, jsPDF) {
    if (!jsPDF) throw new Error("O gerador de PDF não está disponível.");
    const pdf = new jsPDF({unit:"mm", format:"a4", compress:true});
    const navy = [18,48,92], blue = [34,76,131], red = [167,35,54], green = [19,118,75], gray = [85,101,120];
    let y = 19; const left = 17, right = 193;
    const page = () => { pdf.addPage(); y = 20; pdf.setFillColor(...navy); pdf.rect(0,0,210,8,"F"); };
    const text = (v, size = 9, bold = false, color = navy, gap = 2) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size); pdf.setTextColor(...color);
      for (const line of pdf.splitTextToSize(String(v || ""), right - left)) {
        if (y > 274) page(); pdf.text(line, left, y); y += size * 0.45 + 1.2;
      } y += gap;
    };
    pdf.setFillColor(...navy); pdf.rect(0,0,210,8,"F");
    text(TITLE, 14, true, navy, 5);
    text(`Escola: ${meta.school}`, 11, true, navy, 1);
    text(`Área: ${meta.area}  |  Bimestre / período: ${meta.period}`, 9, false, blue, 1);
    text(`Gerado em: ${meta.today.toLocaleString("pt-BR")}`, 8, false, gray, 5);
    const teachers = new Set(rows.map((r) => r.teacher).filter(Boolean)).size;
    if (meta.area === "Planejamento") text(`${teachers} professor(es)  |  ${rows.reduce((n,r) => n+r.missing,0)} sem plano  |  ${rows.reduce((n,r) => n+r.waiting,0)} a validar`, 10, true, blue, 5);
    else text(`${teachers} professor(es)  |  ${rows.length} situação(ões)`, 10, true, blue, 5);
    if (!rows.length) text("Nenhuma pendência identificada na conferência concluída.");
    let group = "";
    let section = "";
    for (const row of [...rows].sort((a,b) => String(a.teacher || "").localeCompare(String(b.teacher || ""), "pt-BR"))) {
      const next = row.teacher || "Professor não identificado";
      if (next !== group) {
        if (y > 255) page();
        pdf.setDrawColor(210,225,242); pdf.line(left,y,right,y); y += 5;
        text(next, 11, true, navy, 2);
        group = next;
        section = "";
      }
      if (meta.area === "Planejamento") {
        const nextSection = `${row.shift} · ${row.subject}`;
        if (nextSection !== section) { text(nextSection, 9, true, blue, 1); section = nextSection; }
        text(`Turma ${row.classroom}`, 9, true, navy, 0);
        if (row.missing) text(`${row.missing} não planejada(s)`, 9, true, red, 0);
        if (row.planned) text(`${row.planned} planejada(s)`, 9, true, green, 0);
        if (row.waiting) text(`${row.waiting} a validar`, 9, true, blue, 0);
        y += 3;
      } else {
        text([row.shift, row.classroom && `Turma ${row.classroom}`, row.subject].filter(Boolean).join("  ·  "), 9, true, blue, 0);
        if (row.student) text(`Estudante: ${row.student}`, 9, true, navy, 0);
        text(`${row.status}${row.count ? `  ·  ${row.count}` : ""}`, 9, true,
          /NÃO|SEM|PEND|CONFERIR|PARCIAL/.test(row.status) ? red : blue, 0);
        if (row.detail) text(row.detail, 8.5, false, gray, 3);
      }
    }
    const total = pdf.getNumberOfPages();
    for (let i = 1; i <= total; i++) { pdf.setPage(i); pdf.setDrawColor(210,225,242); pdf.line(left,282,right,282);
      pdf.setFont("helvetica","normal"); pdf.setFontSize(8); pdf.setTextColor(...gray);
      pdf.text("Assistente SIAP · Coordenação",left,288); pdf.text(`Página ${i} de ${total}`,right,288,{align:"right"}); }
    return pdf;
  }
  function save(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); }
  function download(kind, rows, meta) {
    const name = `Relatorio-Pedagogico-${filePart(meta.area)}-${filePart(meta.school)}`;
    if (kind === "pdf") save(buildPdf(rows, meta, globalThis.jspdf?.jsPDF).output("blob"), `${name}.pdf`);
    else if (kind === "xlsx") save(buildXlsx(rows, meta), `${name}.xlsx`);
    else if (kind === "csv") save(new Blob([buildCsv(rows, meta)], {type:"text/csv;charset=utf-8"}), `${name}.csv`);
  }
  const api = Object.freeze({TITLE, COLUMNS, planningRows, diaryRows, peiRows, buildCsv, buildXlsx, buildPdf, download});
  if (typeof window !== "undefined") window.SiapCoordinatorExport = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})();
