(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SiapCrePeiExport = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const COLUMNS = [
    ["school", "Escola", 50], ["teacher", "Professor", 38], ["student", "Estudante", 36],
    ["composition", "Composição de ensino", 46], ["series", "Série", 15], ["shift", "Turno", 17],
    ["classroom", "Turma", 12], ["bimester", "Bimestre", 17], ["subject", "Componente", 35],
    ["status", "Situação do PEI", 29], ["municipality", "Município", 27],
    ["page", "Página no PDF", 16], ["url", "PDF original do SIAP", 52]
  ];
  const status = (value) => value === "ausente" ? "PEI NÃO REALIZADO" :
    value === "parcial" ? "PEI PARCIALMENTE PREENCHIDO" : String(value || "");
  const rows = (items) => (items || []).filter((item) => ["ausente", "parcial"].includes(item.status))
    .slice().sort((a, b) => [a.school, a.teacher, a.student, a.subject].join("|").localeCompare(
      [b.school, b.teacher, b.student, b.subject].join("|"), "pt-BR", {numeric:true}));
  const value = (item, key) => key === "status" ? status(item[key]) : key === "url" && item.url
    ? `${item.url}#page=${item.page || 1}` : String(item[key] ?? "");
  const xml = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[char]));
  const csvCell = (value) => `"${String(value ?? "").replace(/^[\s]*[=+@-]/, "'$&").replace(/"/g, '""')}"`;
  function buildCsv(items) {
    return [COLUMNS.map(([, title]) => csvCell(title)).join(";"),
      ...rows(items).map((item) => COLUMNS.map(([key]) => csvCell(value(item, key))).join(";"))].join("\r\n");
  }
  const letter = (index) => String.fromCharCode(65 + index);
  const cell = (reference, text, style = 0) => `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
  const dateLabel = (today) => today.toLocaleString("pt-BR");
  function worksheet(items, {reportsRead = 0, municipality = "Todos", school = "Todas", bimester = "Todos", today = new Date()} = {}) {
    const data = rows(items);
    const teachers = new Set(data.filter((item) => item.teacher && item.teacher !== "Professor não identificado")
      .map((item) => `${item.school}|${item.teacher}`)).size;
    const band = (row, title, style, height) => `<row r="${row}" ht="${height}" customHeight="1">${cell(`A${row}`, title, style)}${COLUMNS.slice(1).map((_, index) => cell(`${letter(index + 1)}${row}`, "", style)).join("")}</row>`;
    const heading = band(1, "PENDÊNCIAS DE PEI - CRE", 1, 32);
    const context = band(2, `Município: ${municipality}    Escola: ${school}    Bimestre: ${bimester}    Gerado em: ${dateLabel(today)}`, 2, 25);
    const summary = band(3, `${reportsRead} relatórios lidos    ${data.length} pendências de PEI    ${teachers} professores com pendência`, 3, 24);
    const headers = `<row r="5" ht="29" customHeight="1">${COLUMNS.map(([, title], index) => cell(`${letter(index)}5`, title, 4)).join("")}</row>`;
    const detail = data.map((item, rowIndex) => `<row r="${rowIndex + 6}" ht="21" customHeight="1">${COLUMNS.map(([key], index) =>
      cell(`${letter(index)}${rowIndex + 6}`, value(item, key), key === "status" ? 7 + rowIndex % 2 :
        index === 1 ? 11 + rowIndex % 2 : index < 3 ? 9 + rowIndex % 2 : 5 + rowIndex % 2)).join("")}</row>`).join("");
    const lastRow = Math.max(5, data.length + 5);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="3" ySplit="5" topLeftCell="D6" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="D6" sqref="D6"/></sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="18"/><cols>${COLUMNS.map(([, , width], index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>` +
      `<sheetData>${heading}${context}${summary}${headers}${detail}</sheetData><autoFilter ref="A5:M${lastRow}"/>` +
      `<mergeCells count="3"><mergeCell ref="A1:M1"/><mergeCell ref="A2:M2"/><mergeCell ref="A3:M3"/></mergeCells>` +
      `<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/></worksheet>`;
  }
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5">` +
    `<font><sz val="10"/><color rgb="FF23354D"/><name val="Aptos"/></font>` +
    `<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font>` +
    `<font><sz val="10"/><color rgb="FFEAF3FF"/><name val="Aptos"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF153E73"/><name val="Aptos"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FFAF2839"/><name val="Aptos"/></font></fonts>` +
    `<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF12305C"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF214C83"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF0F6FF"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFFF1F2"/><bgColor indexed="64"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="13"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
    `<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="4" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="4" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
    `<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" indent="2"/></xf>` +
    `<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" indent="2"/></xf></cellXfs></styleSheet>`;
  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }
  function zip(entries) {
    const encoder = new TextEncoder();
    const local = [], central = [];
    let offset = 0, centralSize = 0;
    for (const [name, content] of entries) {
      const nameBytes = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
      const header = new Uint8Array(30 + nameBytes.length), h = new DataView(header.buffer);
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, nameBytes.length, true); header.set(nameBytes, 30);
      local.push(header, data);
      const record = new Uint8Array(46 + nameBytes.length), c = new DataView(record.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nameBytes.length, true); c.setUint32(42, offset, true);
      record.set(nameBytes, 46); central.push(record);
      offset += header.length + data.length; centralSize += record.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
    e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  function buildXlsx(items, summary = {}) {
    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pendências" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const entries = [
      ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", workbook],
      ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", styles],
      ["xl/worksheets/sheet1.xml", worksheet(items, summary)]
    ];
    return zip(entries);
  }
  return Object.freeze({COLUMNS, rows, buildCsv, buildXlsx});
});
