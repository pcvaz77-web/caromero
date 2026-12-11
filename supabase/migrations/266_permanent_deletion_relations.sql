-- A confirmed delete must remove data owned by the deleted school, class,
-- student, exam or CEPi group. Group leadership is different: the group
-- survives a student's deletion, so its leader references become NULL.
-- Authorization and confirmation remain in the existing RPCs and UI.
begin;

-- Activity is an audit trail. Detach its student id instead of racing with
-- the class-id SET NULL action during a class/student cascade.
do $activity$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.student_activity'::regclass
      and conname = 'student_activity_student_id_fkey'
      and confdeltype <> 'n'
  ) then
    alter table public.student_activity
      drop constraint student_activity_student_id_fkey;
    alter table public.student_activity
      add constraint student_activity_student_id_fkey
      foreign key (student_id) references public.students(id)
      on delete set null deferrable initially deferred;
  end if;
end;
$activity$;

create or replace function public.log_student_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_student_id uuid;
  v_class_id uuid;
  v_label text;
begin
  v_student_id := coalesce(new.id, old.id);
  v_class_id := coalesce(new.class_id, old.class_id);
  v_label := case when tg_op = 'INSERT' then 'Aluno cadastrado'
                  when tg_op = 'DELETE' then 'Aluno excluído'
                  else 'Dados do aluno atualizados' end;
  insert into public.student_activity(student_id,class_id,action,summary,actor_id,metadata)
  values (
    case when tg_op = 'DELETE' then null else v_student_id end,
    case when tg_op = 'DELETE' then null else v_class_id end,
    lower(tg_op), v_label, auth.uid(),
    jsonb_build_object('student_id',v_student_id,'class_id',v_class_id)
  );
  return coalesce(new,old);
end;
$function$;

do $migration$
declare
  v record;
  v_definition text;
  v_action text;
begin
  for v in
    select c.oid, c.conrelid, c.confrelid, c.conname,
           c.conrelid::regclass::text as child_table,
           c.confrelid::regclass::text as parent_table
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid in (
        'public.schools'::regclass,
        'public.classes'::regclass,
        'public.students'::regclass,
        'public.cepi_groups'::regclass,
        'public.cepi_tests'::regclass,
        'public.class_exams'::regclass
      )
      and c.confdeltype in ('a', 'r')
    order by c.confrelid::regclass::text, c.conrelid::regclass::text, c.conname
  loop
    if v.confrelid = 'public.students'::regclass
       and v.conrelid = 'public.cepi_groups'::regclass then
      v_action := 'SET NULL';
    else
      v_action := 'CASCADE';
    end if;

    v_definition := pg_get_constraintdef(v.oid);
    if v_definition ~ ' ON DELETE (RESTRICT|NO ACTION)' then
      v_definition := regexp_replace(v_definition,
        ' ON DELETE (RESTRICT|NO ACTION)', ' ON DELETE ' || v_action);
    else
      v_definition := v_definition || ' ON DELETE ' || v_action;
    end if;

    execute format('alter table %s drop constraint %I', v.child_table, v.conname);
    execute format('alter table %s add constraint %I %s',
      v.child_table, v.conname, v_definition);
  end loop;

  if exists (
    select 1 from pg_constraint c
    where c.contype = 'f'
      and c.confrelid in (
        'public.schools'::regclass,
        'public.classes'::regclass,
        'public.students'::regclass,
        'public.cepi_groups'::regclass,
        'public.cepi_tests'::regclass,
        'public.class_exams'::regclass
      )
      and c.confdeltype in ('a', 'r')
  ) then
    raise exception 'Permanent deletion still has blocking foreign keys';
  end if;
end;
$migration$;

commit;
