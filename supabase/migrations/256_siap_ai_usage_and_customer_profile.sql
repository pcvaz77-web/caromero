-- Contadores por usuário a partir desta implantação. Não inventa histórico anterior.
create table if not exists public.siap_ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id text not null unique,
  source text not null check (source in ('assistant', 'exam')),
  feature text not null check (feature in ('planning', 'pei', 'exam_key', 'exam_student')),
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now()
);
create index if not exists siap_ai_usage_events_user_created on public.siap_ai_usage_events(user_id, created_at desc);
alter table public.siap_ai_usage_events enable row level security;
revoke all on public.siap_ai_usage_events from public, anon, authenticated;
grant select, insert on public.siap_ai_usage_events to service_role;

create or replace function public.platform_siap_customer_profile(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_customer jsonb;
  v_schools jsonb;
  v_exam jsonb;
  v_usage jsonb;
  v_trial jsonb;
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
  select coalesce(jsonb_agg(jsonb_build_object('feature',x.feature,'calls',x.calls,
    'inputTokens',x.input_tokens,'outputTokens',x.output_tokens) order by x.feature), '[]'::jsonb)
    into v_usage from (
      select feature, count(*)::integer as calls, sum(input_tokens)::bigint as input_tokens,
        sum(output_tokens)::bigint as output_tokens
      from public.siap_ai_usage_events where user_id = p_user_id group by feature
    ) x;
  select coalesce(jsonb_agg(jsonb_build_object('feature',f.feature_key,'uses',f.used_count)), '[]'::jsonb)
    into v_trial from public.siap_assistant_free_usage f where f.user_id = p_user_id;
  return jsonb_build_object('customer',v_customer,'schools',v_schools,'exam',coalesce(v_exam,jsonb_build_object('status','not_granted')),
    'usage',v_usage,'trialUses',v_trial);
end;
$function$;
revoke all on function public.platform_siap_customer_profile(uuid) from public, anon;
grant execute on function public.platform_siap_customer_profile(uuid) to authenticated;
