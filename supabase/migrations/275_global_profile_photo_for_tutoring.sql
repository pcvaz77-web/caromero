begin;

alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add constraint profiles_avatar_path_own_user
  check (avatar_path is null or split_part(avatar_path,'/',1)=id::text);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('profile-photos','profile-photos',true,2097152,array['image/jpeg'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

create policy profile_photos_insert_own on storage.objects for insert to authenticated
with check (bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy profile_photos_delete_own on storage.objects for delete to authenticated
using (bucket_id='profile-photos' and (storage.foldername(name))[1]=auth.uid()::text);

create or replace function public.cepi_choice_verify(p_token text,p_class_id uuid,p_name text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_student_id uuid; v_link public.cepi_tutor_choice_links%rowtype; v_tutors jsonb;
begin
  v_student_id:=public.cepi_choice_student_id(p_token,p_class_id,p_name);
  if v_student_id is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_tutor_choice_links where token=p_token and active;
  if exists(select 1 from public.cepi_tutor_students a where a.school_id=v_link.school_id and a.student_id=v_student_id and a.active) then
    return jsonb_build_object('status','already_chosen');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'name',t.display_name,
    'photo_path',coalesce(p.avatar_path,t.photo_path),
    'photo_bucket',case when p.avatar_path is not null then 'profile-photos' else 'cepi-tutor-photos' end
  ) order by t.display_name),'[]'::jsonb) into v_tutors
  from public.cepi_tutors t
  join public.school_members sm on sm.id=t.member_id
  left join public.profiles p on p.id=sm.user_id
  where t.school_id=v_link.school_id and t.active and t.tutor_type='internal'
    and t.member_id=any(v_link.member_ids) and sm.status='active' and sm.school_id=v_link.school_id;
  return jsonb_build_object('status','ready','tutors',v_tutors);
end;
$function$;

commit;
