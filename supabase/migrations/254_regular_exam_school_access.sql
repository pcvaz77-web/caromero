begin;

create table public.school_regular_exam_settings (
  school_id uuid primary key references public.schools(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

-- Preserve o acesso já concedido às escolas existentes. Novas escolas
-- começam desabilitadas até a decisão explícita do proprietário.
insert into public.school_regular_exam_settings (school_id, enabled)
select distinct s.id, true
from public.schools s
join public.school_subscriptions ss on ss.school_id = s.id
where s.status = 'active' and ss.status = 'active'
  and (ss.grant_expires_at is null or ss.grant_expires_at > now());

alter table public.school_regular_exam_settings enable row level security;
revoke all on public.school_regular_exam_settings from public, anon, authenticated;
grant select, insert, update, delete on public.school_regular_exam_settings to service_role;

create function public.get_regular_exam_school_access(p_school_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.school_members sm
    join public.schools s on s.id = sm.school_id
    join public.school_regular_exam_settings rs on rs.school_id = s.id
    join public.school_subscriptions ss on ss.school_id = s.id
    where sm.user_id = auth.uid() and sm.school_id = p_school_id
      and sm.status = 'active' and s.status = 'active' and rs.enabled
      and ss.status = 'active'
      and (ss.grant_expires_at is null or ss.grant_expires_at > now())
  );
$$;
revoke all on function public.get_regular_exam_school_access(uuid) from public, anon;
grant execute on function public.get_regular_exam_school_access(uuid) to authenticated;

create function public.platform_list_regular_exam_settings()
returns table(school_id uuid, school_name text, school_status text, exam_enabled boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then
    raise exception 'Acesso restrito ao proprietário da plataforma.' using errcode = '42501';
  end if;
  return query
    select s.id, s.name::text, s.status::text, coalesce(rs.enabled, false)
    from public.schools s
    left join public.school_regular_exam_settings rs on rs.school_id = s.id
    order by s.name;
end;
$$;
revoke all on function public.platform_list_regular_exam_settings() from public, anon;
grant execute on function public.platform_list_regular_exam_settings() to authenticated;

create function public.platform_set_regular_exam_enabled(p_school_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_previous boolean;
begin
  if not public.is_platform_owner() then
    raise exception 'Acesso restrito ao proprietário da plataforma.' using errcode = '42501';
  end if;
  if p_school_id is null or p_enabled is null or not exists (
    select 1 from public.schools where id = p_school_id and status <> 'archived'
  ) then raise exception 'Escola ou opção inválida.'; end if;
  select coalesce((select enabled from public.school_regular_exam_settings where school_id = p_school_id), false)
    into v_previous;
  insert into public.school_regular_exam_settings (school_id, enabled, updated_by)
    values (p_school_id, p_enabled, auth.uid())
    on conflict (school_id) do update set enabled = excluded.enabled,
      updated_at = now(), updated_by = auth.uid();
  if v_previous is distinct from p_enabled then
    perform public.record_platform_audit(
      case when p_enabled then 'regular_exam_enabled' else 'regular_exam_disabled' end,
      p_school_id, null,
      jsonb_build_object('enabled', v_previous),
      jsonb_build_object('enabled', p_enabled)
    );
  end if;
end;
$$;
revoke all on function public.platform_set_regular_exam_enabled(uuid, boolean) from public, anon;
grant execute on function public.platform_set_regular_exam_enabled(uuid, boolean) to authenticated;

commit;
