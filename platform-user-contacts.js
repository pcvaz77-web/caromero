(() => {
  const esc = value => { const node=document.createElement('span'); node.textContent=String(value??''); return node.innerHTML; };
  const roleName={school_admin:'Administrador(a)',coordinator:'Coordenador(a)',teacher:'Professor(a)',secretary:'Secretário(a)'};
  const gmail='https://mail.google.com/mail/?authuser=passosdigital77@gmail.com&view=cm&fs=1&to=';
  let members=[],phones=new Map(),knownIds=new Set(),displayedCustomers=[],loading=null,welcomeEnabled=null;
  const openSchools=new Set();
  let selectedSchoolId='';
  const normalize=value=>{
    const digits=String(value||'').replace(/\D/g,'');
    if (!digits) return '';
    const full=(digits.length===10||digits.length===11)?`55${digits}`:digits;
    return /^[1-9]\d{7,14}$/.test(full)?`+${full}`:null;
  };
  const phoneMarkup=(userId,compact=false)=>{
    const contact=phones.get(userId),phone=contact?.whatsapp_e164||'',optedIn=contact?.whatsapp_updates===true;
    const number=phone.replace(/\D/g,'');
    return `<div class="platform-user-phone ${compact?'compact':''}" data-contact-user="${esc(userId)}">
      <label>WhatsApp <input type="tel" inputmode="tel" autocomplete="off" data-contact-phone value="${esc(phone)}" placeholder="(DDD) número"></label>
      <button type="button" class="btn secondary" data-contact-save>Salvar número</button>
      ${number?`<a class="platform-user-whatsapp" href="https://wa.me/${number}" target="_blank" rel="noopener noreferrer" aria-label="Abrir conversa no WhatsApp">◉ WhatsApp</a>`:''}
      <small>${phone?(optedIn?'Incluído nos comunicados por WhatsApp':'Contato cadastrado · fora dos comunicados'):'Número não informado'}</small>
    </div>`;
  };
  async function load(force=false){
    if (loading&&!force) return loading;
    loading=(async()=>{
      const result=await db.rpc('platform_list_siap_school_users');
      if(result.error) throw result.error;
      members=result.data||[];
      const ids=[...new Set(members.map(item=>item.user_id).filter(Boolean))];
      const rows=[];
      for(let start=0;start<ids.length;start+=200){
        const response=await db.from('platform_communication_preferences')
          .select('user_id,whatsapp_e164,whatsapp_updates').in('user_id',ids.slice(start,start+200));
        if(response.error) throw response.error;
        rows.push(...(response.data||[]));
      }
      phones=new Map(rows.map(item=>[item.user_id,item]));
      knownIds=new Set(ids);
      if(force||welcomeEnabled===null){
        const settings=await db.from('platform_whatsapp_bot_settings').select('welcome_enabled').eq('id',true).single();
        welcomeEnabled=settings.error?null:settings.data.welcome_enabled;
      }
    })();
    try { await loading; } finally { loading=null; }
  }
  function render(){
    const root=document.getElementById('platformUserContactsRoot');
    if(!root) return;
    const groups=new Map();
    members.forEach(item=>{
      if(!groups.has(item.school_id)) groups.set(item.school_id,{name:item.school_name,people:[]});
      groups.get(item.school_id).people.push(item);
    });
    const sorted=[...groups.entries()].sort((a,b)=>a[1].name.localeCompare(b[1].name,'pt-BR'));
    root.innerHTML=`<div class="platform-contact-hero"><div><small>CONTATOS DA PLATAFORMA</small><h3>Escolas e usuários</h3><p>Abra uma escola para ver os contatos. Ao selecioná-la, o envio à direita acompanha sua escolha.</p></div><span class="platform-contact-school-total">${sorted.length} escola(s)</span></div>
      <section class="platform-welcome-control" aria-label="Boas-vindas automáticas por WhatsApp"><div><strong>Boas-vindas automáticas</strong><p>Mensagem enviada pelo WhatsApp após a criação da conta, quando o modelo estiver aprovado.</p><span class="platform-welcome-state ${welcomeEnabled===true?'active':welcomeEnabled===false?'paused':''}">${welcomeEnabled===true?'Ativadas':welcomeEnabled===false?'Pausadas':'Status indisponível'}</span></div><button type="button" class="btn ${welcomeEnabled===true?'secondary':'primary'}" data-welcome-toggle aria-pressed="${welcomeEnabled===true}" ${welcomeEnabled===null?'disabled':''}>${welcomeEnabled===true?'Pausar boas-vindas':'Ativar boas-vindas'}</button></section>
      <div class="platform-user-contact-schools">${sorted.map(([schoolId,school])=>`<details data-contact-school="${esc(schoolId)}" data-selected="${schoolId===selectedSchoolId}" ${openSchools.has(schoolId)?'open':''}><summary><span class="platform-contact-school-icon" aria-hidden="true">⌂</span><span class="platform-contact-school-copy"><strong>${esc(school.name||'Escola sem nome')}</strong><small>Toque para ver os contatos</small></span><span class="platform-contact-school-count">${school.people.length} usuário(s)</span><span class="platform-contact-school-chevron" aria-hidden="true">⌄</span></summary>
      <div class="platform-user-contact-list">${school.people.sort((a,b)=>String(a.full_name||a.email||'').localeCompare(String(b.full_name||b.email||''),'pt-BR')).map(item=>`<article><div><strong>${esc(item.full_name||'Nome não informado')}</strong><span>${esc(roleName[item.member_role]||item.member_role||'Usuário')}${item.member_status!=='active'?' · Vínculo suspenso':''}</span><a href="${gmail}${encodeURIComponent(item.email||'')}" target="_blank" rel="noopener noreferrer" title="Escrever pelo Gmail">✉ ${esc(item.email||'E-mail não informado')}</a></div>${phoneMarkup(item.user_id)}</article>`).join('')}</div></details>`).join('')}</div>`;
    root.querySelectorAll('[data-contact-school]').forEach(details=>details.ontoggle=()=>{
      if(details.open) {
        openSchools.add(details.dataset.contactSchool);
        selectedSchoolId=details.dataset.contactSchool;
        root.querySelectorAll('[data-contact-school]').forEach(node=>{node.dataset.selected=String(node===details);});
        window.platformCampaignSelectSchool?.(details.dataset.contactSchool);
      } else openSchools.delete(details.dataset.contactSchool);
    });
  }
  document.addEventListener('platform:campaign-school-selected',event=>{
    selectedSchoolId=event.detail?.schoolId||'';
    document.querySelectorAll('#platformUserContactsRoot [data-contact-school]').forEach(details=>{
      details.dataset.selected=String(details.dataset.contactSchool===selectedSchoolId);
    });
  });
  async function open(){
    const root=document.getElementById('platformUserContactsRoot');if(!root)return;
    root.textContent='Carregando contatos…';
    try { await load(true); render(); }
    catch { root.textContent='Não foi possível carregar os contatos agora. Tente abrir esta página novamente.'; }
  }
  async function mountSiap(target){
    if(!target||!target.querySelector('[data-siap-user-row]'))return;
    try { await load(); } catch { return; }
    target.querySelectorAll('[data-siap-user-row]').forEach(row=>{
      const userId=row.dataset.siapUserRow;
      const identity=row.querySelector('.platform-siap-user-identity');
      if(!identity)return;
      identity.querySelector('.platform-siap-user-contact')?.remove();
      const email=identity.querySelector('.platform-siap-user-email');
      if(email?.textContent)email.outerHTML=`<a class="platform-siap-user-email" href="${gmail}${encodeURIComponent(email.textContent.trim())}" target="_blank" rel="noopener noreferrer">✉ ${esc(email.textContent.trim())}</a>`;
      identity.insertAdjacentHTML('beforeend',`<div class="platform-siap-user-contact">${phoneMarkup(userId,true)}</div>`);
    });
  }
  async function mountCustomers(target,customers){
    if(!target||!customers?.length)return;
    displayedCustomers=customers;
    try {
      await load();
      const missing=[...new Set(customers.map(item=>item.user_id).filter(id=>id&&!knownIds.has(id)))];
      for(let start=0;start<missing.length;start+=200){
        const batch=missing.slice(start,start+200);
        const {data,error}=await db.from('platform_communication_preferences')
          .select('user_id,whatsapp_e164,whatsapp_updates').in('user_id',batch);
        if(error)throw error;
        (data||[]).forEach(item=>phones.set(item.user_id,item));
        batch.forEach(id=>knownIds.add(id));
      }
      customers.forEach(item=>{
        const button=[...target.querySelectorAll('[data-siap-customer-id]')]
          .find(node=>node.dataset.siapCustomerId===item.user_id);
        const cell=button?.closest('td');if(!cell)return;
        cell.querySelector('.platform-siap-customer-contact')?.remove();
        cell.insertAdjacentHTML('beforeend',`<div class="platform-siap-customer-contact">
          <a href="${gmail}${encodeURIComponent(item.email||'')}" target="_blank" rel="noopener noreferrer">✉ ${esc(item.email||'E-mail não informado')}</a>
          ${phoneMarkup(item.user_id,true)}</div>`);
      });
    } catch { /* A lista comercial continua utilizável se os contatos falharem. */ }
  }
  document.addEventListener('click',async event=>{
    const toggle=event.target.closest('#platformUserContactsRoot [data-welcome-toggle]');
    if(toggle){
      if(welcomeEnabled===null)return;
      toggle.disabled=true;
      const next=!welcomeEnabled;
      const {data,error}=await db.from('platform_whatsapp_bot_settings').update({welcome_enabled:next,updated_at:new Date().toISOString()}).eq('id',true).select('welcome_enabled').single();
      if(error){toggle.disabled=false;alert('Não foi possível alterar as boas-vindas agora.');return;}
      welcomeEnabled=data.welcome_enabled;
      render();
      return;
    }
    const button=event.target.closest('[data-contact-save]');if(!button)return;
    const box=button.closest('[data-contact-user]'),phone=normalize(box?.querySelector('[data-contact-phone]')?.value);
    if(phone===null){alert('Informe um WhatsApp válido com DDD.');return;}
    button.disabled=true;
    const {data,error}=await db.functions.invoke('platform-user-contacts',{body:{action:'set_phone',userId:box.dataset.contactUser,phone}});
    button.disabled=false;
    if(error||!data?.ok){alert('Não foi possível salvar o WhatsApp agora.');return;}
    phones.set(box.dataset.contactUser,{user_id:box.dataset.contactUser,whatsapp_e164:data.phone,whatsapp_updates:data.whatsappUpdates});
    knownIds.add(box.dataset.contactUser);
    render();
    await mountSiap(document.getElementById('platformSiapSchoolAccess'));
    await mountCustomers(document.getElementById('platformSiapCustomersBody'),displayedCustomers);
  });
  window.openPlatformUserContacts=open;
  window.platformUserContactsMountSiap=mountSiap;
  window.platformUserContactsMountCustomers=mountCustomers;
})();
