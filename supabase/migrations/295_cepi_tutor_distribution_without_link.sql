-- A distribuição da escola usa limites configurados mesmo com link pausado.
-- Sem link da etapa, usa os tutores ativos da Tutoria e divide as vagas
-- igualmente pelo total de estudantes ativos daquela etapa.
begin;

create or replace function public.cepi_choice_distribution_slots(p_school_id uuid,p_stage text)
returns table(link_id uuid,tutor_id uuid,class_ids uuid[],capacity integer,occupied integer,tutor_name text)
language sql stable security definer set search_path=''
as $function$
  with configured as (
    select l.* from public.cepi_tutor_choice_links l
    where l.school_id=p_school_id and l.deleted_at is null
      and lower(l.label)=case p_stage when 'medio' then 'ensino médio'
        when 'fundamental_ii' then 'ensino fundamental' else '' end
  ), stage_classes as (
    select coalesce(array_agg(c.id),'{}'::uuid[]) as ids
    from public.classes c where c.school_id=p_school_id and c.archived_at is null
      and public.cepi_choice_class_stage(c.name)=p_stage
  ), fallback_tutors as (
    select t.id,t.display_name from public.cepi_tutors t
    left join public.school_members m on m.id=t.member_id and m.school_id=t.school_id
    where t.school_id=p_school_id and t.active
      and (t.tutor_type='external' or (t.tutor_type='internal' and m.status='active'))
      and not exists(select 1 from configured)
  ), fallback_capacity as (
    select case when count(ft.id)>0 then greatest(1,
      ceil((select count(*) from public.students s cross join stage_classes sc
        where s.school_id=p_school_id and s.enrollment_status='active'
          and s.class_id=any(sc.ids))::numeric/count(ft.id))::integer)
      else 0 end as amount from fallback_tutors ft
  )
  select l.id,t.id,l.class_ids,
    coalesce((l.tutor_limits->>t.member_id::text)::integer,
      public.cepi_choice_auto_limit(l.school_id,l.class_ids,l.member_ids,l.tutor_limits)),
    (select count(*)::integer from public.cepi_tutor_students a
      join public.students s on s.id=a.student_id and s.school_id=a.school_id
      where a.school_id=l.school_id and a.tutor_id=t.id and a.active
        and s.class_id=any(l.class_ids) and s.enrollment_status='active'),
    t.display_name
  from configured l
  join public.cepi_tutors t on t.school_id=l.school_id and t.active
    and t.tutor_type='internal' and t.member_id=any(l.member_ids)
  join public.school_members m on m.id=t.member_id and m.school_id=t.school_id and m.status='active'
  union all
  select null::uuid,ft.id,sc.ids,fc.amount,
    (select count(*)::integer from public.cepi_tutor_students a
      join public.students s on s.id=a.student_id and s.school_id=a.school_id
      where a.school_id=p_school_id and a.tutor_id=ft.id and a.active
        and s.class_id=any(sc.ids) and s.enrollment_status='active'),
    ft.display_name
  from fallback_tutors ft cross join stage_classes sc cross join fallback_capacity fc;
$function$;
revoke all on function public.cepi_choice_distribution_slots(uuid,text) from public,anon,authenticated;

create or replace function public.cepi_choice_distribute_unassigned(p_school_id uuid,p_stage text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_tutor record; v_student record; v_slot record;
  v_assignment uuid; v_assigned integer:=0; v_remaining integer;
begin
  if p_stage is null or p_stage not in ('medio','fundamental_ii') or not public.is_cepi_manager(p_school_id)
    or not public.cepi_school_enabled(p_school_id) then raise exception 'Sem acesso à distribuição.'; end if;

  -- A escolha pública bloqueia a mesma linha antes de conferir o limite.
  for v_tutor in
    select distinct slot.tutor_id as id from public.cepi_choice_distribution_slots(p_school_id,p_stage) slot
    order by id
  loop
    perform 1 from public.cepi_tutors t where t.id=v_tutor.id for update;
  end loop;

  for v_student in
    select s.id,s.class_id from public.students s
    join public.classes c on c.id=s.class_id and c.school_id=s.school_id
    where s.school_id=p_school_id and s.enrollment_status='active' and c.archived_at is null
      and public.cepi_choice_class_stage(c.name)=p_stage
      and not exists(select 1 from public.cepi_tutor_students a
        where a.school_id=p_school_id and a.student_id=s.id and a.active)
      and exists(select 1 from public.cepi_choice_distribution_slots(p_school_id,p_stage) slot
        where s.class_id=any(slot.class_ids))
    order by c.name,s.full_name,s.id
  loop
    select slot.link_id,slot.tutor_id into v_slot
    from public.cepi_choice_distribution_slots(p_school_id,p_stage) slot
    where v_student.class_id=any(slot.class_ids) and slot.capacity>slot.occupied
    order by slot.occupied::numeric/nullif(slot.capacity,0),slot.occupied,slot.tutor_name,slot.tutor_id
    limit 1;
    if not found then continue; end if;
    insert into public.cepi_tutor_students(school_id,tutor_id,student_id,assigned_by)
    values(p_school_id,v_slot.tutor_id,v_student.id,auth.uid())
    on conflict (school_id,student_id) where active=true do nothing
    returning id into v_assignment;
    if v_assignment is not null then v_assigned:=v_assigned+1; end if;
    v_assignment:=null;
    exit when v_assigned>=100;
  end loop;

  select count(*) into v_remaining from public.students s
  join public.classes c on c.id=s.class_id and c.school_id=s.school_id
  where s.school_id=p_school_id and s.enrollment_status='active' and c.archived_at is null
    and public.cepi_choice_class_stage(c.name)=p_stage
    and not exists(select 1 from public.cepi_tutor_students a
      where a.school_id=p_school_id and a.student_id=s.id and a.active);
  return jsonb_build_object('assigned',v_assigned,'remaining',v_remaining);
end;
$function$;
revoke all on function public.cepi_choice_distribute_unassigned(uuid,text) from public,anon;
grant execute on function public.cepi_choice_distribute_unassigned(uuid,text) to authenticated;

commit;
