-- Historical attribution and purchase records must survive Auth account removal.
-- Keep their rows, but detach the deleted user's id. New references to auth.users
-- must use CASCADE or SET NULL as appropriate; the final guard catches regressions.
begin;

do $migration$
declare
  v record;
  v_actual oid;
  v_delete_action "char";
begin
  for v in
    select * from (values
      ('cepi_exam_headers', 'updated_by', 'cepi_exam_headers_updated_by_fkey'),
      ('cepi_groups', 'created_by', 'cepi_groups_created_by_fkey'),
      ('cepi_question_bank', 'created_by', 'cepi_question_bank_created_by_fkey'),
      ('cepi_test_questions', 'created_by', 'cepi_test_questions_created_by_fkey'),
      ('cepi_test_results', 'reviewed_by', 'cepi_test_results_reviewed_by_fkey'),
      ('cepi_tests', 'created_by', 'cepi_tests_created_by_fkey'),
      ('cepi_tests', 'deleted_by', 'cepi_tests_deleted_by_fkey'),
      ('class_exam_headers', 'updated_by', 'class_exam_headers_updated_by_fkey'),
      ('class_exam_question_bank', 'created_by', 'class_exam_question_bank_created_by_fkey'),
      ('class_exam_results', 'reviewed_by', 'class_exam_results_reviewed_by_fkey'),
      ('class_exams', 'created_by', 'class_exams_created_by_fkey'),
      ('class_exams', 'deleted_by', 'class_exams_deleted_by_fkey'),
      ('platform_in_app_announcements', 'created_by', 'platform_in_app_announcements_created_by_fkey'),
      ('school_quick_filter_favorites', 'updated_by', 'school_quick_filter_favorites_updated_by_fkey'),
      ('school_siap_attendance_settings', 'updated_by', 'school_siap_attendance_settings_updated_by_fkey'),
      ('siap_assistant_access_grants', 'granted_by', 'siap_assistant_access_grants_granted_by_fkey'),
      ('siap_bimester_absences', 'imported_by', 'siap_bimester_absences_imported_by_fkey'),
      ('siap_exam_access_grants', 'granted_by', 'siap_exam_access_grants_granted_by_fkey'),
      ('siap_exam_credits', 'user_id', 'siap_exam_credits_user_id_fkey'),
      ('siap_exam_orders', 'user_id', 'siap_exam_orders_user_id_fkey'),
      ('siap_exam_purchases', 'user_id', 'siap_exam_purchases_user_id_fkey'),
      ('siap_grade_batches', 'imported_by', 'siap_grade_batches_imported_by_fkey'),
      ('siap_school_daily_attendance_current', 'updated_by', 'siap_school_daily_attendance_current_updated_by_fkey'),
      ('siap_school_daily_attendance_history', 'imported_by', 'siap_school_daily_attendance_history_imported_by_fkey')
    ) as expected(table_name, column_name, constraint_name)
  loop
    select c.confrelid, c.confdeltype into v_actual, v_delete_action
    from pg_constraint c
    where c.conrelid = format('public.%I', v.table_name)::regclass
      and c.conname = v.constraint_name
      and c.contype = 'f';

    if v_actual is distinct from 'auth.users'::regclass then
      raise exception 'Unexpected foreign key %.%', v.table_name, v.constraint_name;
    end if;

    execute format('alter table public.%I alter column %I drop not null', v.table_name, v.column_name);
    if v_delete_action = 'n' then
      continue;
    end if;
    execute format('alter table public.%I drop constraint %I', v.table_name, v.constraint_name);
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete set null',
      v.table_name, v.constraint_name, v.column_name
    );
  end loop;

  if exists (
    select 1 from pg_constraint c
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.confdeltype in ('a', 'r')
  ) then
    raise exception 'Auth deletion still has blocking foreign keys';
  end if;
end;
$migration$;

commit;
