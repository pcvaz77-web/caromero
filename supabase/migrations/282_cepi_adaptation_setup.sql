-- A configuração da adaptação é independente do modelo, do ciclo e dos responsáveis da prova principal.
begin;

create table public.cepi_test_adaptation_setup (
  school_id uuid not null,
  test_id uuid not null,
  student_ids uuid[] not null default '{}'::uuid[],
  teacher_ids uuid[] not null default '{}'::uuid[],
  updated_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (school_id,test_id),
  foreign key (school_id,test_id) references public.cepi_tests(school_id,id) on delete restrict,
  check (cardinality(student_ids) <= 2000),
  check (cardinality(teacher_ids) <= 200)
);

create function public.validate_cepi_test_adaptation_setup()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare v_classes uuid[];
begin
  if tg_op='UPDATE' and (new.school_id is distinct from old.school_id or new.test_id is distinct from old.test_id)
  then raise exception 'A configuração não pode ser transferida para outra prova.'; end if;
  select t.class_ids into v_classes from public.cepi_tests t
  where t.id=new.test_id and t.school_id=new.school_id and t.deleted_at is null;
  if v_classes is null then raise exception 'Prova original não encontrada.'; end if;
  if cardinality(new.student_ids)<>(select count(distinct id) from unnest(new.student_ids) as x(id))
    or exists(select 1 from unnest(new.student_ids) as x(id) where not exists (
      select 1 from public.students s where s.id=x.id and s.school_id=new.school_id
        and s.class_id=any(v_classes) and s.enrollment_status='active'
    )) then raise exception 'Selecione alunos ativos das turmas da prova, sem repetição.'; end if;
  if cardinality(new.teacher_ids)<>(select count(distinct id) from unnest(new.teacher_ids) as x(id))
    or exists(select 1 from unnest(new.teacher_ids) as x(id) where not exists (
      select 1 from public.school_members m where m.user_id=x.id and m.school_id=new.school_id
        and m.status='active' and m.role in ('teacher','coordinator','school_admin')
    )) then raise exception 'Selecione usuários ativos da escola, sem repetição.'; end if;
  if cardinality(new.student_ids)>0 and cardinality(new.teacher_ids)=0
  then raise exception 'Escolha ao menos uma pessoa responsável pelas questões adaptadas.'; end if;
  new.updated_by=auth.uid();
  new.updated_at=now();
  return new;
end;
$fn$;
create trigger validate_cepi_test_adaptation_setup_before
  before insert or update on public.cepi_test_adaptation_setup
  for each row execute function public.validate_cepi_test_adaptation_setup();

alter table public.cepi_test_adaptation_setup enable row level security;
create policy cepi_test_adaptation_setup_read on public.cepi_test_adaptation_setup for select to authenticated
  using (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and auth.uid()=any(teacher_ids)));
create policy cepi_test_adaptation_setup_insert on public.cepi_test_adaptation_setup for insert to authenticated
  with check (public.is_cepi_coordinator(school_id) and updated_by=auth.uid());
create policy cepi_test_adaptation_setup_update on public.cepi_test_adaptation_setup for update to authenticated
  using (public.is_cepi_coordinator(school_id)) with check (public.is_cepi_coordinator(school_id) and updated_by=auth.uid());
revoke all on public.cepi_test_adaptation_setup from public,anon;
grant select,insert,update on public.cepi_test_adaptation_setup to authenticated;
revoke all on function public.validate_cepi_test_adaptation_setup() from public,anon,authenticated;

-- A pessoa escolhida para a adaptação pode editar somente a própria versão; coordenação pode gerenciar todas.
drop policy cepi_written_adaptations_read on public.cepi_written_adaptations;
create policy cepi_written_adaptations_read on public.cepi_written_adaptations for select to authenticated
  using (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and (
    exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))
    or (created_by=auth.uid() and not exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id))
  )));
drop policy cepi_written_adaptations_insert on public.cepi_written_adaptations;
create policy cepi_written_adaptations_insert on public.cepi_written_adaptations for insert to authenticated
  with check (created_by=auth.uid() and (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and
    exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))
  )));
drop policy cepi_written_adaptations_update on public.cepi_written_adaptations;
create policy cepi_written_adaptations_update on public.cepi_written_adaptations for update to authenticated
  using (public.is_cepi_coordinator(school_id) or (created_by=auth.uid() and public.is_cepi_editor(school_id) and
    exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))))
  with check (public.is_cepi_coordinator(school_id) or (created_by=auth.uid() and public.is_cepi_editor(school_id) and
    exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))));

create function public.validate_cepi_written_student_selection()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if new.student_id is not null and exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=new.school_id and s.test_id=new.test_id)
    and not exists(select 1 from public.cepi_test_adaptation_setup s where s.school_id=new.school_id and s.test_id=new.test_id and new.student_id=any(s.student_ids))
  then raise exception 'Este aluno não foi selecionado para a prova adaptada.'; end if;
  return new;
end;
$fn$;
create trigger validate_cepi_written_student_selection_before
  before insert or update on public.cepi_written_adaptations
  for each row execute function public.validate_cepi_written_student_selection();
revoke all on function public.validate_cepi_written_student_selection() from public,anon,authenticated;

commit;
