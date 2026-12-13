begin;

create table public.platform_school_calendar_revisions (
  id uuid primary key default gen_random_uuid(),
  calendar jsonb not null,
  source_file_name text not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  active boolean not null default true
);
create unique index platform_school_calendar_one_active
  on public.platform_school_calendar_revisions(active) where active;
alter table public.platform_school_calendar_revisions enable row level security;
revoke all on public.platform_school_calendar_revisions from public,anon,authenticated;

create or replace function public.get_platform_school_calendar()
returns jsonb language sql stable security definer set search_path=''
as $function$
  select case when auth.uid() is null then null else (
    select jsonb_build_object('calendar',r.calendar,'source_file_name',r.source_file_name,
      'created_at',r.created_at) from public.platform_school_calendar_revisions r
    where r.active order by r.created_at desc limit 1
  ) end;
$function$;
revoke all on function public.get_platform_school_calendar() from public,anon;
grant execute on function public.get_platform_school_calendar() to authenticated;

create or replace function public.set_platform_school_calendar(p_calendar jsonb,p_source_file_name text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_year integer; v_total integer; v_month_total integer; v_result jsonb;
begin
  if not public.is_platform_owner() then raise exception 'Somente o dono da plataforma pode atualizar o calendário escolar.'; end if;
  if p_calendar is null or pg_column_size(p_calendar)>100000
    or jsonb_typeof(p_calendar)<>'object'
    or jsonb_typeof(p_calendar->'schoolDaysByMonth')<>'array'
    or jsonb_typeof(p_calendar->'underlinedSchoolDays')<>'array'
    or jsonb_typeof(p_calendar->'sourceColors')<>'object'
    or jsonb_typeof(p_calendar->'categories')<>'object'
    or jsonb_typeof(p_calendar->'special')<>'object'
  then raise exception 'Os dados do calendário estão incompletos.'; end if;
  if jsonb_array_length(p_calendar->'schoolDaysByMonth')<>12 then raise exception 'O calendário precisa ter 12 meses.'; end if;
  if coalesce(p_calendar->>'year','') !~ '^20[0-9]{2}$'
    or coalesce(p_calendar->>'totalSchoolDays','') !~ '^[0-9]{1,3}$'
    or coalesce(p_calendar->>'firstSemester','') !~ '^[0-9]{1,3}$'
    or coalesce(p_calendar->>'secondSemester','') !~ '^[0-9]{1,3}$'
  then raise exception 'Ano ou totais inválidos.'; end if;
  v_year:=(p_calendar->>'year')::integer;
  v_total:=(p_calendar->>'totalSchoolDays')::integer;
  if v_year<2020 or v_year>2100 or v_total<100 or v_total>366
    or (p_calendar->>'firstSemester')::integer+(p_calendar->>'secondSemester')::integer<>v_total
    or jsonb_array_length(p_calendar->'underlinedSchoolDays')<>v_total
  then raise exception 'O total de dias letivos não confere.'; end if;
  if exists(select 1 from jsonb_array_elements_text(p_calendar->'schoolDaysByMonth') x(value)
    where value !~ '^[0-9]{1,2}$' or value::integer>31) then raise exception 'Total mensal inválido.'; end if;
  select sum(value::integer) into v_month_total from jsonb_array_elements_text(p_calendar->'schoolDaysByMonth') x(value);
  if v_month_total<>v_total then raise exception 'A soma dos meses não confere.'; end if;
  if exists(select 1 from jsonb_array_elements_text(p_calendar->'underlinedSchoolDays') x(value)
    where value !~ ('^'||v_year::text||'-[0-1][0-9]-[0-3][0-9]$'))
  then raise exception 'Há datas inválidas no calendário.'; end if;
  if exists(select 1 from jsonb_object_keys(p_calendar->'sourceColors') x(value)
    where value !~ ('^'||v_year::text||'-[0-1][0-9]-[0-3][0-9]$'))
  then raise exception 'Há cores associadas a datas inválidas.'; end if;
  if length(btrim(coalesce(p_source_file_name,''))) not between 5 and 180
  then raise exception 'Informe o nome do documento de origem.'; end if;
  perform pg_advisory_xact_lock(2027001);
  update public.platform_school_calendar_revisions set active=false where active;
  insert into public.platform_school_calendar_revisions(calendar,source_file_name,created_by)
  values(p_calendar,btrim(p_source_file_name),auth.uid())
  returning jsonb_build_object('calendar',calendar,'source_file_name',source_file_name,'created_at',created_at) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.set_platform_school_calendar(jsonb,text) from public,anon;
grant execute on function public.set_platform_school_calendar(jsonb,text) to authenticated;

commit;
