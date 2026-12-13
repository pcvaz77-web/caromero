-- A quantidade de questões da versão escrita independe da prova principal e da disciplina.
begin;

alter table public.cepi_written_adaptations
  drop constraint cepi_written_adaptations_questions_check;
alter table public.cepi_written_adaptations
  add constraint cepi_written_adaptations_questions_check
  check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 300);

commit;
