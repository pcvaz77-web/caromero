-- Distribuição solicitada pela escola, em lotes, respeitando os limites dos
-- links ativos. O fluxo manual de tutoria permanece independente dos limites.
begin;

create or replace function public.cepi_choice_class_stage(p_name text)
returns text language sql immutable set search_path=''
as $function$
  select case
    when coalesce(p_name,'') ~* '^[[:space:]]*[6-9]([^0-9]|$)' then 'fundamental_ii'
    when coalesce(p_name,'') ~* '^[[:space:]]*(ensino m[ée]dio[[:space:]]*)?[1-3]([^0-9]|$)'
      and coalesce(p_name,'') !~* 'fundamental' then 'medio'
    else null end;
$function$;
revoke all on function public.cepi_choice_class_stage(text) from public,anon,authenticated;

create or replace function public.cepi_choice_distribution_slots(p_school_id uuid,p_stage text)
returns table(link_id uuid,tutor_id uuid,class_ids uuid[],capacity integer,occupied integer,tutor_name text)
language sql stable security definer set search_path=''
as $function$
  select l.id,t.id,l.class_ids,
    coalesce((l.tutor_limits->>t.member_id::text)::integer,
      public.cepi_choice_auto_limit(l.school_id,l.class_ids,l.member_ids,l.tutor_limits)),
    (select count(*)::integer from public.cepi_tutor_students a
      join public.students s on s.id=a.student_id and s.school_id=a.school_id
      where a.school_id=l.school_id and a.tutor_id=t.id and a.active
        and s.class_id=any(l.class_ids) and s.enrollment_status='active'),
    t.display_name
  from public.cepi_tutor_choice_links l
  join public.cepi_tutors t on t.school_id=l.school_id and t.active
    and t.tutor_type='internal' and t.member_id=any(l.member_ids)
  join public.school_members m on m.id=t.member_id and m.school_id=t.school_id and m.status='active'
  where l.school_id=p_school_id and l.active and l.deleted_at is null
    and lower(l.label)=case p_stage when 'medio' then 'ensino médio'
      when 'fundamental_ii' then 'ensino fundamental' else '' end;
$function$;
revoke all on function public.cepi_choice_distribution_slots(uuid,text) from public,anon,authenticated;

create or replace function public.cepi_choice_unassigned_preview(p_school_id uuid,p_stage text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_count integer; v_tutors jsonb;
begin
  if p_stage is null or p_stage not in ('medio','fundamental_ii') or not public.is_cepi_manager(p_school_id)
    or not public.cepi_school_enabled(p_school_id) then raise exception 'Sem acesso à distribuição.'; end if;
  select count(*) into v_count from public.students s
  join public.classes c on c.id=s.class_id and c.school_id=s.school_id
  where s.school_id=p_school_id and s.enrollment_status='active' and c.archived_at is null
    and public.cepi_choice_class_stage(c.name)=p_stage
    and not exists(select 1 from public.cepi_tutor_students a
      where a.school_id=p_school_id and a.student_id=s.id and a.active);
  select coalesce(jsonb_agg(jsonb_build_object('id',available.tutor_id,
    'name',available.tutor_name,'free',available.free) order by available.tutor_name),'[]'::jsonb)
    into v_tutors
  from (
    select tutor_id,max(tutor_name) as tutor_name,
      max(greatest(capacity-occupied,0)) as free
    from public.cepi_choice_distribution_slots(p_school_id,p_stage)
    group by tutor_id
    having max(greatest(capacity-occupied,0))>0
  ) available;
  return jsonb_build_object('unassigned',v_count,'tutors',v_tutors);
end;
$function$;
revoke all on function public.cepi_choice_unassigned_preview(uuid,text) from public,anon;
grant execute on function public.cepi_choice_unassigned_preview(uuid,text) to authenticated;

create or replace function public.cepi_choice_distribute_unassigned(p_school_id uuid,p_stage text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_tutor record; v_student record; v_slot record;
  v_assignment uuid; v_assigned integer:=0; v_remaining integer;
begin
  if p_stage is null or p_stage not in ('medio','fundamental_ii') or not public.is_cepi_manager(p_school_id)
    or not public.cepi_school_enabled(p_school_id) then raise exception 'Sem acesso à distribuição.'; end if;

  -- Todos os tutores são bloqueados na mesma ordem. A escolha pública também
  -- bloqueia a linha do tutor antes de conferir a vaga.
  for v_tutor in
    select distinct t.id from public.cepi_tutors t
    join public.cepi_tutor_choice_links l on l.school_id=t.school_id
      and t.member_id=any(l.member_ids) and l.active and l.deleted_at is null
    where t.school_id=p_school_id and t.active and t.tutor_type='internal'
      and lower(l.label)=case p_stage when 'medio' then 'ensino médio' else 'ensino fundamental' end
    order by t.id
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
      and exists(select 1 from public.cepi_tutor_choice_links l
        where l.school_id=p_school_id and l.active and l.deleted_at is null
          and s.class_id=any(l.class_ids)
          and lower(l.label)=case p_stage when 'medio' then 'ensino médio' else 'ensino fundamental' end)
    order by c.name,s.full_name,s.id
  loop
    select slot.link_id,slot.tutor_id into v_slot
    from public.cepi_choice_distribution_slots(p_school_id,p_stage) slot
    where v_student.class_id=any(slot.class_ids) and slot.capacity>slot.occupied
    order by slot.occupied::numeric/nullif(slot.capacity,0),slot.occupied,slot.tutor_name,slot.tutor_id
    limit 1;
    if not found then continue; end if;
    insert into public.cepi_tutor_students(school_id,tutor_id,student_id,assigned_by,choice_link_id)
    values(p_school_id,v_slot.tutor_id,v_student.id,auth.uid(),v_slot.link_id)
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
