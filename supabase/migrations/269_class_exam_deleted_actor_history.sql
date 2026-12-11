-- A deleted Auth account may remain the historical actor of a soft-deleted
-- exam. Preserve deleted_at while the FK clears deleted_by.
begin;
alter table public.class_exams drop constraint class_exam_deleted_pair;
alter table public.class_exams add constraint class_exam_deleted_pair
  check (deleted_at is not null or deleted_by is null);
commit;
