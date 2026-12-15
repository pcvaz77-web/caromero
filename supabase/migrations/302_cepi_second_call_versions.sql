begin;

-- Each printed second-call order is immutable. Older cards keep their own key.
create table public.cepi_second_call_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  test_id uuid not null,
  version_number integer not null check (version_number > 0),
  question_order uuid[] not null,
  answer_key text[] not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (school_id,test_id) references public.cepi_tests(school_id,id) on delete restrict,
  unique (test_id,version_number),
  unique (school_id,test_id,id)
);
create index cepi_second_call_versions_test_idx on public.cepi_second_call_versions(school_id,test_id,version_number desc);
alter table public.cepi_second_call_versions enable row level security;
create policy cepi_second_call_versions_read on public.cepi_second_call_versions
  for select to authenticated using (public.is_cepi_coordinator(school_id) or public.is_cepi_test_assigned(school_id,test_id));
grant select on public.cepi_second_call_versions to authenticated;
grant all on public.cepi_second_call_versions to service_role;

alter table public.cepi_test_results
  add column second_call_version_id uuid,
  add constraint cepi_results_second_call_version_fk foreign key (school_id,test_id,second_call_version_id)
    references public.cepi_second_call_versions(school_id,test_id,id) on delete restrict,
  add constraint cepi_results_second_call_number check (second_call_version_id is null or call_number=2);

create function public.create_cepi_second_call_version(
  p_school_id uuid, p_test_id uuid, p_question_order uuid[]
) returns public.cepi_second_call_versions
language plpgsql security definer set search_path = '' as $fn$
declare
  v_test public.cepi_tests%rowtype;
  v_ids uuid[];
  v_subjects text[];
  v_answers text[] := '{}'::text[];
  v_question public.cepi_test_questions%rowtype;
  v_number integer;
  v_result public.cepi_second_call_versions%rowtype;
begin
  if auth.uid() is null or not public.is_cepi_coordinator(p_school_id) then
    raise exception 'Sem permissão para gerar a segunda chamada.';
  end if;
  select * into v_test from public.cepi_tests
    where id=p_test_id and school_id=p_school_id and deleted_at is null
      and status in ('ready','applied') for update;
  if not found then raise exception 'Prova indisponível para segunda chamada.'; end if;
  select array_agg(id order by number),array_agg(subject order by number)
    into v_ids,v_subjects from public.cepi_test_questions
    where school_id=p_school_id and test_id=p_test_id;
  if cardinality(v_ids) is distinct from v_test.question_count
    or cardinality(p_question_order) is distinct from v_test.question_count
    or (select count(distinct id) from unnest(p_question_order) as x(id)) <> v_test.question_count then
    raise exception 'A segunda chamada deve conter todas as questões uma única vez.';
  end if;
  for v_number in 1..v_test.question_count loop
    select * into v_question from public.cepi_test_questions
      where school_id=p_school_id and test_id=p_test_id and id=p_question_order[v_number];
    if not found or v_question.subject is distinct from v_subjects[v_number] then
      raise exception 'As questões devem permanecer dentro da disciplina original.';
    end if;
    v_answers := array_append(v_answers,v_question.correct_answer);
  end loop;
  insert into public.cepi_second_call_versions(school_id,test_id,version_number,question_order,answer_key)
    values(p_school_id,p_test_id,
      1+(select count(*) from public.cepi_second_call_versions where school_id=p_school_id and test_id=p_test_id),
      p_question_order,v_answers)
    returning * into v_result;
  return v_result;
end;
$fn$;
revoke all on function public.create_cepi_second_call_version(uuid,uuid,uuid[]) from public,anon;
grant execute on function public.create_cepi_second_call_version(uuid,uuid,uuid[]) to authenticated;

commit;
