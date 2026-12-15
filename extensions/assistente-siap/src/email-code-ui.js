(() => {
  'use strict';
  const states = new Map();
  const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const labels = {
    exam: {title:'Correção de provas', bonus:'A correção de provas é um bônus do sistema Carômetro.'},
    essay: {title:'Correção de redação', bonus:'A correção de redação é um bônus do sistema Carômetro.'},
    assistant: {title:'Entrar no Assistente', bonus:''},
  };
  const errors = {
    invalid_email:'Confira o endereço de e-mail informado.',
    no_active_access:'Este e-mail não tem acesso ativo. Confira se é o mesmo usado no Carômetro.',
    code_rate_limited:'Aguarde antes de pedir outro código. O limite é de quatro envios por hora.',
    email_not_configured:'O envio de códigos ainda não está disponível. Tente novamente mais tarde.',
    email_delivery_failed:'Não foi possível entregar o e-mail agora. Tente novamente mais tarde.',
    invalid_code:'O código não confere. Confira os seis dígitos e tente novamente.',
    code_expired_or_locked:'O código expirou ou o limite de tentativas terminou. Solicite outro código.',
  };
  const digits = value => String(value ?? '').replace(/\D/g,'');

  function mount(container, options) {
    const kind = labels[options.kind] ? options.kind : 'assistant';
    const state = states.get(kind) || {email:'',sent:false,busy:false,message:'',error:false,code:''};
    states.set(kind,state);
    const label = labels[kind];
    const isBonus = kind !== 'assistant';
    const status = state.message ? `<p class="cm-code-status ${state.error ? 'cm-code-error' : ''}" role="status">${safe(state.message)}</p>` : '';
    const inputs = Array.from({length:6},(_,index)=>`<input class="cm-code-digit" data-code-digit="${index}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="${index === 0 ? 'one-time-code' : 'off'}" aria-label="Dígito ${index+1} de 6" value="${safe(state.code[index] || '')}" ${state.busy ? 'disabled' : ''}>`).join('');
    container.innerHTML = `<section class="cm-card cm-email-code-card"><h3>${label.title}</h3>
      ${isBonus ? `<p class="cm-code-bonus">${label.bonus}</p><p class="cm-code-instructions">Insira o mesmo e-mail que você usa para entrar no Carômetro.</p>` : '<p class="cm-code-instructions">Informe o e-mail da sua conta para receber o código de acesso.</p>'}
      <form class="cm-code-email-form"><label>E-mail<input class="cm-input cm-code-email" type="email" autocomplete="email" required value="${safe(state.email)}" ${state.busy ? 'disabled' : ''}></label><button class="cm-btn cm-code-send" type="submit" ${state.busy ? 'disabled' : ''}>${state.sent ? 'Reenviar código no e-mail' : 'Receber código no e-mail'}</button></form>
      ${state.sent ? `<div class="cm-code-verification"><p class="cm-code-sent">VERIFIQUE O SEU E-MAIL. FOI ENVIADO UM CÓDIGO DE SEIS DÍGITOS.</p><form class="cm-code-verify-form"><label class="cm-code-label">Digite o código aqui</label><div class="cm-code-digits" role="group" aria-label="Código de seis dígitos">${inputs}</div><button class="cm-btn cm-code-confirm" type="submit" ${state.busy ? 'disabled' : ''}>Verificar e acessar</button></form></div>` : ''}
      ${status}${options.extraHtml || ''}</section>`;
    const emailInput = container.querySelector('.cm-code-email');
    emailInput?.addEventListener('input',()=>{state.email=emailInput.value.trim();});
    container.querySelector('.cm-code-email-form')?.addEventListener('submit',async event=>{
      event.preventDefault();
      if (state.busy) return;
      state.email=emailInput.value.trim().toLowerCase();
      if (!emailInput.checkValidity()) {emailInput.reportValidity();return;}
      state.busy=true;state.error=false;state.message='Enviando o código…';
      mount(container,options);
      const result=await chrome.runtime.sendMessage({type:'ASSISTENTE_SIAP_EMAIL_CODE_REQUEST',email:state.email}).catch(()=>null);
      state.busy=false;
      state.sent=result?.ok===true;
      state.code='';
      state.error=!result?.ok;
      state.message=result?.ok ? 'Código enviado. Confira sua caixa de entrada e o spam.' : (errors[result?.code] || 'Não foi possível enviar o código agora. Tente novamente.');
      mount(container,options);
      if (state.sent) container.querySelector('.cm-code-digit')?.focus();
    });
    const cells=[...container.querySelectorAll('.cm-code-digit')];
    const updateCode=()=>{state.code=cells.map(cell=>digits(cell.value).slice(0,1)).join('');};
    const fill=(index,value)=>{
      const numbers=digits(value).slice(0,6-index);
      for(let offset=0;offset<numbers.length;offset++) cells[index+offset].value=numbers[offset];
      updateCode();
      cells[Math.min(index+numbers.length,5)]?.focus();
    };
    cells.forEach((cell,index)=>{
      cell.addEventListener('paste',event=>{event.preventDefault();fill(index,event.clipboardData?.getData('text') || '');});
      cell.addEventListener('input',()=>{
        const value=digits(cell.value);
        if(value.length>1){fill(index,value);return;}
        cell.value=value.slice(0,1);updateCode();
        if(cell.value)cells[Math.min(index+1,5)]?.focus();
      });
      cell.addEventListener('keydown',event=>{
        if(event.key==='Backspace'&&!cell.value&&index>0){cells[index-1].value='';cells[index-1].focus();updateCode();}
        if(event.key==='ArrowLeft'&&index>0)cells[index-1].focus();
        if(event.key==='ArrowRight'&&index<5)cells[index+1].focus();
      });
    });
    container.querySelector('.cm-code-verify-form')?.addEventListener('submit',async event=>{
      event.preventDefault();
      if(state.busy)return;
      updateCode();
      if(state.code.length!==6){state.message='Digite os seis dígitos do código.';state.error=true;mount(container,options);container.querySelector('.cm-code-digit')?.focus();return;}
      state.busy=true;state.error=false;state.message='Verificando o código…';
      mount(container,options);
      const result=await chrome.runtime.sendMessage({type:'ASSISTENTE_SIAP_EMAIL_CODE_VERIFY',email:state.email,code:state.code}).catch(()=>null);
      state.busy=false;
      if(result?.ok){states.delete(kind);options.onSuccess?.(result);return;}
      state.error=true;state.message=errors[result?.code] || 'Não foi possível verificar o código agora. Tente novamente.';
      if(result?.code==='code_expired_or_locked'){state.sent=false;state.code='';}
      mount(container,options);
      container.querySelector('.cm-code-digit')?.focus();
    });
  }

  window.SiapEmailCodeUi={mount,reset(){states.clear();}};
})();
