-- Permite questões próprias na versão escrita, sem alterar a prova principal.
begin;

create or replace function public.validate_cepi_written_adaptation()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare v_test public.cepi_tests%rowtype; v_item jsonb; v_source text;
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
    v_source=nullif(v_item->>'source_question_id','');
    if jsonb_typeof(v_item)<>'object'
      or length(btrim(coalesce(v_item->>'prompt',''))) not between 3 and 30000
      or coalesce(v_item->>'response_lines','') !~ '^[0-9]{1,2}$'
      or (v_item->>'response_lines')::integer not between 2 and 20
      or coalesce(v_item->>'include_images','') not in ('true','false')
      or (v_source is null and (length(btrim(coalesce(v_item->>'subject',''))) not between 2 and 120 or v_item->>'include_images' <> 'false'))
      or (v_source is not null and (
        v_source !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or not exists(select 1 from public.cepi_test_questions q where q.id=v_source::uuid and q.test_id=new.test_id and q.school_id=new.school_id)
      ))
    then raise exception 'Confira as questões e o espaço de resposta da versão adaptada.'; end if;
  end loop;
  if (select count(distinct value->>'source_question_id') from jsonb_array_elements(new.questions) as x(value) where value->>'source_question_id' is not null)
    <> (select count(*) from jsonb_array_elements(new.questions) as x(value) where value->>'source_question_id' is not null)
  then raise exception 'Uma questão original não pode aparecer duas vezes na versão adaptada.'; end if;
  new.title=btrim(new.title);
  new.updated_at=now();
  return new;
end;
$fn$;

commit;
