begin;

-- A escola organiza os horários internamente. O link depende das turmas, atividades e vagas.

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

commit;
