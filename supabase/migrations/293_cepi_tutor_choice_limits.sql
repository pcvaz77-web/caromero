-- Vagas por pessoa em cada link: sugestão automática, ajuste pela escola e
-- conferência atômica quando o aluno confirma a escolha.
begin;

alter table public.cepi_tutor_choice_links
  add column if not exists tutor_limits jsonb not null default '{}'::jsonb;

create or replace function public.cepi_choice_auto_limit(
  p_school_id uuid, p_class_ids uuid[], p_member_ids uuid[], p_limits jsonb
) returns integer language sql stable security definer set search_path = ''
as $function$
  select case when tutors.automatic > 0 then greatest(1,
    ceil(greatest(students.total-tutors.custom_total,0)::numeric / tutors.automatic)::integer)
    else 0 end
  from (
    select count(*)::integer as total from public.students s
    join public.classes c on c.id = s.class_id and c.school_id = s.school_id
    where s.school_id = p_school_id and s.class_id = any(p_class_ids)
      and s.enrollment_status = 'active' and c.archived_at is null
  ) students
  cross join (
    select count(*) filter (where not (coalesce(p_limits,'{}'::jsonb) ? eligible.member_id::text))::integer as automatic,
      coalesce(sum((p_limits->>eligible.member_id::text)::integer)
        filter (where coalesce(p_limits,'{}'::jsonb) ? eligible.member_id::text),0)::integer as custom_total
    from (
      select distinct t.member_id from public.cepi_tutors t
      join public.school_members m on m.id = t.member_id and m.school_id = t.school_id
      where t.school_id = p_school_id and t.active and t.tutor_type = 'internal'
        and m.status = 'active' and t.member_id = any(p_member_ids)
    ) eligible
  ) tutors;
$function$;
revoke all on function public.cepi_choice_auto_limit(uuid,uuid[],uuid[],jsonb) from public,anon,authenticated;

create or replace function public.cepi_choice_capacity_preview(
  p_school_id uuid, p_class_ids uuid[], p_member_ids uuid[], p_limits jsonb
) returns integer language plpgsql stable security definer set search_path = ''
as $function$
declare v_students integer; v_people integer; v_custom_count integer; v_custom_total integer;
begin
  if not public.is_cepi_manager(p_school_id) then raise exception 'Sem permissão.'; end if;
  select count(*) into v_students from public.students s
  join public.classes c on c.id=s.class_id and c.school_id=s.school_id
  where s.school_id=p_school_id and s.class_id=any(p_class_ids)
    and s.enrollment_status='active' and c.archived_at is null;
  select count(*) into v_people from public.school_members m
  where m.school_id=p_school_id and m.status='active' and m.id=any(p_member_ids);
  select count(*)::integer,coalesce(sum((p_limits->>m.id::text)::integer),0)::integer
    into v_custom_count,v_custom_total
  from public.school_members m
  where m.school_id=p_school_id and m.status='active' and m.id=any(p_member_ids)
    and coalesce(p_limits,'{}'::jsonb) ? m.id::text;
  return case when v_people>v_custom_count then greatest(1,
    ceil(greatest(v_students-v_custom_total,0)::numeric/(v_people-v_custom_count))::integer)
    else 0 end;
end;
$function$;
revoke all on function public.cepi_choice_capacity_preview(uuid,uuid[],uuid[],jsonb) from public,anon;
grant execute on function public.cepi_choice_capacity_preview(uuid,uuid[],uuid[],jsonb) to authenticated;

create or replace function public.cepi_choice_validate_limits(
  p_member_ids uuid[], p_limits jsonb
) returns void language plpgsql set search_path = ''
as $function$
begin
  if p_limits is null or jsonb_typeof(p_limits) <> 'object' then
    raise exception 'Informe um limite para cada tutor do link.';
  end if;
  if exists (
      select 1 from jsonb_each(p_limits) item
      where item.key <> all(array(select x::text from unnest(p_member_ids) x))
        or jsonb_typeof(item.value) <> 'number'
        or item.value::text !~ '^[1-9][0-9]{0,3}$'
    ) then
    raise exception 'Informe limites de 1 a 9999 apenas para tutores do link.';
  end if;
end;
$function$;
revoke all on function public.cepi_choice_validate_limits(uuid[],jsonb) from public,anon,authenticated;

create or replace function public.create_cepi_tutor_choice_link_with_limits(
  p_school_id uuid, p_label text, p_class_ids uuid[], p_member_ids uuid[], p_limits jsonb
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_created jsonb;
begin
  perform public.cepi_choice_validate_limits(p_member_ids,p_limits);
  v_created := public.create_cepi_tutor_choice_link(p_school_id,p_label,p_class_ids,p_member_ids);
  update public.cepi_tutor_choice_links set tutor_limits=p_limits
  where id=(v_created->>'id')::uuid and school_id=p_school_id;
  return v_created;
end;
$function$;
revoke all on function public.create_cepi_tutor_choice_link_with_limits(uuid,text,uuid[],uuid[],jsonb) from public,anon;
grant execute on function public.create_cepi_tutor_choice_link_with_limits(uuid,text,uuid[],uuid[],jsonb) to authenticated;

create or replace function public.set_cepi_tutor_choice_limits(
  p_school_id uuid, p_link_id uuid, p_limits jsonb
) returns void language plpgsql security definer set search_path = ''
as $function$
declare v_link public.cepi_tutor_choice_links%rowtype;
begin
  if not public.is_cepi_manager(p_school_id) then raise exception 'Sem permissão.'; end if;
  select * into v_link from public.cepi_tutor_choice_links
  where id=p_link_id and school_id=p_school_id and deleted_at is null for update;
  if not found then raise exception 'Link não encontrado.'; end if;
  perform public.cepi_choice_validate_limits(v_link.member_ids,p_limits);
  update public.cepi_tutor_choice_links set tutor_limits=p_limits where id=v_link.id;
end;
$function$;
revoke all on function public.set_cepi_tutor_choice_limits(uuid,uuid,jsonb) from public,anon;
grant execute on function public.set_cepi_tutor_choice_limits(uuid,uuid,jsonb) to authenticated;

create or replace function public.list_cepi_tutor_choice_links(p_school_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $function$
  select case when public.is_cepi_manager(p_school_id) then
    coalesce(jsonb_agg(jsonb_build_object('id',l.id,'token',l.token,'label',l.label,
      'class_ids',l.class_ids,'member_ids',l.member_ids,'active',l.active,
      'created_at',l.created_at,'tutor_limits',l.tutor_limits,
      'suggested_limit',public.cepi_choice_auto_limit(l.school_id,l.class_ids,l.member_ids,l.tutor_limits))
      order by l.created_at desc),'[]'::jsonb)
    else '[]'::jsonb end
  from public.cepi_tutor_choice_links l
  where l.school_id=p_school_id and l.deleted_at is null;
$function$;

create or replace function public.cepi_choice_verify(p_token text,p_class_id uuid,p_name text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_student_id uuid; v_link public.cepi_tutor_choice_links%rowtype;
  v_tutors jsonb; v_auto integer;
begin
  v_student_id:=public.cepi_choice_student_id(p_token,p_class_id,p_name);
  if v_student_id is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_tutor_choice_links
  where token=p_token and active and deleted_at is null;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.cepi_tutor_students a
    where a.school_id=v_link.school_id and a.student_id=v_student_id and a.active) then
    return jsonb_build_object('status','already_chosen');
  end if;
  v_auto:=public.cepi_choice_auto_limit(v_link.school_id,v_link.class_ids,v_link.member_ids,v_link.tutor_limits);
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'name',t.display_name,
    'photo_path',coalesce(p.avatar_path,t.photo_path),
    'photo_bucket',case when p.avatar_path is not null then 'profile-photos' else 'cepi-tutor-photos' end,
    'full',occupied.total >= coalesce((v_link.tutor_limits->>t.member_id::text)::integer,v_auto)
  ) order by t.display_name),'[]'::jsonb) into v_tutors
  from public.cepi_tutors t
  join public.school_members m on m.id=t.member_id and m.school_id=t.school_id
  left join public.profiles p on p.id=m.user_id
  cross join lateral (
    select count(*)::integer as total from public.cepi_tutor_students a
    join public.students s on s.id=a.student_id and s.school_id=a.school_id
    where a.school_id=v_link.school_id and a.tutor_id=t.id and a.active
      and s.class_id=any(v_link.class_ids) and s.enrollment_status='active'
  ) occupied
  where t.school_id=v_link.school_id and t.active and t.tutor_type='internal'
    and t.member_id=any(v_link.member_ids) and m.status='active';
  return jsonb_build_object('status','ready','tutors',v_tutors);
end;
$function$;

create or replace function public.cepi_choice_submit(p_token text,p_class_id uuid,p_name text,p_tutor_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_student_id uuid; v_link public.cepi_tutor_choice_links%rowtype;
  v_tutor_member_id uuid; v_auto integer; v_limit integer; v_count integer;
  v_assignment_id uuid; v_assigned_at timestamptz; v_receipt jsonb;
begin
  v_student_id:=public.cepi_choice_student_id(p_token,p_class_id,p_name);
  if v_student_id is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_tutor_choice_links
  where token=p_token and active and deleted_at is null for share;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  -- O bloqueio do tutor serializa escolhas simultâneas, inclusive por links
  -- diferentes que mostram a mesma pessoa.
  select t.member_id into v_tutor_member_id from public.cepi_tutors t
  join public.school_members m on m.id=t.member_id and m.school_id=t.school_id
  where t.id=p_tutor_id and t.school_id=v_link.school_id and t.active
    and t.tutor_type='internal' and t.member_id=any(v_link.member_ids)
    and m.status='active' for update of t;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.cepi_tutor_students a
    where a.school_id=v_link.school_id and a.student_id=v_student_id and a.active) then
    return jsonb_build_object('status','already_chosen');
  end if;
  v_auto:=public.cepi_choice_auto_limit(v_link.school_id,v_link.class_ids,v_link.member_ids,v_link.tutor_limits);
  v_limit:=coalesce((v_link.tutor_limits->>v_tutor_member_id::text)::integer,v_auto);
  select count(*) into v_count from public.cepi_tutor_students a
  join public.students s on s.id=a.student_id and s.school_id=a.school_id
  where a.school_id=v_link.school_id and a.tutor_id=p_tutor_id and a.active
    and s.class_id=any(v_link.class_ids) and s.enrollment_status='active';
  if v_count>=v_limit then return jsonb_build_object('status','full'); end if;
  insert into public.cepi_tutor_students(school_id,tutor_id,student_id,assigned_by,choice_link_id)
  values(v_link.school_id,p_tutor_id,v_student_id,null,v_link.id)
  returning id,assigned_at into v_assignment_id,v_assigned_at;
  select jsonb_build_object(
    'id',v_assignment_id,'chosen_at',v_assigned_at,
    'school',sc.name,'student',s.full_name,'class',c.name,
    'tutor',t.display_name,
    'photo_path',coalesce(p.avatar_path,t.photo_path),
    'photo_bucket',case when p.avatar_path is not null then 'profile-photos' else 'cepi-tutor-photos' end
  ) into v_receipt
  from public.students s
  join public.classes c on c.id=s.class_id and c.school_id=s.school_id
  join public.schools sc on sc.id=s.school_id
  join public.cepi_tutors t on t.id=p_tutor_id and t.school_id=s.school_id
  left join public.school_members m on m.id=t.member_id
  left join public.profiles p on p.id=m.user_id
  where s.id=v_student_id and s.school_id=v_link.school_id;
  return jsonb_build_object('status','chosen','receipt',v_receipt);
exception when unique_violation then
  return jsonb_build_object('status','already_chosen');
end;
$function$;

commit;
