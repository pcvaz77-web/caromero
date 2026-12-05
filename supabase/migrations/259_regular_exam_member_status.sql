begin;

-- Exponha somente a situação da própria escola para o membro ativo.
-- O motivo financeiro só é exibido quando foi registrado pelo proprietário.
create function public.get_regular_exam_school_status(p_school_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is not null and exists (
    select 1 from public.school_members sm
    join public.schools s on s.id = sm.school_id
    where sm.user_id = auth.uid() and sm.school_id = p_school_id
      and sm.status = 'active' and s.status = 'active'
  ) then (
    select jsonb_build_object('enabled', coalesce(rs.enabled,false),
      'reason', case when rs.enabled then null else rs.disabled_reason end)
    from public.schools s
    left join public.school_regular_exam_settings rs on rs.school_id = s.id
    where s.id = p_school_id
  ) else null end;
$$;
revoke all on function public.get_regular_exam_school_status(uuid) from public, anon;
grant execute on function public.get_regular_exam_school_status(uuid) to authenticated;

-- CEPI do print: 319 alunos. A escola já estava desligada; o proprietário
-- confirmou que o motivo deste bloqueio é falta de pagamento.
update public.school_regular_exam_settings
set disabled_reason = 'payment', updated_at = now()
where school_id = '823bd3fb-a7a1-4419-a8bd-a2c9c41063fc'
  and enabled = false and disabled_reason is null;

commit;
