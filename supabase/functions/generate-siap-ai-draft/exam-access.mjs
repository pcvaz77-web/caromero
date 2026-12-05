// A separate entitlement: never changes the four existing assistant features.
export async function examAccessForUser(admin, userId, now = Date.now()) {
  let schoolDenial = null;
  // Acesso incluído no Carômetro só vale para escolas liberadas pelo dono.
  // Verifica a assinatura e a configuração a cada pedido de correção.
  const {data:account,error:accountError}=await admin.from('platform_account_access').select('status').eq('user_id',userId).maybeSingle();
  if (!accountError) {
    const {data:members,error:memberError}=await admin.from('school_members').select('school_id').eq('user_id',userId).eq('status','active');
    if (!memberError && members?.length) {
      const ids=[...new Set(members.map(item=>item.school_id))];
      const [{data:schools,error:schoolError},{data:subscriptions,error:subscriptionError},{data:settings,error:settingsError}]=await Promise.all([
        admin.from('schools').select('id').in('id',ids).eq('status','active'),
        admin.from('school_subscriptions').select('school_id,grant_expires_at').in('school_id',ids).eq('status','active'),
        admin.from('school_regular_exam_settings').select('school_id,enabled,disabled_reason').in('school_id',ids)
      ]);
      // Preserve the school-specific denial reason even when its subscription
      // has expired, so the extension receives the same message as Meu CEPI.
      if (!settingsError && settings?.some(setting=>setting.enabled===false && setting.disabled_reason==='payment')) {
        schoolDenial='school_suspended_payment';
      }
      const eligible = subscriptions?.filter(item=>schools?.some(school=>school.id===item.school_id) && (!item.grant_expires_at || Date.parse(item.grant_expires_at)>now)) || [];
      // A extensão atual não informa qual escola está aberta no SIAP. Em
      // contas multiescola, bloquear se qualquer escola elegível estiver
      // desligada evita usar a liberação de uma para consumir na outra.
      if (!schoolError && !subscriptionError && !settingsError && eligible.length) {
        const disabled = eligible.filter(item=>!settings?.some(setting=>setting.school_id===item.school_id && setting.enabled===true));
        if (!disabled.length && account?.status==='active') return {active:true,expiresAt:null,status:'carometro'};
        if (disabled.length) schoolDenial = schoolDenial || 'school_disabled';
      }
    }
  }
  if (admin.rpc) {
    const paid=await admin.rpc('siap_exam_commerce_access',{p_user:userId});
    if (!paid.error && paid.data?.active === true) return paid.data;
  }
  const {data, error} = await admin.from('siap_exam_access_grants').select('expires_at,revoked_at').eq('user_id',userId).maybeSingle();
  if (error) return {active:false,expiresAt:null,status:'unavailable'};
  if (!data) return {active:false,expiresAt:null,status:schoolDenial || 'not_granted'};
  const expires = data.expires_at === null ? Infinity : Date.parse(data.expires_at);
  const active = !data.revoked_at && expires > now;
  return {active,expiresAt:data.expires_at,status:active?'granted':schoolDenial || (data.revoked_at?'revoked':'expired')};
}
