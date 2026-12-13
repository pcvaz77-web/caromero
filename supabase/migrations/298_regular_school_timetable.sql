-- Horários de escolas regulares. O CEPI continua com seu fluxo próprio.
begin;

create table if not exists public.regular_school_timetables (
  school_id uuid not null references public.schools(id) on delete restrict,
  school_year integer not null check (school_year between 2020 and 2100),
  configuration jsonb not null default '{"teachers":[],"assignments":[]}'::jsonb,
  schedule jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (school_id, school_year)
);

alter table public.regular_school_timetables enable row level security;
revoke all on public.regular_school_timetables from anon, authenticated;

create or replace function public.regular_timetable_manager(p_school_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not public.cepi_school_enabled(p_school_id)
    and exists (
      select 1 from public.school_members m
      where m.school_id = p_school_id and m.user_id = auth.uid()
        and m.status = 'active'
        and m.role in ('school_admin','coordinator','secretary')
    );
$$;

create or replace function public.regular_timetable_context(p_school_id uuid, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_plan public.regular_school_timetables%rowtype;
begin
  if not public.regular_timetable_manager(p_school_id) then
    raise exception 'Sem acesso aos horários desta escola regular.';
  end if;
  select * into v_plan from public.regular_school_timetables
    where school_id = p_school_id and school_year = p_year;
  return jsonb_build_object(
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'shift',coalesce(c.shift,'Matutino')) order by c.shift,c.name)
      from public.classes c where c.school_id = p_school_id and c.archived_at is null
        and (c.school_year is null or c.school_year = p_year)), '[]'::jsonb),
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',coalesce(nullif(btrim(p.full_name),''),p.email,m.user_id::text),'role',m.role) order by coalesce(nullif(btrim(p.full_name),''),p.email,m.user_id::text))
      from public.school_members m left join public.profiles p on p.id = m.user_id
      where m.school_id = p_school_id and m.status = 'active' and m.role in ('teacher','coordinator','school_admin','secretary')), '[]'::jsonb),
    'configuration', coalesce(v_plan.configuration,'{"teachers":[],"assignments":[]}'::jsonb),
    'schedule', coalesce(v_plan.schedule,'[]'::jsonb),
    'updated_at', v_plan.updated_at
  );
end;
$$;

create or replace function public.regular_timetable_save(p_school_id uuid, p_year integer, p_configuration jsonb, p_schedule jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_teacher uuid; v_class uuid; v_shift text; v_n integer;
declare v_key text; v_expected jsonb := '{}'::jsonb; v_actual jsonb := '{}'::jsonb;
declare v_teacher_totals jsonb := '{}'::jsonb; v_shift_totals jsonb := '{}'::jsonb; v_class_totals jsonb := '{}'::jsonb;
declare v_seen_class text[] := '{}'; v_seen_teacher text[] := '{}'; v_teacher_shifts jsonb;
begin
  if not public.regular_timetable_manager(p_school_id) then raise exception 'Sem permissão para salvar horários.'; end if;
  if p_year not between 2020 and 2100 or jsonb_typeof(p_configuration) <> 'object'
     or jsonb_typeof(p_configuration->'teachers') <> 'array'
     or jsonb_typeof(p_configuration->'assignments') <> 'array'
     or jsonb_typeof(p_schedule) <> 'array' then raise exception 'Dados do horário inválidos.'; end if;
  if jsonb_array_length(p_configuration->'teachers') > 300 or jsonb_array_length(p_configuration->'assignments') > 3000
     or jsonb_array_length(p_schedule) > 10000 then raise exception 'Limite de dados excedido.'; end if;

  for v_row in select value from jsonb_array_elements(p_configuration->'teachers') loop
    v_teacher := (v_row->>'id')::uuid;
    if not exists (select 1 from public.school_members m where m.id=v_teacher and m.school_id=p_school_id and m.status='active') then
      raise exception 'Professor sem vínculo ativo com a escola.';
    end if;
    if jsonb_typeof(v_row->'shifts') <> 'array' or jsonb_array_length(v_row->'shifts') = 0
       or exists (select 1 from jsonb_array_elements_text(v_row->'shifts') s where s not in ('Matutino','Vespertino','Noturno')) then
      raise exception 'Turnos do professor inválidos.';
    end if;
  end loop;

  for v_row in select value from jsonb_array_elements(p_configuration->'assignments') loop
    v_teacher := (v_row->>'teacherId')::uuid; v_class := (v_row->>'classId')::uuid;
    v_n := (v_row->>'lessons')::integer;
    if v_n not between 1 and 25 or length(btrim(v_row->>'subject')) not between 2 and 100 then
      raise exception 'Disciplina ou quantidade de aulas inválida.';
    end if;
    select coalesce(c.shift,'Matutino') into v_shift from public.classes c
      where c.id=v_class and c.school_id=p_school_id and c.archived_at is null
        and (c.school_year is null or c.school_year=p_year);
    if v_shift is null then raise exception 'Turma indisponível nesta escola/ano.'; end if;
    select t.value->'shifts' into v_teacher_shifts from jsonb_array_elements(p_configuration->'teachers') t
      where t.value->>'id'=v_teacher::text limit 1;
    if v_teacher_shifts is null or not v_teacher_shifts ? v_shift then raise exception 'Professor indisponível no turno da turma.'; end if;
    v_key := v_teacher::text||'|'||v_class::text||'|'||btrim(v_row->>'subject');
    v_expected := jsonb_set(v_expected,array[v_key],to_jsonb(coalesce((v_expected->>v_key)::integer,0)+v_n));
    v_teacher_totals := jsonb_set(v_teacher_totals,array[v_teacher::text],to_jsonb(coalesce((v_teacher_totals->>v_teacher::text)::integer,0)+v_n));
    v_shift_totals := jsonb_set(v_shift_totals,array[v_teacher::text||'|'||v_shift],to_jsonb(coalesce((v_shift_totals->>(v_teacher::text||'|'||v_shift))::integer,0)+v_n));
    v_class_totals := jsonb_set(v_class_totals,array[v_class::text],to_jsonb(coalesce((v_class_totals->>v_class::text)::integer,0)+v_n));
  end loop;
  if exists(select 1 from jsonb_each_text(v_teacher_totals) x where x.value::integer>30)
     or exists(select 1 from jsonb_each_text(v_shift_totals) x where x.value::integer>25)
     or exists(select 1 from jsonb_each_text(v_class_totals) x where x.value::integer>25) then
    raise exception 'Carga excede 30 aulas semanais por professor ou 25 por turno/turma.';
  end if;
  for v_row in select value from jsonb_array_elements(p_schedule) loop
    v_teacher := (v_row->>'teacherId')::uuid; v_class := (v_row->>'classId')::uuid;
    if (v_row->>'day')::integer not between 0 and 4 or (v_row->>'period')::integer not between 0 and 4 then
      raise exception 'Dia ou aula fora da grade de 25 posições.';
    end if;
    select coalesce(c.shift,'Matutino') into v_shift from public.classes c where c.id=v_class and c.school_id=p_school_id;
    v_key := v_teacher::text||'|'||v_class::text||'|'||btrim(v_row->>'subject');
    v_actual := jsonb_set(v_actual,array[v_key],to_jsonb(coalesce((v_actual->>v_key)::integer,0)+1));
    if (v_class::text||'|'||(v_row->>'day')||'|'||(v_row->>'period')) = any(v_seen_class)
       or (v_teacher::text||'|'||v_shift||'|'||(v_row->>'day')||'|'||(v_row->>'period')) = any(v_seen_teacher) then
      raise exception 'Há choque de aulas na grade.';
    end if;
    v_seen_class := array_append(v_seen_class,v_class::text||'|'||(v_row->>'day')||'|'||(v_row->>'period'));
    v_seen_teacher := array_append(v_seen_teacher,v_teacher::text||'|'||v_shift||'|'||(v_row->>'day')||'|'||(v_row->>'period'));
  end loop;
  if v_actual <> v_expected then raise exception 'A grade não corresponde às cargas cadastradas.'; end if;
  insert into public.regular_school_timetables(school_id,school_year,configuration,schedule,updated_by)
    values(p_school_id,p_year,p_configuration,p_schedule,auth.uid())
    on conflict(school_id,school_year) do update set configuration=excluded.configuration,
      schedule=excluded.schedule,updated_by=excluded.updated_by,updated_at=now();
end;
$$;

revoke all on function public.regular_timetable_manager(uuid),public.regular_timetable_context(uuid,integer),public.regular_timetable_save(uuid,integer,jsonb,jsonb) from public,anon;
grant execute on function public.regular_timetable_manager(uuid),public.regular_timetable_context(uuid,integer),public.regular_timetable_save(uuid,integer,jsonb,jsonb) to authenticated;
commit;
