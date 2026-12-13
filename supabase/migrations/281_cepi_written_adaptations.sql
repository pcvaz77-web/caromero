-- Versões escritas de provas do Meu CEPI. Não alteram gabaritos nem cartões da prova original.
begin;

create table public.cepi_written_adaptations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  test_id uuid not null,
  student_id uuid,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  instructions text not null default '' check (char_length(instructions) <= 1500),
  font_size smallint not null default 14 check (font_size between 12 and 20),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 99),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (school_id,test_id) references public.cepi_tests(school_id,id) on delete restrict,
  foreign key (student_id) references public.students(id) on delete restrict
);
create index cepi_written_adaptations_test_idx on public.cepi_written_adaptations(school_id,test_id,created_at desc);

create function public.validate_cepi_written_adaptation()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare v_test public.cepi_tests%rowtype; v_item jsonb;
begin
  select * into v_test from public.cepi_tests where id = new.test_id and school_id = new.school_id;
  if not found or v_test.deleted_at is not null then raise exception 'Prova original não encontrada ou excluída.'; end if;
  if tg_op = 'UPDATE' and (new.school_id is distinct from old.school_id or new.test_id is distinct from old.test_id or new.created_by is distinct from old.created_by)
  then raise exception 'Não é possível transferir a versão adaptada para outra prova ou escola.'; end if;
  if new.student_id is not null and not exists (
    select 1 from public.students s where s.id=new.student_id and s.school_id=new.school_id
      and s.class_id=any(v_test.class_ids) and s.enrollment_status='active'
  ) then raise exception 'Escolha um aluno ativo de uma turma vinculada à prova.'; end if;
  for v_item in select value from jsonb_array_elements(new.questions) as x(value) loop
    if jsonb_typeof(v_item)<>'object'
      or coalesce(v_item->>'source_question_id','') !~ '^[0-9a-f-]{36}$'
      or not exists(select 1 from public.cepi_test_questions q where q.id=(v_item->>'source_question_id')::uuid and q.test_id=new.test_id and q.school_id=new.school_id)
      or length(btrim(coalesce(v_item->>'prompt',''))) not between 3 and 30000
      or coalesce(v_item->>'response_lines','') !~ '^[0-9]{1,2}$'
      or (v_item->>'response_lines')::integer not between 2 and 20
      or coalesce(v_item->>'include_images','') not in ('true','false')
    then raise exception 'Confira as questões e o espaço de resposta da versão adaptada.'; end if;
  end loop;
  if (select count(distinct value->>'source_question_id') from jsonb_array_elements(new.questions) as x(value)) <> jsonb_array_length(new.questions)
  then raise exception 'Uma questão original não pode aparecer duas vezes na versão adaptada.'; end if;
  new.title=btrim(new.title);
  new.updated_at=now();
  return new;
end;
$fn$;
create trigger validate_cepi_written_adaptation_before
  before insert or update on public.cepi_written_adaptations
  for each row execute function public.validate_cepi_written_adaptation();

alter table public.cepi_written_adaptations enable row level security;
create policy cepi_written_adaptations_read on public.cepi_written_adaptations for select to authenticated
  using (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and exists (
    select 1 from public.cepi_tests t where t.id=test_id and t.school_id=school_id and auth.uid()=any(t.assigned_teacher_ids)
  )));
create policy cepi_written_adaptations_insert on public.cepi_written_adaptations for insert to authenticated
  with check (created_by=auth.uid() and (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and exists (
    select 1 from public.cepi_tests t where t.id=test_id and t.school_id=school_id and auth.uid()=any(t.assigned_teacher_ids)
  ))));
create policy cepi_written_adaptations_update on public.cepi_written_adaptations for update to authenticated
  using (public.is_cepi_coordinator(school_id) or (created_by=auth.uid() and public.is_cepi_editor(school_id) and exists (
    select 1 from public.cepi_tests t where t.id=test_id and t.school_id=school_id and auth.uid()=any(t.assigned_teacher_ids)
  )))
  with check (public.is_cepi_coordinator(school_id) or (created_by=auth.uid() and public.is_cepi_editor(school_id) and exists (
    select 1 from public.cepi_tests t where t.id=test_id and t.school_id=school_id and auth.uid()=any(t.assigned_teacher_ids)
  )));
revoke all on public.cepi_written_adaptations from public,anon;
grant select,insert,update on public.cepi_written_adaptations to authenticated;
revoke all on function public.validate_cepi_written_adaptation() from public,anon,authenticated;

commit;
