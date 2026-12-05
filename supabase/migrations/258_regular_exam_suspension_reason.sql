begin;

alter table public.school_regular_exam_settings
  add column disabled_reason text null
  check (disabled_reason in ('payment', 'other'));

drop function public.platform_list_regular_exam_settings();
create function public.platform_list_regular_exam_settings()
returns table(school_id uuid, school_name text, school_status text, exam_enabled boolean, disabled_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then
    raise exception 'Acesso restrito ao proprietário da plataforma.' using errcode = '42501';
  end if;
  return query
    select s.id, s.name::text, s.status::text, coalesce(rs.enabled, false), rs.disabled_reason
    from public.schools s
    left join public.school_regular_exam_settings rs on rs.school_id = s.id
    order by s.name;
end;
$$;
revoke all on function public.platform_list_regular_exam_settings() from public, anon;
grant execute on function public.platform_list_regular_exam_settings() to authenticated;

create function public.platform_set_regular_exam_access(p_school_id uuid, p_enabled boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_previous boolean; v_previous_reason text; v_reason text;
begin
  if not public.is_platform_owner() then
    raise exception 'Acesso restrito ao proprietário da plataforma.' using errcode = '42501';
  end if;
  if p_school_id is null or p_enabled is null or not exists (
    select 1 from public.schools where id = p_school_id and status <> 'archived'
  ) then raise exception 'Escola ou opção inválida.'; end if;
  if not p_enabled and (p_reason is null or p_reason not in ('payment', 'other')) then
    raise exception 'Selecione o motivo da suspensão.';
  end if;
  v_reason := case when p_enabled then null else p_reason end;
  select enabled, disabled_reason into v_previous, v_previous_reason
    from public.school_regular_exam_settings where school_id = p_school_id;
  insert into public.school_regular_exam_settings (school_id, enabled, disabled_reason, updated_by)
    values (p_school_id, p_enabled, v_reason, auth.uid())
    on conflict (school_id) do update set enabled = excluded.enabled,
      disabled_reason = excluded.disabled_reason, updated_at = now(), updated_by = auth.uid();
  if v_previous is distinct from p_enabled or v_previous_reason is distinct from v_reason then
    perform public.record_platform_audit(
      case when p_enabled then 'regular_exam_enabled' else 'regular_exam_disabled' end,
      p_school_id, null,
      jsonb_build_object('enabled', v_previous, 'reason', v_previous_reason),
      jsonb_build_object('enabled', p_enabled, 'reason', v_reason)
    );
  end if;
end;
$$;
revoke all on function public.platform_set_regular_exam_access(uuid, boolean, text) from public, anon;
grant execute on function public.platform_set_regular_exam_access(uuid, boolean, text) to authenticated;

-- Clientes com a página antiga em cache continuam funcionando sem afirmar
-- inadimplência, pois ela não informa o motivo escolhido pelo proprietário.
create or replace function public.platform_set_regular_exam_enabled(p_school_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.platform_set_regular_exam_access(p_school_id, p_enabled,
    case when p_enabled then null else 'other' end);
end;
$$;

commit;
