(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SiapCoordinatorPdf = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
  const attendanceStatus = (marks) => {
    if (!marks.length) return "unconfirmed";
    if (marks.some((mark) => /^F$/i.test(mark))) return "confirmed";
    if (marks.every((mark) => /^[-–—]{1,2}$/.test(mark))) return "ignored";
    if (marks.every((mark) => !mark || /^[-–—]{1,2}$/.test(mark))) return "missing";
    return "unconfirmed";
  };
  const detachedAssistantText = /(?:se voc[eê] (?:precisar|quiser|desejar) de mais alguma coisa|posso (?:ajudar|adaptar|elaborar) (?:outras?|mais) (?:atividades?|vers[oõ]es?|sugest[oõ]es?)|como (?:modelo de linguagem|assistente de ia))/i;

  function extractPeiContext(pages) {
    const items = pages[0]?.items || [];
    const heading = items.find((item) => /^Denomina[çc][aã]o\/Laudo:/i.test(item.text));
    const diagnosis = clean([heading?.text.replace(/^Denomina[çc][aã]o\/Laudo:\s*/i, ""),
      ...items.filter((item) => heading && item !== heading && Math.abs(item.y - heading.y) < 2 && item.x > heading.x)
        .map((item) => item.text)].join(" ")).slice(0, 500);
    const profile = [[], [], [], []];
    for (const item of items) {
      if (!item.text || item.y >= 495 || item.y <= 55 || /^(?:Emitido em |Página:|\*{3})/i.test(item.text)) continue;
      const column = item.x < 135 ? 0 : item.x < 278 ? 1 : item.x < 412 ? 2 : 3;
      profile[column].push(item.text);
    }
    return { diagnosis, profile: profile.map((items) => clean(items.join(" ")).slice(0, 1200)) };
  }

  function pdfUrl(doc, base) {
    const source = doc.querySelector('iframe[src*="PDFView/"], iframe[src$=".pdf"]')?.getAttribute("src");
    if (!source) return "";
    try {
      const url = new URL(source, base);
      return url.origin === new URL(base).origin && /^\/PDFView\/[^/]+\.pdf$/i.test(url.pathname) ? url.href : "";
    } catch { return ""; }
  }

  async function readPdf(url, options = {}) {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin || !/^\/PDFView\/[^/]+\.pdf$/i.test(target.pathname))
      throw new Error("O relatório precisa vir do SIAP aberto.");
    const response = await fetch(target.href, { credentials: "include", signal: options.signal });
    if (!response.ok) throw new Error("O SIAP não entregou o PDF. Gere o relatório novamente.");
    return readPdfBytes(new Uint8Array(await response.arrayBuffer()), options);
  }

  async function readPdfBytes(bytes, options = {}) {
    const lib = typeof pdfjsLib !== "undefined" ? pdfjsLib : null;
    if (!lib) throw new Error("O leitor de PDF não foi carregado.");
    if (bytes.length > 20 * 1024 * 1024 || String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF")
      throw new Error("O relatório não é um PDF válido ou excede 20 MB.");
    lib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("src/vendor/pdf.worker.min.js");
    const loading = lib.getDocument({ data: bytes });
    try {
      const documentPdf = await loading.promise;
      if (documentPdf.numPages > 60) throw new Error("O relatório excede 60 páginas.");
      const pages = new Array(documentPdf.numPages);
      const concurrency = Math.min(3, Math.max(1, Number(options.concurrency) || 1));
      let completed = 0;
      for (let start = 0; start < documentPdf.numPages; start += concurrency) {
        if (options.signal?.aborted) throw new DOMException("Cancelado", "AbortError");
        const numbers = Array.from({ length:Math.min(concurrency, documentPdf.numPages - start) },
          (_, index) => start + index + 1);
        const opened = await Promise.allSettled(numbers.map(async (number) => {
          const page = await documentPdf.getPage(number);
          const content = await page.getTextContent();
          pages[number - 1] = { width: page.view[2] - page.view[0], height: page.view[3] - page.view[1],
            items: content.items.map((item) => ({
              text: clean(item.str), x: item.transform?.[4] || 0, y: item.transform?.[5] || 0
            })) };
          options.onProgress?.(++completed, documentPdf.numPages);
        }));
        const failure = opened.find((result) => result.status === "rejected");
        if (failure) throw failure.reason;
      }
      return pages;
    } finally { await loading.destroy(); }
  }

  function extractPei(pages) {
    const sections = [];
    let current = null;
    for (const [pageIndex, page] of pages.entries()) {
      const items = page.items || [];
      const componentStarts = items.map((item, index) => /^Componente Curricular:/i.test(item.text) ? index : -1)
        .filter((index) => index >= 0);
      const boundaries = [-1, ...componentStarts, items.length];
      for (let part = 0; part < boundaries.length - 1; part++) {
        const start = boundaries[part];
        const end = boundaries[part + 1];
        if (start >= 0) {
          const title = items[start];
          const subject = items.slice(start, Math.min(start + 5, end))
            .find((item) => item.y === title.y && item.text && !/^Componente Curricular:/i.test(item.text));
          current = { subject: clean(subject?.text || title.text.replace(/^Componente Curricular:/i, "")),
            teacher: "", page: pageIndex + 1, fields: [[], [], [], []], fieldPages: [[], [], [], []],
            fieldEntries: [[], [], [], []],
            placeholders: [0, 0, 0, 0], markerPages: [], tableStarted: false };
          sections.push(current);
        }
        if (!current) continue;
        const segment = items.slice(start + 1, end);
        const teacher = segment.find((item) => /^Professor:\s*\S/i.test(item.text));
        if (teacher) current.teacher = clean(teacher.text.replace(/^Professor:\s*/i, ""));
        const heading = segment.filter((item) => /^(Expectativas de aprendizagem|Conteúdos Propostos|Estratégias\/Metodologias|Procedimentos e|instrumentos de avaliação)/i.test(item.text));
        if (heading.length) current.tableStarted = true;
        // O SIAP repete a identificação do relatório em cada página. Quando os
        // títulos da tabela ficaram na folha anterior, o texto do professor só
        // começa abaixo desse cabeçalho repetido.
        const repeatedHeaderEnd = items.find((item) => /^Denomina[çc][aã]o\/Laudo:/i.test(item.text))?.y;
        const bodyTop = heading.length ? Math.min(...heading.map((item) => item.y)) - 7 :
          current.tableStarted ? Math.min((page.height || 842) - 55,
            repeatedHeaderEnd == null ? Infinity : repeatedHeaderEnd - 12) : null;
        const width = page.width || 595;
        for (const item of segment) {
          if (!item.text || item.y < 45) continue;
          const column = item.x < width * .26 ? 0 : item.x < width * .485 ? 1 : item.x < width * .71 ? 2 : 3;
          if (/^(?:\*\s*){3,}$/.test(item.text)) {
            current.placeholders[column]++;
            current.markerPages.push(pageIndex + 1);
          } else if (bodyTop !== null && item.y < bodyTop &&
            !/^(?:Emitido em |Página:|Denomina[çc][aã]o\/Laudo:|Área acadêmica|Expectativas de aprendizagem|Conteúdos Propostos|Estratégias\/Metodologias|Procedimentos e|instrumentos de avaliação)/i.test(item.text)) {
            current.fields[column].push(item.text);
            current.fieldPages[column].push(pageIndex + 1);
            current.fieldEntries[column].push({ page: pageIndex + 1, text: item.text });
          }
        }
      }
    }
    return sections.filter((section) => section.subject && section.teacher).map((section) => {
      const fields = section.fields.map((items, index) => section.placeholders[index] ? "ausente" :
        items.length ? "preenchido" : "indefinido");
      const missing = fields.filter((status) => status === "ausente").length;
      const uncertain = fields.includes("indefinido");
      const fieldTexts = section.fields.map((items) => clean(items.join(" ")).slice(0, 1500));
      const page = section.markerPages[0] || section.page;
      const fieldNames = ["expectations", "contents", "methodology", "evaluation"];
      const fieldPageTexts = section.fieldEntries.map((entries) => [...new Set(entries.map((entry) => entry.page))]
        .map((number) => ({ page: number, text: clean(entries.filter((entry) => entry.page === number)
          .map((entry) => entry.text).join(" ")) })));
      const copiedFindings = fieldTexts.flatMap((value, index) => {
        const evidence = value.match(detachedAssistantText)?.[0];
        return evidence ? [{ field: fieldNames[index], kind: "irrelevant", evidence,
          explanation: "Comentário ao leitor alheio ao planejamento do estudante.",
          page: fieldPageTexts[index]?.find((entry) => entry.text.toLowerCase().includes(evidence.toLowerCase()))?.page ||
            section.fieldPages[index]?.[0] || page }] : [];
      });
      return { subject: section.subject, teacher: section.teacher, page, fields,
        fieldTexts, fieldPages: section.fieldPages.map((pages) => [...new Set(pages)]),
        fieldPageTexts,
        copiedText: copiedFindings.length > 0, copiedFindings,
        status: missing === 4 ? "ausente" : missing ? "parcial" : uncertain ? "conferir" : "preenchido" };
    });
  }

  function extractDiary(pages) {
    const first = pages[0]?.items || [];
    const value = (pattern) => {
      const index = first.findIndex((item) => pattern.test(item.text));
      if (index < 0) return "";
      const same = clean(first[index].text.replace(pattern, ""));
      return same || clean(first.slice(index + 1, index + 5).find((item) => item.text)?.text);
    };
    const number = (pattern) => { const found = value(pattern); return /^\d+$/.test(found) ? Number(found) : null; };
    return { teacher: value(/^Professor:\s*/i), subject: value(/^Disciplina:\s*/i),
      classroom: value(/^Turma:\s*/i),
      expectedHours: number(/^Carga Horária\s*\(Prevista\):\s*/i),
      taughtHours: number(/^Carga Horária\s*\(Ministrada\):\s*/i),
      blankCells: pages.reduce((total, page) => total + (page.items || [])
        .filter((item) => /^[-–—]{2,}$/.test(item.text)).length, 0) };
  }

  function extractDiaryDetails(pages, today = new Date()) {
    const filled = (page) => (page?.items || []).filter((item) => clean(item.text));
    const findPage = (pattern) => pages.find((page) => filled(page).some((item) => pattern.test(item.text)));
    const rosterPage = findPage(/Diário de Classe - (?:Alunos|Relação de Alunos)/i) || pages[0];
    const frequencyPage = findPage(/Diário de Classe - Frequências/i);
    const gradePage = findPage(/Diário de Classe - Avaliações/i);
    const contentPage = findPage(/Conteúdos Ministrados/i);
    if (!rosterPage || !frequencyPage || !gradePage || !contentPage)
      throw new Error("O PDF não contém as quatro partes esperadas do diário.");
    const first = filled(rosterPage);
    const field = (label) => {
      const heading = first.find((item) => item.text === label);
      return heading ? clean(first.filter((item) => Math.abs(item.y - heading.y) < 1.5 && item.x > heading.x)
        .sort((a, b) => a.x - b.x).find((item) => item.text !== " ")?.text) : "";
    };
    const year = Number(field("Ano:")) || today.getFullYear();
    const monthNumber = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
      JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
    const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const dateOf = (day, month) => new Date(year, monthNumber[month] - 1, Number(day)).getTime();
    const orderRows = (page, maxY = 740) => filled(page).filter((item) => item.x >= 45 && item.x < 58 &&
      item.y < maxY && item.y > 100 && /^\d{1,3}$/.test(item.text)).map((item) => ({
      order: Number(item.text), y: item.y
    }));
    const roster = new Map();
    for (const row of orderRows(rosterPage)) {
      const same = first.filter((item) => Math.abs(item.y - row.y) < 1.5 && item.x > 85);
      const name = clean(same.filter((item) => !/^\(/.test(item.text)).map((item) => item.text).join(" "));
      if (name) roster.set(row.order, { order: row.order, name,
        inactive: same.some((item) => /transferido|rem\.\s*p\//i.test(item.text)) });
    }
    if (!roster.size) throw new Error("Não foi possível identificar a ordem dos estudantes no PDF.");

    const frequencyItems = filled(frequencyPage);
    const months = frequencyItems.filter((item) => /^(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)$/.test(item.text));
    const dates = months.map((month) => {
      const day = frequencyItems.filter((item) => /^\d{1,2}$/.test(item.text) &&
        item.y > month.y + 4 && item.y < month.y + 10 && Math.abs(item.x - month.x) < 6)
        .sort((a, b) => Math.abs(a.x - month.x) - Math.abs(b.x - month.x))[0];
      return day ? { x: day.x, day: Number(day.text), month: month.text,
        date: `${String(day.text).padStart(2, "0")}/${String(monthNumber[month.text]).padStart(2, "0")}/${year}` } : null;
    }).filter(Boolean).filter((entry) => dateOf(entry.day, entry.month) < cutoff);
    const frequencyRows = new Map(orderRows(frequencyPage).map((row) => [row.order, row.y]));
    const missingAttendance = [], unconfirmedAttendance = [];
    let attendanceDates = 0;
    for (const entry of dates) {
      const marks = [];
      for (const student of roster.values()) {
        if (student.inactive || !frequencyRows.has(student.order)) continue;
        const y = frequencyRows.get(student.order);
        const mark = frequencyItems.find((item) => Math.abs(item.y - y) < 1.5 && Math.abs(item.x - entry.x) < 5);
        marks.push(mark?.text || "");
      }
      const status = attendanceStatus(marks);
      if (status !== "ignored") attendanceDates++;
      if (status === "missing") missingAttendance.push(entry.date);
      else if (status === "unconfirmed") unconfirmedAttendance.push(entry.date);
    }

    const gradeItems = filled(gradePage);
    const grades = { belowSix: [], zero: [], blank: [] };
    for (const row of orderRows(gradePage)) {
      const student = roster.get(row.order);
      if (!student || student.inactive) continue;
      const final = gradeItems.find((item) => Math.abs(item.y - row.y) < 1.5 && item.x >= 452 && item.x < 485);
      if (!final || /^[-–—]{1,2}$/.test(final.text)) {
        grades.blank.push({ order: row.order, name: student.name });
        continue;
      }
      const score = Number(final.text.replace(",", "."));
      if (!Number.isFinite(score)) continue;
      if (score === 0) grades.zero.push({ order: row.order, name: student.name });
      if (score > 0 && score < 6) grades.belowSix.push({ order: row.order, name: student.name, score });
    }

    const contentItems = filled(contentPage);
    const entries = contentItems.filter((item) => item.x >= 43 && item.x < 67 &&
      /^(\d{1,2})\s+(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)$/.test(item.text))
      .sort((a, b) => b.y - a.y);
    const content = { done: 0, justified: 0, missing: [] };
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const [, day, month] = entry.text.match(/^(\d{1,2})\s+([A-Z]{3})$/);
      if (dateOf(day, month) >= cutoff) continue;
      const upper = index ? (entries[index - 1].y + entry.y) / 2 : entry.y + 14;
      const lower = index + 1 < entries.length ? (entry.y + entries[index + 1].y) / 2 : entry.y - 14;
      const body = contentItems.filter((item) => item.x >= 68 && item.y < upper && item.y > lower);
      if (body.some((item) => /trabalho coletivo/i.test(item.text))) content.justified++;
      else if (body.some((item) => item.x < 470 && !/^(?:\s|--)$/.test(item.text))) content.done++;
      else content.missing.push(`${String(day).padStart(2, "0")}/${String(monthNumber[month]).padStart(2, "0")}/${year}`);
    }
    return { teacher: field("Professor:"), subject: field("Disciplina:"), classroom: field("Turma:"),
      year, rosterCount: [...roster.values()].filter((item) => !item.inactive).length,
      attendanceDates, missingAttendance, unconfirmedAttendance, grades, content };
  }

  function decodeDiaryPage(source) {
    const marker = "$('body').html('";
    const start = source.indexOf(marker);
    if (start < 0) return source;
    let encoded = "";
    for (let index = start + marker.length; index < source.length; index++) {
      const char = source[index];
      if (char === "'") return encoded;
      if (char !== "\\") { encoded += char; continue; }
      const escape = source[++index];
      if (escape === "u" || escape === "x") {
        const size = escape === "u" ? 4 : 2;
        const hex = source.slice(index + 1, index + 1 + size);
        if (!new RegExp(`^[0-9a-fA-F]{${size}}$`).test(hex)) throw new Error("Codificação do diário inválida.");
        encoded += String.fromCharCode(parseInt(hex, 16));
        index += size;
      } else if (escape === "n") encoded += "\n";
      else if (escape === "r") encoded += "\r";
      else if (escape === "t") encoded += "\t";
      else if (escape === "b") encoded += "\b";
      else if (escape === "f") encoded += "\f";
      else if (escape === "v") encoded += "\v";
      else if (escape === "0") encoded += "\0";
      else if (escape === "'" || escape === '"' || escape === "\\" || escape === "/") encoded += escape;
      else throw new Error("Codificação do diário inválida.");
    }
    throw new Error("Relatório do SIAP incompleto.");
  }

  function diaryReportPath(openingHtml) {
    return String(openingHtml || "").match(/\b(NotasModeloEdicao|NotasEdicao)\.aspx\?rel=true\b/i)?.[0] || "";
  }

  function extractDiaryHtml(doc, today = new Date()) {
    const tables = [...doc.querySelectorAll("table")];
    const cells = (row) => [...(row?.cells || [])].map((cell) => clean(cell.textContent));
    const find = (pattern) => tables.find((table) => pattern.test(cells(table.rows[0]).join(" | ")));
    const rosterTable = find(/^Ord\.\s*\|\s*Matrícula\s*\|\s*Alunos/i);
    const frequencyTable = tables.find((table) => /^Ord\.$/i.test(cells(table.rows[0])[0]) &&
      /^\d{1,2}\s+[A-Z]{3}$/.test(cells(table.rows[0])[1] || ""));
    const gradeTable = tables.find((table) => {
      const heading = cells(table.rows[0]);
      return /^Ord\.$/i.test(heading[0] || "") && /^Alunos$/i.test(heading[1] || "") && heading.length > 2;
    });
    const contentTable = find(/^Dias\s*\|\s*Conteúdos Ministrados/i);
    const header = tables.find((table) => cells(table.rows[0]).includes("Turma:"));
    if (!rosterTable || !frequencyTable || !contentTable || !header)
      throw new Error("O relatório do SIAP não contém as tabelas de alunos, frequência e conteúdo.");
    const headerCells = [...cells(header.rows[0]), ...cells(header.rows[1])];
    const value = (label) => headerCells[headerCells.indexOf(label) + 1] || "";
    const ungraded = /^ESTUDO ORIENTADO\b/i.test(value("Disciplina:"));
    if (!gradeTable && !ungraded)
      throw new Error("O relatório do SIAP não contém a tabela de notas esperada.");
    const year = Number(value("Ano:")) || today.getFullYear();
    const monthNumber = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
      JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
    const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const parsedDate = (label) => {
      const match = label.match(/^(\d{1,2})\s+([A-Z]{3})$/);
      if (!match || !monthNumber[match[2]]) return null;
      const day = Number(match[1]), month = monthNumber[match[2]];
      return { past: new Date(year, month - 1, day).getTime() < cutoff,
        label: `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}` };
    };
    const roster = new Map([...rosterTable.rows].slice(1).map((row) => {
      const values = cells(row);
      return [Number(values[0]), { order: Number(values[0]), name: values[2],
        inactive: /transferido|rem\.\s*p\//i.test(values[2] || "") }];
    }).filter(([order, student]) => order > 0 && student.name));
    if (!roster.size) throw new Error("Não foi possível ler a ordem dos estudantes.");
    const attendance = new Map([...frequencyTable.rows].slice(1).map((row) => {
      const values = cells(row);
      return [Number(values[0]), values];
    }));
    const missingAttendance = [], unconfirmedAttendance = [];
    let attendanceDates = 0;
    for (const [index, label] of cells(frequencyTable.rows[0]).entries()) {
      if (!index) continue;
      const date = parsedDate(label);
      if (!date?.past) continue;
      const marks = [];
      for (const student of roster.values()) {
        if (student.inactive) continue;
        marks.push(attendance.get(student.order)?.[index] || "");
      }
      const status = attendanceStatus(marks);
      if (status !== "ignored") attendanceDates++;
      if (status === "missing") missingAttendance.push(date.label);
      else if (status === "unconfirmed") unconfirmedAttendance.push(date.label);
    }
    const grades = { applicable: !ungraded, belowSix: [], zero: [], blank: [] };
    if (!ungraded) {
      const finalIndex = cells(gradeTable.rows[0]).length - 1;
      for (const row of [...gradeTable.rows].slice(1)) {
        const values = cells(row), student = roster.get(Number(values[0]));
        if (!student || student.inactive) continue;
        const final = values[finalIndex] || "";
        if (!final || /^[-–—]{1,2}$/.test(final)) {
          grades.blank.push({ order: student.order, name: student.name });
          continue;
        }
        const score = Number(final.replace(",", "."));
        if (!Number.isFinite(score)) continue;
        if (!score) grades.zero.push({ order: student.order, name: student.name });
        if (score > 0 && score < 6) grades.belowSix.push({ order: student.order, name: student.name, score });
      }
    }
    const content = { done: 0, justified: 0, missing: [] };
    for (const row of [...contentTable.rows].slice(1)) {
      const values = cells(row), date = parsedDate(values[0] || "");
      if (!date?.past) continue;
      const body = values.slice(1).join(" ");
      if (/trabalho coletivo/i.test(body)) content.justified++;
      else if (clean(body)) content.done++;
      else content.missing.push(date.label);
    }
    return { teacher: value("Professor:"), subject: value("Disciplina:"), classroom: value("Turma:"),
      year, rosterCount: [...roster.values()].filter((student) => !student.inactive).length,
      attendanceDates,
      missingAttendance, unconfirmedAttendance, grades, content };
  }

  return Object.freeze({ pdfUrl, readPdf, readPdfBytes, extractPeiContext, extractPei, extractDiary,
    extractDiaryDetails, decodeDiaryPage, diaryReportPath, extractDiaryHtml });
});
