(() => {
  'use strict';
  let pending=null;
  let sourceFile=null;

  function esc(value) {
    const node=document.createElement('span');
    node.textContent=String(value ?? '');
    return node.innerHTML;
  }

  function preview(data,name) {
    const target=document.getElementById('platformCalendarPreview');
    const colors=Object.entries(data.categories);
    target.innerHTML=`<h4>Prévia: Calendário Escolar ${data.year}</h4><p><b>${data.totalSchoolDays}</b> dias letivos · ${data.firstSemester} no 1º semestre · ${data.secondSemester} no 2º semestre</p><p>${esc(name)} · ${data.underlinedSchoolDays.length} datas letivas · ${colors.length} cores de legenda</p>${data.region?`<p><b>Origem:</b> ${esc(data.region)}</p>`:''}<div class="platform-calendar-months">${data.schoolDaysByMonth.map((count,index)=>`<span>${['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][index]} <b>${count}</b></span>`).join('')}</div><details><summary>Conferir legendas identificadas</summary><div class="platform-calendar-legends">${colors.map(([color,label])=>`<div><i style="background:${color}"></i><span>${esc(label)}</span></div>`).join('')}</div></details><p class="platform-calendar-warning">A publicação substitui o calendário exibido para todas as escolas. Confira o ano, os totais e as legendas antes de continuar.</p>`;
  }

  function bind() {
    const input=document.getElementById('platformCalendarFile');
    const publish=document.getElementById('platformCalendarPublish');
    const previewBox=document.getElementById('platformCalendarPreview');
    if (!input || input.dataset.bound) return;
    input.dataset.bound='true';
    input.onchange=async()=>{
      pending=null; sourceFile=null; publish.disabled=true;
      const file=input.files?.[0];
      if (!file) { previewBox.replaceChildren(); return; }
      previewBox.textContent='Lendo datas e legendas do documento…';
      try {
        pending=await window.SchoolCalendarImport.parseFile(file);
        sourceFile=file.name;
        preview(pending,file.name);
        publish.disabled=false;
      } catch(error) {
        previewBox.textContent=error.message || 'Não foi possível ler este calendário.';
      }
    };
    publish.onclick=async()=>{
      if (!pending || !sourceFile) return;
      if (!confirm(`Publicar o Calendário Escolar ${pending.year} para todas as escolas? O calendário exibido atualmente será substituído.`)) return;
      publish.disabled=true;
      try {
        const {data,error}=await db.rpc('set_platform_school_calendar',{p_calendar:pending,p_source_file_name:sourceFile});
        if (error) throw error;
        pending=null; sourceFile=null; input.value='';
        previewBox.textContent=`Calendário Escolar ${data.calendar.year} publicado para todas as escolas.`;
        document.getElementById('platformCalendarCurrent').textContent=`Em vigor: ${data.source_file_name} · ${data.calendar.totalSchoolDays} dias letivos.`;
        await window.reloadPlatformSchoolCalendar?.();
      } catch(error) {
        previewBox.textContent=`O calendário não foi publicado: ${error.message || 'erro desconhecido'}`;
        publish.disabled=false;
      }
    };
  }

  window.openPlatformSchoolCalendarManager=async()=>{
    bind();
    const status=document.getElementById('platformCalendarCurrent');
    if (!status) return;
    status.textContent='Consultando o calendário em vigor…';
    const {data,error}=await db.rpc('get_platform_school_calendar');
    if (error) { status.textContent=`Não foi possível consultar o calendário: ${error.message}`; return; }
    status.textContent=data?.calendar
      ? `Em vigor: Calendário Escolar ${data.calendar.year} · ${data.calendar.totalSchoolDays} dias letivos · arquivo ${data.source_file_name}.`
      : 'Em vigor: Calendário Escolar 2027 original. Nenhum documento novo foi publicado.';
  };
})();
