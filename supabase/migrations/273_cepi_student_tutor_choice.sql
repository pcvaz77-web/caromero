begin;

create table public.cepi_tutor_choice_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  label text not null check (char_length(btrim(label)) between 2 and 100),
  class_ids uuid[] not null,
  member_ids uuid[] not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index cepi_tutor_choice_links_school_idx on public.cepi_tutor_choice_links(school_id, created_at desc);
alter table public.cepi_tutor_choice_links enable row level security;
revoke all on public.cepi_tutor_choice_links from public, anon, authenticated;

alter table public.cepi_tutor_students
  add column choice_link_id uuid references public.cepi_tutor_choice_links(id) on delete set null;

alter table public.cepi_tutors add column photo_path text;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('cepi-tutor-photos','cepi-tutor-photos',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
create policy cepi_tutor_photo_upload_own on storage.objects for insert to authenticated
with check (
  bucket_id='cepi-tutor-photos' and exists (
    select 1 from public.school_members sm
    where sm.school_id::text=(storage.foldername(name))[1]
      and sm.id::text=(storage.foldername(name))[2]
      and sm.user_id=auth.uid() and sm.status='active'
  )
);
create policy cepi_tutor_photo_delete_own on storage.objects for delete to authenticated
using (
  bucket_id='cepi-tutor-photos' and exists (
    select 1 from public.school_members sm
    where sm.school_id::text=(storage.foldername(name))[1]
      and sm.id::text=(storage.foldername(name))[2]
      and sm.user_id=auth.uid() and sm.status='active'
  )
);

create or replace function public.cepi_choice_name_key(p_name text)
returns text language sql immutable set search_path=''
as $function$
  select translate(lower(regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
$function$;
revoke all on function public.cepi_choice_name_key(text) from public,anon;

create or replace function public.create_cepi_tutor_choice_link(
  p_school_id uuid,p_label text,p_class_ids uuid[],p_member_ids uuid[]
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_link public.cepi_tutor_choice_links%rowtype;
begin
  if not public.is_cepi_manager(p_school_id) or not public.cepi_school_enabled(p_school_id) then
    raise exception 'Sem permissão para criar link de tutoria.';
  end if;
  if length(btrim(coalesce(p_label,''))) not between 2 and 100
    or cardinality(p_class_ids) not between 1 and 100
    or cardinality(p_member_ids) not between 1 and 200
    or cardinality(p_class_ids) <> (select count(distinct x) from unnest(p_class_ids) x)
    or cardinality(p_member_ids) <> (select count(distinct x) from unnest(p_member_ids) x)
    or exists(select 1 from unnest(p_class_ids) x where x is null)
    or exists(select 1 from unnest(p_member_ids) x where x is null) then
    raise exception 'Selecione nome, turmas e pessoas válidas para o link.';
  end if;
  if (select count(*) from public.classes c where c.id=any(p_class_ids) and c.school_id=p_school_id and c.archived_at is null)
      <> cardinality(p_class_ids)
    or (select count(*) from public.school_members sm where sm.id=any(p_member_ids)
      and sm.school_id=p_school_id and sm.status='active') <> cardinality(p_member_ids) then
    raise exception 'Há turmas ou usuários fora desta escola.';
  end if;
  insert into public.cepi_tutors(school_id,member_id,tutor_type,display_name,email,created_by)
  select p_school_id,sm.id,'internal',coalesce(nullif(btrim(p.full_name),''),p.email),p.email,auth.uid()
  from public.school_members sm join public.profiles p on p.id=sm.user_id
  where sm.id=any(p_member_ids) and not exists (
    select 1 from public.cepi_tutors t where t.school_id=p_school_id and t.member_id=sm.id and t.active
  );
  insert into public.cepi_tutor_choice_links(school_id,label,class_ids,member_ids,created_by)
  values(p_school_id,btrim(p_label),p_class_ids,p_member_ids,auth.uid()) returning * into v_link;
  return jsonb_build_object('id',v_link.id,'token',v_link.token);
end;
$function$;
revoke all on function public.create_cepi_tutor_choice_link(uuid,text,uuid[],uuid[]) from public,anon;
grant execute on function public.create_cepi_tutor_choice_link(uuid,text,uuid[],uuid[]) to authenticated;

create or replace function public.list_cepi_tutor_choice_links(p_school_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $function$
  select case when public.is_cepi_manager(p_school_id) then
    coalesce(jsonb_agg(jsonb_build_object('id',l.id,'token',l.token,'label',l.label,
      'class_ids',l.class_ids,'member_ids',l.member_ids,'active',l.active,'created_at',l.created_at)
      order by l.created_at desc),'[]'::jsonb)
    else '[]'::jsonb end
  from public.cepi_tutor_choice_links l where l.school_id=p_school_id;
$function$;
revoke all on function public.list_cepi_tutor_choice_links(uuid) from public,anon;
grant execute on function public.list_cepi_tutor_choice_links(uuid) to authenticated;

create or replace function public.set_cepi_tutor_choice_link_active(p_school_id uuid,p_link_id uuid,p_active boolean)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.is_cepi_manager(p_school_id) then raise exception 'Sem permissão.'; end if;
  update public.cepi_tutor_choice_links set active=p_active
  where id=p_link_id and school_id=p_school_id;
  if not found then raise exception 'Link não encontrado.'; end if;
end;
$function$;
revoke all on function public.set_cepi_tutor_choice_link_active(uuid,uuid,boolean) from public,anon;
grant execute on function public.set_cepi_tutor_choice_link_active(uuid,uuid,boolean) to authenticated;

create or replace function public.set_my_cepi_tutor_photo(p_school_id uuid,p_photo_path text)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_member uuid;
begin
  select sm.id into v_member from public.school_members sm
  where sm.school_id=p_school_id and sm.user_id=auth.uid() and sm.status='active';
  if v_member is null or not public.cepi_school_enabled(p_school_id) then raise exception 'Sem acesso a esta escola.'; end if;
  if p_photo_path is not null and (
    p_photo_path not like p_school_id::text||'/'||v_member::text||'/%'
    or not exists(select 1 from storage.objects o where o.bucket_id='cepi-tutor-photos' and o.name=p_photo_path)
  ) then raise exception 'Foto inválida.'; end if;
  update public.cepi_tutors set photo_path=p_photo_path
  where school_id=p_school_id and member_id=v_member and active;
  if not found then raise exception 'Você ainda não está cadastrado como tutor.'; end if;
end;
$function$;
revoke all on function public.set_my_cepi_tutor_photo(uuid,text) from public,anon;
grant execute on function public.set_my_cepi_tutor_photo(uuid,text) to authenticated;

create or replace function public.cepi_choice_link_info(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_link public.cepi_tutor_choice_links%rowtype; v_school_name text; v_classes jsonb;
begin
  select * into v_link from public.cepi_tutor_choice_links where token=p_token and active;
  if not found or not public.cepi_school_enabled(v_link.school_id) then return jsonb_build_object('status','closed'); end if;
  select s.name into v_school_name from public.schools s where s.id=v_link.school_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name),'[]'::jsonb)
    into v_classes from public.classes c where c.id=any(v_link.class_ids) and c.school_id=v_link.school_id and c.archived_at is null;
  return jsonb_build_object('status','open','school',v_school_name,'label',v_link.label,'classes',v_classes);
end;
$function$;
revoke all on function public.cepi_choice_link_info(text) from public;
grant execute on function public.cepi_choice_link_info(text) to anon,authenticated;

create or replace function public.cepi_choice_student_id(p_token text,p_class_id uuid,p_name text)
returns uuid language plpgsql stable security definer set search_path=''
as $function$
declare v_school_id uuid; v_student_id uuid; v_count integer;
begin
  if length(btrim(coalesce(p_name,''))) not between 5 and 160 then return null; end if;
  select l.school_id into v_school_id from public.cepi_tutor_choice_links l
  where l.token=p_token and l.active and p_class_id=any(l.class_ids);
  if v_school_id is null or not public.cepi_school_enabled(v_school_id) then return null; end if;
  select count(*),(array_agg(s.id))[1] into v_count,v_student_id from public.students s
  where s.school_id=v_school_id and s.class_id=p_class_id and s.enrollment_status='active'
    and public.cepi_choice_name_key(s.full_name)=public.cepi_choice_name_key(p_name);
  if v_count<>1 then return null; end if;
  return v_student_id;
end;
$function$;
revoke all on function public.cepi_choice_student_id(text,uuid,text) from public,anon,authenticated;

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
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.display_name,'photo_path',t.photo_path)
    order by t.display_name),'[]'::jsonb) into v_tutors
  from public.cepi_tutors t join public.school_members sm on sm.id=t.member_id
  where t.school_id=v_link.school_id and t.active and t.tutor_type='internal'
    and t.member_id=any(v_link.member_ids) and sm.status='active' and sm.school_id=v_link.school_id;
  return jsonb_build_object('status','ready','tutors',v_tutors);
end;
$function$;
revoke all on function public.cepi_choice_verify(text,uuid,text) from public;
grant execute on function public.cepi_choice_verify(text,uuid,text) to anon,authenticated;

create or replace function public.cepi_choice_submit(p_token text,p_class_id uuid,p_name text,p_tutor_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_student_id uuid; v_link public.cepi_tutor_choice_links%rowtype;
begin
  v_student_id:=public.cepi_choice_student_id(p_token,p_class_id,p_name);
  if v_student_id is null then return jsonb_build_object('status','unavailable'); end if;
  select * into v_link from public.cepi_tutor_choice_links where token=p_token and active for share;
  if not found or not exists (
    select 1 from public.cepi_tutors t join public.school_members sm on sm.id=t.member_id
    where t.id=p_tutor_id and t.school_id=v_link.school_id and t.active and t.tutor_type='internal'
      and t.member_id=any(v_link.member_ids) and sm.status='active' and sm.school_id=v_link.school_id
  ) then return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.cepi_tutor_students a where a.school_id=v_link.school_id and a.student_id=v_student_id and a.active) then
    return jsonb_build_object('status','already_chosen');
  end if;
  insert into public.cepi_tutor_students(school_id,tutor_id,student_id,assigned_by,choice_link_id)
  values(v_link.school_id,p_tutor_id,v_student_id,null,v_link.id);
  return jsonb_build_object('status','chosen');
exception when unique_violation then
  return jsonb_build_object('status','already_chosen');
end;
$function$;
revoke all on function public.cepi_choice_submit(text,uuid,text,uuid) from public;
grant execute on function public.cepi_choice_submit(text,uuid,text,uuid) to anon,authenticated;

commit;
