(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CarometroPrintBranding = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const image = value => /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(String(value || '')) ? value : null;
  const escape = value => String(value || '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  async function load(db, schoolId) {
    if (!db || !schoolId) return null;
    const read = async table => {
      try {
        const { data, error } = await db.from(table).select('school_logo_data,state_logo_data,state_name,department_name,school_name').eq('school_id',schoolId).maybeSingle();
        return error ? null : data;
      } catch { return null; }
    };
    const [cepi, regular] = await Promise.all([read('cepi_exam_headers'), read('class_exam_headers')]);
    return {
      school_logo_data:image(cepi?.school_logo_data) || image(regular?.school_logo_data),
      state_logo_data:image(cepi?.state_logo_data) || image(regular?.state_logo_data),
      state_name:String(cepi?.state_name || regular?.state_name || '').trim(),
      department_name:String(cepi?.department_name || regular?.department_name || '').trim(),
      school_name:String(cepi?.school_name || regular?.school_name || '').trim()
    };
  }

  function markup(branding) {
    const logo = (data, alt) => image(data) ? `<img src="${escape(data)}" alt="${alt}">` : '';
    return `<div class="print-branding"><div>${logo(branding?.school_logo_data,'Logo da escola')}</div><div>${logo(branding?.state_logo_data,'Logo do estado')}</div></div>`;
  }

  function drawPdf(doc, branding, { pageWidth, left=15, right=15, top=8, width=25, height=22 }) {
    for (const [side, data] of [['left',branding?.school_logo_data],['right',branding?.state_logo_data]]) {
      if (!image(data)) continue;
      try {
        const props = doc.getImageProperties(data);
        const ratio = Math.min(width / props.width, height / props.height);
        const imageWidth = props.width * ratio;
        const imageHeight = props.height * ratio;
        const x = side === 'left' ? left : pageWidth - right - imageWidth;
        doc.addImage(data,props.fileType,x,top,imageWidth,imageHeight);
      } catch { /* Um logo inválido não deve impedir a impressão do relatório. */ }
    }
  }
  function drawPdfHeader(doc, branding, {pageWidth, left=15, right=15, fallbackSchoolName='', title, top=8, logoWidth=25, logoHeight=22}) {
    drawPdf(doc,branding,{pageWidth,left,right,top,width:logoWidth,height:logoHeight});
    const institution = [branding?.state_name,branding?.department_name].map(value => String(value || '').trim()).filter(Boolean);
    const school = String(branding?.school_name || fallbackSchoolName || '').trim();
    const center = pageWidth / 2;
    let y = top + 3;
    doc.setTextColor(50, 63, 84);
    doc.setFont('helvetica','normal'); doc.setFontSize(8);
    for (const name of institution) {
      const lines = doc.splitTextToSize(name,pageWidth - left - right - logoWidth * 2 - 8);
      doc.text(lines,center,y,{align:'center'});
      y += lines.length * 3.5;
    }
    doc.setFont('helvetica','bold'); doc.setFontSize(10);
    const schoolLines = doc.splitTextToSize(school,pageWidth - left - right - logoWidth * 2 - 8);
    if (school) doc.text(schoolLines,center,y,{align:'center'});
    y = Math.max(top + logoHeight + 5,y + schoolLines.length * 4.2 + 4);
    doc.setFont('helvetica','bold'); doc.setFontSize(14); doc.setTextColor(20,32,58);
    const titleLines = doc.splitTextToSize(title,pageWidth - left - right);
    doc.text(titleLines,center,y,{align:'center'});
    y += titleLines.length * 6 + 3;
    doc.setDrawColor(228,231,236);
    doc.line(left,y,pageWidth-right,y);
    return y + 7;
  }
  return Object.freeze({load,markup,drawPdf,drawPdfHeader});
});
