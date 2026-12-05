-- O perfil do cliente deve exibir o acesso efetivo, com a mesma precedência do serviço:
-- Carômetro (todas as escolas elegíveis liberadas), concessão individual,
-- assinatura própria ou créditos de provas. A concessão individual continua separada.
create or replace function public.platform_siap_customer_profile(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_customer jsonb;
  v_schools jsonb;
  v_exam jsonb;
  v_effective jsonb;
  v_usage jsonb;
  v_trial jsonb;
  v_account_status text;
  v_eligible_schools integer := 0;
  v_enabled_schools integer := 0;
  v_manual_active boolean := false;
  v_paid_until timestamptz;
  v_credits integer := 0;
begin
  if auth.uid() is null or not public.is_platform_owner() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select to_jsonb(c) into v_customer from public.platform_list_siap_assistant_customers() c where c.user_id = p_user_id;
  if v_customer is null then raise exception 'Cliente não encontrado.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('name',s.name,'role',m.role,'status',m.status) order by s.name), '[]'::jsonb)
    into v_schools from public.school_members m join public.schools s on s.id = m.school_id
    where m.user_id = p_user_id and m.status = 'active';
  select jsonb_build_object(
    'status', case when g.user_id is null then 'not_granted' when g.revoked_at is not null then 'revoked'
      when g.expires_at is not null and g.expires_at <= now() then 'expired' else 'active' end,
    'expiresAt', g.expires_at
  ) into v_exam from public.siap_exam_access_grants g where g.user_id = p_user_id;
  v_exam := coalesce(v_exam,jsonb_build_object('status','not_granted','expiresAt',null));
  v_manual_active := v_exam->>'status' = 'active';

  select a.status into v_account_status from public.platform_account_access a where a.user_id = p_user_id;
  if v_account_status = 'active' then
    -- Mesma condição do examAccessForUser: vínculo, escola e assinatura ativos;
    -- qualquer escola elegível com botão desligado bloqueia a via Carômetro.
    select count(*), count(*) filter (where coalesce(rs.enabled,false)) into v_eligible_schools, v_enabled_schools
    from (
      select distinct sm.school_id from public.school_members sm
      join public.schools s on s.id = sm.school_id and s.status = 'active'
      join public.school_subscriptions ss on ss.school_id = s.id and ss.status = 'active'
        and (ss.grant_expires_at is null or ss.grant_expires_at > now())
      where sm.user_id = p_user_id and sm.status = 'active'
    ) eligible
    left join public.school_regular_exam_settings rs on rs.school_id = eligible.school_id;
  end if;

  if v_eligible_schools > 0 and v_eligible_schools = v_enabled_schools then
    v_effective := jsonb_build_object('active',true,'source','carometro','expiresAt',null);
  else
    -- Legado comercial: a assinatura e os créditos continuam válidos,
    -- independentemente da licença geral do Assistente SIAP.
    select max(p.expires_at) into v_paid_until from public.siap_exam_purchases p
      join public.siap_exam_orders o on o.id = p.order_id
      where p.user_id = p_user_id and p.revoked_at is null and p.approved_at is not null
        and p.expires_at > now() and o.months > 0;
    select count(*) into v_credits from public.siap_exam_credits c
      join public.siap_exam_purchases p using (transaction_id)
      where c.user_id = p_user_id and c.finished_at is null and p.revoked_at is null
        and p.approved_at is not null;
    v_effective := case
      when v_manual_active then jsonb_build_object('active',true,'source','individual','expiresAt',v_exam->>'expiresAt')
      when v_paid_until is not null then jsonb_build_object('active',true,'source','subscription','expiresAt',v_paid_until)
      when v_credits > 0 then jsonb_build_object('active',true,'source','credits','expiresAt',null,'credits',v_credits)
      else jsonb_build_object('active',false,'source','none','expiresAt',null)
    end;
  end if;
  v_effective := v_effective || jsonb_build_object('eligibleSchools',v_eligible_schools,'enabledSchools',v_enabled_schools);

  select coalesce(jsonb_agg(jsonb_build_object('feature',x.feature,'calls',x.calls,
    'inputTokens',x.input_tokens,'outputTokens',x.output_tokens) order by x.feature), '[]'::jsonb)
    into v_usage from (
      select feature, count(*)::integer as calls, sum(input_tokens)::bigint as input_tokens,
        sum(output_tokens)::bigint as output_tokens
      from public.siap_ai_usage_events where user_id = p_user_id group by feature
    ) x;
  select coalesce(jsonb_agg(jsonb_build_object('feature',f.feature_key,'uses',f.used_count)), '[]'::jsonb)
    into v_trial from public.siap_assistant_free_usage f where f.user_id = p_user_id;
  return jsonb_build_object('customer',v_customer,'schools',v_schools,'exam',v_exam,
    'examEffective',v_effective,'usage',v_usage,'trialUses',v_trial);
end;
$function$;
revoke all on function public.platform_siap_customer_profile(uuid) from public, anon;
grant execute on function public.platform_siap_customer_profile(uuid) to authenticated;
