-- Responsáveis selecionados colaboram na mesma versão adaptada da prova.
begin;

drop policy cepi_written_adaptations_update on public.cepi_written_adaptations;
create policy cepi_written_adaptations_update on public.cepi_written_adaptations
for update to authenticated
using (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and (
  exists (select 1 from public.cepi_test_adaptation_setup s
    where s.school_id=cepi_written_adaptations.school_id
      and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))
  or (created_by=auth.uid() and not exists (select 1 from public.cepi_test_adaptation_setup s
    where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id))
)))
with check (public.is_cepi_coordinator(school_id) or (public.is_cepi_editor(school_id) and (
  exists (select 1 from public.cepi_test_adaptation_setup s
    where s.school_id=cepi_written_adaptations.school_id
      and s.test_id=cepi_written_adaptations.test_id and auth.uid()=any(s.teacher_ids))
  or (created_by=auth.uid() and not exists (select 1 from public.cepi_test_adaptation_setup s
    where s.school_id=cepi_written_adaptations.school_id and s.test_id=cepi_written_adaptations.test_id))
)));

commit;
