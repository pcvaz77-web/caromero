begin;
drop policy if exists cepi_tutor_photo_upload_own on storage.objects;
create policy cepi_tutor_photo_upload_own on storage.objects for insert to authenticated
with check (
  bucket_id='cepi-tutor-photos' and exists (
    select 1 from public.school_members sm
    join public.cepi_tutors t on t.member_id=sm.id and t.school_id=sm.school_id and t.active
    where sm.school_id::text=(storage.foldername(name))[1]
      and sm.id::text=(storage.foldername(name))[2]
      and sm.user_id=auth.uid() and sm.status='active'
  )
);
commit;
