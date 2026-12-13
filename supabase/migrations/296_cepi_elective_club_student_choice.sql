-- Escolha pública de uma eletiva e um clube, sem alterar os vínculos manuais.
begin;

alter table public.cepi_groups add column if not exists choice_mode text not null default 'manual'
  check(choice_mode in ('manual','student'));
alter table public.cepi_groups add column if not exists choice_weekday smallint check(choice_weekday between 1 and 7);
alter table public.cepi_groups add column if not exists choice_start time;
alter table public.cepi_groups add column if not exists choice_end time;
alter table public.cepi_groups drop constraint if exists cepi_group_choice_schedule_valid;
alter table public.cepi_groups add constraint cepi_group_choice_schedule_valid check (
  (choice_weekday is null and choice_start is null and choice_end is null)
  or (choice_weekday is not null and choice_start is not null and choice_end is not null
    and choice_end>choice_start));

create table if not exists public.cepi_group_choice_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  token text not null unique default replace(gen_random_uuid()::text,'-',''),
  stage text not null check(stage in ('fundamental_ii','medio')),
  academic_year integer not null check(academic_year between 2000 and 2100),
  semester smallint not null check(semester in (1,2)),
  class_ids uuid[] not null,
  group_ids uuid[] not null,
  active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create unique index if not exists cepi_group_choice_one_link_idx
  on public.cepi_group_choice_links(school_id,stage,academic_year,semester)
  where deleted_at is null;
create index if not exists cepi_group_choice_school_idx
  on public.cepi_group_choice_links(school_id,created_at desc);
alter table public.cepi_group_choice_links enable row level security;
revoke all on public.cepi_group_choice_links from public,anon,authenticated;

create or replace function public.cepi_group_choice_catalog(p_school_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_classes jsonb;v_groups jsonb;v_links jsonb;
begin
  if not public.is_cepi_coordinator(p_school_id) then raise exception 'Sem permissão.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
    'stage',public.cepi_choice_class_stage(c.name),'students',
    (select count(*) from public.students s where s.school_id=p_school_id
      and s.class_id=c.id and s.enrollment_status='active')) order by c.name),'[]'::jsonb)
    into v_classes from public.classes c
  where c.school_id=p_school_id and c.archived_at is null
    and public.cepi_choice_class_stage(c.name) in ('fundamental_ii','medio');
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'kind',g.kind,
    'year',g.academic_year,'semester',g.semester,'seats',g.seats,'choice_mode',g.choice_mode,
    'weekday',g.choice_weekday,'start',g.choice_start,'end',g.choice_end,
    'occupied',(select count(*) from public.cepi_group_students a
      where a.group_id=g.id and a.ended_at is null),
    'class_ids',(select coalesce(jsonb_agg(gc.class_id),'[]'::jsonb)
      from public.cepi_group_classes gc where gc.group_id=g.id))
    order by g.title),'[]'::jsonb) into v_groups
  from public.cepi_groups g where g.school_id=p_school_id and g.active
    and g.kind in ('eletiva','clube');
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'token',l.token,
    'stage',l.stage,'year',l.academic_year,'semester',l.semester,
    'class_ids',l.class_ids,'group_ids',l.group_ids,'active',l.active)
    order by l.created_at desc),'[]'::jsonb) into v_links
  from public.cepi_group_choice_links l
  where l.school_id=p_school_id and l.deleted_at is null;
  return jsonb_build_object('school',(select s.name from public.schools s where s.id=p_school_id),
    'classes',v_classes,'groups',v_groups,'links',v_links);
end;
$function$;
revoke all on function public.cepi_group_choice_catalog(uuid) from public,anon;
grant execute on function public.cepi_group_choice_catalog(uuid) to authenticated;

create or replace function public.cepi_group_choice_create_link(
  p_school_id uuid,p_stage text,p_year integer,p_semester smallint,
  p_class_ids uuid[],p_group_ids uuid[],p_seats jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_group record;v_link public.cepi_group_choice_links%rowtype;
  v_seats integer;v_occupied integer;
begin
  if not public.is_cepi_coordinator(p_school_id) then raise exception 'Sem permissão.'; end if;
  if p_stage not in ('fundamental_ii','medio') or p_year not between 2000 and 2100
    or p_semester not in (1,2) or cardinality(p_class_ids) not between 1 and 100
    or cardinality(p_group_ids) not between 2 and 100
    or cardinality(p_class_ids)<>(select count(distinct x) from unnest(p_class_ids) x)
    or cardinality(p_group_ids)<>(select count(distinct x) from unnest(p_group_ids) x)
    or p_seats is null or jsonb_typeof(p_seats)<>'object' then
    raise exception 'Selecione etapa, semestre, turmas, eletivas e clubes válidos.';
  end if;
  if (select count(*) from public.classes c where c.school_id=p_school_id and c.id=any(p_class_ids)
      and c.archived_at is null and public.cepi_choice_class_stage(c.name)=p_stage)
    <> cardinality(p_class_ids) then raise exception 'As turmas devem ser da mesma etapa.'; end if;
  if (select count(*) from public.cepi_groups g where g.school_id=p_school_id
      and g.id=any(p_group_ids) and g.active and g.academic_year=p_year
      and g.semester=p_semester and g.choice_mode='student' and g.kind in ('eletiva','clube')
      and g.choice_weekday is not null and g.choice_start is not null and g.choice_end is not null
      and exists(select 1 from public.cepi_group_classes gc where gc.group_id=g.id
        and gc.class_id=any(p_class_ids))) <> cardinality(p_group_ids) then
    raise exception 'Cadastre atividades ativas do mesmo semestre para estas turmas.';
  end if;
  if not exists(select 1 from public.cepi_groups g where g.id=any(p_group_ids) and g.kind='eletiva')
    or not exists(select 1 from public.cepi_groups g where g.id=any(p_group_ids) and g.kind='clube') then
    raise exception 'Selecione ao menos uma eletiva e um clube.';
  end if;
  if exists(select 1 from unnest(p_class_ids) selected(class_id) where
    not exists(select 1 from public.cepi_groups g join public.cepi_group_classes gc on gc.group_id=g.id
      where g.id=any(p_group_ids) and g.kind='eletiva' and gc.class_id=selected.class_id)
    or not exists(select 1 from public.cepi_groups g join public.cepi_group_classes gc on gc.group_id=g.id
      where g.id=any(p_group_ids) and g.kind='clube' and gc.class_id=selected.class_id)) then
    raise exception 'Cada turma precisa ter ao menos uma eletiva e um clube disponíveis.';
  end if;
  if exists(select 1 from unnest(p_class_ids) selected(class_id) where not exists(
    select 1 from public.cepi_groups e
    join public.cepi_group_classes ec on ec.group_id=e.id and ec.class_id=selected.class_id
    join public.cepi_groups c on c.id=any(p_group_ids) and c.kind='clube'
    join public.cepi_group_classes cc on cc.group_id=c.id and cc.class_id=selected.class_id
    where e.id=any(p_group_ids) and e.kind='eletiva'
      and (e.choice_weekday<>c.choice_weekday or e.choice_end<=c.choice_start
        or c.choice_end<=e.choice_start)
  )) then raise exception 'Há turma sem combinação de Eletiva e Clube em horários diferentes.'; end if;
  if exists(select 1 from public.cepi_group_choice_links l where l.school_id=p_school_id
    and l.stage=p_stage and l.academic_year=p_year and l.semester=p_semester
    and l.deleted_at is null) then raise exception 'Já existe um link para esta etapa e semestre.'; end if;
  for v_group in select g.id from public.cepi_groups g where g.id=any(p_group_ids) order by g.id for update loop
    if not (p_seats ? v_group.id::text)
      or (p_seats->>v_group.id::text) !~ '^[1-9][0-9]{0,2}$' then
      raise exception 'Informe de 1 a 999 vagas para cada atividade.';
    end if;
    v_seats:=(p_seats->>v_group.id::text)::integer;
    select count(*) into v_occupied from public.cepi_group_students a
      where a.group_id=v_group.id and a.ended_at is null;
    if v_seats<v_occupied then raise exception 'As vagas não podem ficar abaixo dos participantes atuais.'; end if;
    update public.cepi_groups set seats=v_seats where id=v_group.id;
  end loop;
  insert into public.cepi_group_choice_links(school_id,stage,academic_year,semester,
    class_ids,group_ids,created_by)
  values(p_school_id,p_stage,p_year,p_semester,p_class_ids,p_group_ids,auth.uid())
  returning * into v_link;
  return jsonb_build_object('id',v_link.id,'token',v_link.token);
end;
$function$;
revoke all on function public.cepi_group_choice_create_link(uuid,text,integer,smallint,uuid[],uuid[],jsonb) from public,anon;
grant execute on function public.cepi_group_choice_create_link(uuid,text,integer,smallint,uuid[],uuid[],jsonb) to authenticated;

create or replace function public.cepi_group_choice_link_status(
  p_school_id uuid,p_link_id uuid,p_active boolean,p_delete boolean default false
) returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.is_cepi_coordinator(p_school_id) then raise exception 'Sem permissão.'; end if;
  update public.cepi_group_choice_links set active=case when p_delete then false else p_active end,
    deleted_at=case when p_delete then now() else null end
  where school_id=p_school_id and id=p_link_id and deleted_at is null;
  if not found then raise exception 'Link não encontrado.'; end if;
end;
$function$;
revoke all on function public.cepi_group_choice_link_status(uuid,uuid,boolean,boolean) from public,anon;
grant execute on function public.cepi_group_choice_link_status(uuid,uuid,boolean,boolean) to authenticated;

create or replace function public.cepi_group_choice_link_info(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_link public.cepi_group_choice_links%rowtype;
begin
  select * into v_link from public.cepi_group_choice_links l
  where l.token=p_token and l.active and l.deleted_at is null;
  if not found or not public.cepi_school_enabled(v_link.school_id) then
    return jsonb_build_object('status','closed'); end if;
  return jsonb_build_object('status','open','school',
    (select s.name from public.schools s where s.id=v_link.school_id),
    'stage',v_link.stage,'year',v_link.academic_year,'semester',v_link.semester,
    'classes',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name)
      order by c.name),'[]'::jsonb) from public.classes c
      where c.school_id=v_link.school_id and c.id=any(v_link.class_ids)
        and c.archived_at is null));
end;
$function$;
revoke all on function public.cepi_group_choice_link_info(text) from public;
grant execute on function public.cepi_group_choice_link_info(text) to anon,authenticated;

create or replace function public.cepi_group_choice_student_id(
  p_token text,p_class_id uuid,p_name text
) returns uuid language plpgsql stable security definer set search_path=''
as $function$
declare v_school uuid;v_id uuid;v_count integer;
begin
  if length(btrim(coalesce(p_name,''))) not between 5 and 160 then return null; end if;
  select l.school_id into v_school from public.cepi_group_choice_links l
  where l.token=p_token and l.active and l.deleted_at is null
    and p_class_id=any(l.class_ids);
  if v_school is null or not public.cepi_school_enabled(v_school) then return null; end if;
  select count(*),(array_agg(s.id))[1] into v_count,v_id from public.students s
  where s.school_id=v_school and s.class_id=p_class_id and s.enrollment_status='active'
    and public.cepi_choice_name_key(s.full_name)=public.cepi_choice_name_key(p_name);
  if v_count<>1 then return null; end if;
  return v_id;
end;
$function$;
revoke all on function public.cepi_group_choice_student_id(text,uuid,text) from public,anon,authenticated;

create or replace function public.cepi_group_choice_verify(p_token text,p_class_id uuid,p_name text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_student uuid;v_link public.cepi_group_choice_links%rowtype;
  v_options jsonb;v_current jsonb;
begin
  v_student:=public.cepi_group_choice_student_id(p_token,p_class_id,p_name);
  if v_student is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_group_choice_links l where l.token=p_token and l.active and l.deleted_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'kind',g.kind,
    'proposal',left(coalesce(g.proposal,''),350),'seats',g.seats,
    'weekday',g.choice_weekday,'start',g.choice_start,'end',g.choice_end,
    'occupied',(select count(*) from public.cepi_group_students a where a.group_id=g.id and a.ended_at is null),
    'full',(select count(*) from public.cepi_group_students a where a.group_id=g.id and a.ended_at is null)>=g.seats)
    order by g.kind,g.title),'[]'::jsonb) into v_options
  from public.cepi_groups g where g.school_id=v_link.school_id and g.id=any(v_link.group_ids)
    and g.active and g.choice_mode='student' and g.academic_year=v_link.academic_year and g.semester=v_link.semester
    and exists(select 1 from public.cepi_group_classes gc where gc.group_id=g.id and gc.class_id=p_class_id);
  select coalesce(jsonb_object_agg(chosen.kind,jsonb_build_object('id',chosen.id,'title',chosen.title,
    'weekday',chosen.choice_weekday,'start',chosen.choice_start,'end',chosen.choice_end)),
    '{}'::jsonb) into v_current from (
    select distinct on (g.kind) g.kind,g.id,g.title,g.choice_weekday,g.choice_start,g.choice_end
    from public.cepi_group_students a join public.cepi_groups g on g.id=a.group_id
    where a.school_id=v_link.school_id and a.student_id=v_student and a.ended_at is null
      and g.kind in ('eletiva','clube') and g.academic_year=v_link.academic_year
      and g.semester=v_link.semester order by g.kind,a.joined_at
  ) chosen;
  return jsonb_build_object('status','ready','options',v_options,'current',v_current);
end;
$function$;
revoke all on function public.cepi_group_choice_verify(text,uuid,text) from public;
grant execute on function public.cepi_group_choice_verify(text,uuid,text) to anon,authenticated;

create or replace function public.cepi_group_choice_submit(
  p_token text,p_class_id uuid,p_name text,p_elective_id uuid,p_club_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_student uuid;v_link public.cepi_group_choice_links%rowtype;
  v_group record;v_existing uuid;v_count integer;v_current jsonb;
begin
  v_student:=public.cepi_group_choice_student_id(p_token,p_class_id,p_name);
  if v_student is null or p_elective_id is null or p_club_id is null then
    return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_group_choice_links l where l.token=p_token
    and l.active and l.deleted_at is null for share;
  if not found then return jsonb_build_object('status','closed'); end if;
  perform 1 from public.students s where s.id=v_student and s.school_id=v_link.school_id for update;
  -- A mesma ordem de bloqueio em todas as confirmações evita disputas de vaga.
  for v_group in
    select g.id,g.kind,g.seats from public.cepi_groups g
    where g.school_id=v_link.school_id and g.id in (p_elective_id,p_club_id)
    order by g.id for update
  loop
    if not ((v_group.id=p_elective_id and v_group.kind='eletiva')
      or (v_group.id=p_club_id and v_group.kind='clube')) then
      return jsonb_build_object('status','unavailable'); end if;
    if v_group.seats is null or not exists(select 1 from public.cepi_group_classes gc
      where gc.group_id=v_group.id and gc.class_id=p_class_id) then
      return jsonb_build_object('status','unavailable'); end if;
  end loop;
  if not exists(select 1 from public.cepi_groups g where g.id=p_elective_id and g.kind='eletiva'
    and g.school_id=v_link.school_id and g.active and g.id=any(v_link.group_ids)
    and g.academic_year=v_link.academic_year and g.semester=v_link.semester)
    or not exists(select 1 from public.cepi_groups g where g.id=p_club_id and g.kind='clube'
    and g.school_id=v_link.school_id and g.active and g.id=any(v_link.group_ids)
    and g.academic_year=v_link.academic_year and g.semester=v_link.semester)
    or exists(select 1 from public.cepi_groups g where g.id in(p_elective_id,p_club_id)
      and g.choice_mode<>'student') then
    return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.cepi_groups e cross join public.cepi_groups c
    where e.id=p_elective_id and c.id=p_club_id
      and e.choice_weekday=c.choice_weekday
      and e.choice_start<c.choice_end and c.choice_start<e.choice_end) then
    return jsonb_build_object('status','schedule_conflict');
  end if;
  for v_group in select g.id,g.kind,g.seats,g.title from public.cepi_groups g
    where g.id in(p_elective_id,p_club_id) order by g.id loop
    select a.group_id into v_existing from public.cepi_group_students a
    join public.cepi_groups prior on prior.id=a.group_id
    where a.school_id=v_link.school_id and a.student_id=v_student and a.ended_at is null
      and prior.kind=v_group.kind and prior.academic_year=v_link.academic_year
      and prior.semester=v_link.semester limit 1;
    if v_existing is not null and v_existing<>v_group.id then
      return jsonb_build_object('status','already_chosen','kind',v_group.kind); end if;
    if v_existing is null then
      select count(*) into v_count from public.cepi_group_students a
      where a.group_id=v_group.id and a.ended_at is null;
      if v_count>=v_group.seats then
        return jsonb_build_object('status','full','kind',v_group.kind); end if;
    end if;
    v_existing:=null;
  end loop;
  -- As duas escolhas são gravadas na mesma transação; uma falha desfaz ambas.
  insert into public.cepi_group_students(school_id,group_id,student_id)
  select v_link.school_id,selected.id,v_student from (values(p_elective_id),(p_club_id)) selected(id)
  where not exists(select 1 from public.cepi_group_students a
    where a.group_id=selected.id and a.student_id=v_student and a.ended_at is null);
  get diagnostics v_count=row_count;
  if v_count=0 then return jsonb_build_object('status','already_chosen'); end if;
  select jsonb_object_agg(g.kind,jsonb_build_object('id',g.id,'title',g.title)) into v_current
  from public.cepi_groups g where g.id in(p_elective_id,p_club_id);
  return jsonb_build_object('status','chosen','choices',v_current,'school',
    (select s.name from public.schools s where s.id=v_link.school_id),
    'chosen_at',now());
exception when unique_violation then
  return jsonb_build_object('status','already_chosen');
end;
$function$;
revoke all on function public.cepi_group_choice_submit(text,uuid,text,uuid,uuid) from public;
grant execute on function public.cepi_group_choice_submit(text,uuid,text,uuid,uuid) to anon,authenticated;

commit;
