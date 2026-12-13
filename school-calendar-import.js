(() => {
  'use strict';

  const months = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const dateKey = (year,month,day) => `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  const bounds = value => value && value.length >= 4 ? {x0:value[0],y0:value[1],x1:value[2],y1:value[3]} : null;

  async function pageParts(page, OPS) {
    const [{items},operators] = await Promise.all([page.getTextContent(),page.getOperatorList()]);
    const rects=[];
    let color='#000000';
    for (let i=0;i<operators.fnArray.length;i++) {
      const operation=operators.fnArray[i], args=operators.argsArray[i];
      if (operation===OPS.setFillRGBColor) color=String(args?.[0] || color).toLowerCase();
      if (operation!==OPS.constructPath) continue;
      const box=bounds(args?.[2]);
      if (!box || box.x1<=box.x0 || box.y1<=box.y0) continue;
      rects.push({...box,color,width:box.x1-box.x0,height:box.y1-box.y0});
    }
    return {items:items.filter(item=>item.str?.trim()).map(item=>({text:item.str.trim(),x:item.transform[4],y:item.transform[5],width:item.width||0})),rects};
  }

  function parseSiapParts(pages) {
    if (pages.length < 2) throw new Error('O PDF do SIAP precisa conter a grade dos meses e uma página de legendas.');
    const [calendar,legendPage]=pages;
    const heading=calendar.items.find(item=>/^calend[aá]rio escolar\s+20\d\d$/i.test(item.text));
    const year=Number(heading?.text.match(/20\d\d$/)?.[0]);
    const region=calendar.items.find(item=>/^CRE\s*-/i.test(item.text))?.text || '';
    if (!year || year<2020 || year>2100) throw new Error('Não foi possível identificar o ano do calendário.');
    const titles=calendar.items.map(item=>({...item,month:months.indexOf(normalize(item.text)) + 1})).filter(item=>item.month>0);
    if (titles.length!==12 || new Set(titles.map(item=>item.month)).size!==12) throw new Error('O PDF precisa mostrar os 12 meses do ano.');

    const sourceColors={};
    const schoolDays=[];
    const schoolDaysByMonth=Array(12).fill(null);
    for (const title of titles) {
      const cells=calendar.items.filter(item=>/^\d{1,2}$/.test(item.text)
        && item.x>=title.x-65 && item.x<=title.x+95 && title.y-item.y>=15 && title.y-item.y<=85);
      const expected=new Date(year,title.month,0).getDate();
      const dayMap=new Map(cells.map(item=>[Number(item.text),item]));
      if (dayMap.size!==expected || [...dayMap.keys()].some(day=>day<1||day>expected))
        throw new Error(`Não foi possível ler todos os dias de ${months[title.month-1]}.`);
      for (const [day,item] of dayMap) {
        const date=dateKey(year,title.month,day);
        const centerX=item.x+item.width/2;
        const cell=calendar.rects.find(rect=>rect.width>=15 && rect.width<=27 && rect.height>=9 && rect.height<=15
          && centerX>=rect.x0 && centerX<=rect.x1 && item.y>=rect.y0-1 && item.y<=rect.y1+1);
        if (cell && !['#ffffff','#dce9f9'].includes(cell.color)) sourceColors[date]=cell.color;
        const underline=calendar.rects.some(rect=>['#000000','#ffffff'].includes(rect.color) && rect.width>=2 && rect.width<=14 && rect.height<1
          && Math.abs(rect.x0-item.x)<1 && Math.abs(rect.y0-item.y)<3);
        if (underline) schoolDays.push(date);
      }
      const count=calendar.items.find(item=>/^\d+ dias letivos$/i.test(item.text)
        && item.x>=title.x && item.x<=title.x+100 && title.y-item.y>=85 && title.y-item.y<=115);
      if (!count) throw new Error(`O total de dias letivos de ${months[title.month-1]} não foi encontrado.`);
      schoolDaysByMonth[title.month-1]=Number(count.text.match(/^\d+/)[0]);
    }

    const summaryNumber=expression=>{
      const label=legendPage.items.find(item=>expression.test(normalize(item.text)));
      const number=label && legendPage.items.find(item=>/^\d{1,3}$/.test(item.text) && item.x>label.x+55 && Math.abs(item.y-label.y)<2);
      return number ? Number(number.text) : null;
    };
    const firstSemester=summaryNumber(/^dias letivos 1.? semestre/);
    const secondSemester=summaryNumber(/^dias letivos 2.? semestre/);
    const total=summaryNumber(/^total de dias letivos/);
    if (!Number.isInteger(total) || firstSemester+secondSemester!==total || schoolDaysByMonth.reduce((a,b)=>a+b,0)!==total)
      throw new Error('Os totais do PDF não conferem. O calendário não foi alterado.');
    if (schoolDays.length!==total) throw new Error(`Foram identificados ${schoolDays.length} dias sublinhados, mas o PDF informa ${total}. O calendário não foi alterado.`);

    const legend={};
    for (const rect of legendPage.rects.filter(rect=>rect.x0>200 && rect.x0<260 && rect.width>=15 && rect.width<=25 && rect.height>=9 && rect.height<=16)) {
      const label=legendPage.items.find(item=>item.x>rect.x1+5 && item.x<rect.x1+180 && item.y>=rect.y0-2 && item.y<=rect.y1+2);
      if (!label || !label.text || ['#ffffff','#000000'].includes(rect.color)) continue;
      (legend[rect.color] ||= []).push(label.text);
    }
    const labels=Object.fromEntries(Object.entries(legend).map(([color,names])=>[color,[...new Set(names)].join(' / ')]));
    if (Object.keys(labels).length<6 || Object.values(sourceColors).some(color=>!labels[color]))
      throw new Error('Não foi possível relacionar todas as cores às legendas do PDF. O calendário não foi alterado.');

    const holidays={};
    for (const item of legendPage.items) {
      const match=item.text.match(/^(\d{2})\/(\d{2})\/(20\d{2})\s+(.+)$/);
      if (match && Number(match[3])===year) holidays[dateKey(year,Number(match[2]),Number(match[1]))]=`Feriado: ${match[4].trim()}`;
    }
    return {year,region,sourceStatus:'Importado do PDF do SIAP',schoolDaysByMonth,sourceColors,
      underlinedSchoolDays:schoolDays.sort(),categories:labels,special:holidays,
      firstSemester,secondSemester,totalSchoolDays:total,legendNote:'Cores usadas para mais de uma situação aparecem com as possibilidades combinadas.'};
  }

  async function parsePdf(file) {
    if (!file || file.size>15000000 || !/\.pdf$/i.test(file.name)) throw new Error('Escolha um PDF do SIAP de até 15 MB.');
    const pdfjs=await import(new URL('vendor/cepi-import/pdf.min.mjs',document.baseURI).href);
    pdfjs.GlobalWorkerOptions.workerSrc=new URL('vendor/cepi-import/pdf.worker.min.mjs',document.baseURI).href;
    const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});
    try {
      const pdf=await task.promise;
      const pages=[];
      for(let i=1;i<=pdf.numPages;i++) pages.push(await pageParts(await pdf.getPage(i),pdfjs.OPS));
      return parseSiapParts(pages);
    } finally { await task.destroy(); }
  }

  function parseCsv(text) {
    const rows=[];
    let row=[],field='',quoted=false;
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if(c==='"' && quoted && text[i+1]==='"') { field+='"'; i++; }
      else if(c==='"') quoted=!quoted;
      else if(c===';' && !quoted) { row.push(field.trim()); field=''; }
      else if((c==='\n'||c==='\r') && !quoted) { if(c==='\r'&&text[i+1]==='\n') i++; row.push(field.trim()); if(row.some(Boolean)) rows.push(row); row=[]; field=''; }
      else field+=c;
    }
    row.push(field.trim()); if(row.some(Boolean)) rows.push(row);
    const header=rows.shift()?.map(item=>normalize(item.replace(/^\ufeff/,'')))||[];
    const indices=['data','descricao','cor','dia_letivo'].map(name=>header.indexOf(name));
    if(indices.some(index=>index<0)) throw new Error('O CSV precisa das colunas data;descricao;cor;dia_letivo.');
    const dates=new Set(),schoolDays=[],sourceColors={},categories={},special={};
    let year=null;
    const monthly=Array(12).fill(0);
    for(const fields of rows) {
      const raw=fields[indices[0]]||'';
      const match=raw.match(/^(20\d\d)-(\d\d)-(\d\d)$/)||raw.match(/^(\d\d)\/(\d\d)\/(20\d\d)$/);
      if(!match) throw new Error(`Data inválida no CSV: ${raw}`);
      const isIso=raw.includes('-');
      const y=Number(isIso?match[1]:match[3]),m=Number(match[2]),d=Number(isIso?match[3]:match[1]);
      if(new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10)!==dateKey(y,m,d)) throw new Error(`Data impossível: ${raw}`);
      if(year!==null&&year!==y) throw new Error('O CSV deve conter apenas um ano letivo.');
      year=y;
      const date=dateKey(y,m,d),label=fields[indices[1]]||'',color=(fields[indices[2]]||'').toLowerCase();
      const schoolDay=normalize(fields[indices[3]]||'');
      if(dates.has(date)) throw new Error(`Data repetida no CSV: ${raw}`);
      dates.add(date);
      if(!['sim','nao'].includes(schoolDay)) throw new Error(`Informe sim ou não em dia_letivo para ${raw}.`);
      if(color && !/^#[0-9a-f]{6}$/.test(color)) throw new Error(`Cor inválida em ${raw}. Use #RRGGBB.`);
      if(color && !label) throw new Error(`Informe a descrição da cor em ${raw}.`);
      if(schoolDay==='sim') { schoolDays.push(date); monthly[m-1]++; }
      if(color) { sourceColors[date]=color; categories[color]=categories[color]&&categories[color]!==label?`${categories[color]} / ${label}`:label; }
      if(label && normalize(label)!=='dia letivo') special[date]=label;
    }
    if(year===null||year<2020||year>2100) throw new Error('Ano letivo inválido no CSV.');
    const expected=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
    if(dates.size!==expected || schoolDays.length<100) throw new Error('O CSV precisa conter uma linha para cada dia do ano e marcar pelo menos 100 dias letivos.');
    const firstSemester=monthly.slice(0,6).reduce((a,b)=>a+b,0);
    const secondSemester=monthly.slice(6).reduce((a,b)=>a+b,0);
    return {year,sourceStatus:'Importado de CSV',schoolDaysByMonth:monthly,sourceColors,
      underlinedSchoolDays:schoolDays.sort(),categories,special,firstSemester,secondSemester,
      totalSchoolDays:schoolDays.length,legendNote:'As descrições das datas foram informadas no CSV.'};
  }

  async function parseFile(file) {
    if (!file || file.size>15000000) throw new Error('Escolha um PDF ou CSV de até 15 MB.');
    if (/\.pdf$/i.test(file.name)) return parsePdf(file);
    if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
    throw new Error('Formato não aceito. Use PDF do SIAP ou CSV com as colunas indicadas.');
  }

  const api={pageParts,parseSiapParts,parsePdf,parseCsv,parseFile};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  if(typeof window!=='undefined') window.SchoolCalendarImport=api;
})();
