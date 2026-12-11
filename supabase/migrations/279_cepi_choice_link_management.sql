begin;

alter table public.cepi_tutor_choice_links add column if not exists deleted_at timestamptz;

create or replace function public.list_cepi_tutor_candidates_with_photos(p_school_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_result jsonb;
begin
  if not public.is_cepi_manager(p_school_id) or not public.cepi_school_enabled(p_school_id) then
    raise exception 'Sem permissão para gerenciar tutores desta escola.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id',sm.id,'user_id',sm.user_id,
    'full_name',coalesce(nullif(btrim(p.full_name),''),p.email),
    'email',p.email,'role',sm.role,
    'photo_path',coalesce(p.avatar_path,t.photo_path),
    'photo_bucket',case when p.avatar_path is not null then 'profile-photos' else 'cepi-tutor-photos' end
  ) order by coalesce(nullif(btrim(p.full_name),''),p.email)),'[]'::jsonb) into v_result
  from public.school_members sm
  join public.profiles p on p.id=sm.user_id
  left join lateral (
    select ct.photo_path from public.cepi_tutors ct
    where ct.school_id=sm.school_id and ct.member_id=sm.id and ct.active
    order by ct.created_at desc limit 1
  ) t on true
  where sm.school_id=p_school_id and sm.status='active';
  return v_result;
end;
$function$;
revoke all on function public.list_cepi_tutor_candidates_with_photos(uuid) from public,anon;
grant execute on function public.list_cepi_tutor_candidates_with_photos(uuid) to authenticated;

create or replace function public.list_cepi_tutor_choice_links(p_school_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $function$
  select case when public.is_cepi_manager(p_school_id) then
    coalesce(jsonb_agg(jsonb_build_object('id',l.id,'token',l.token,'label',l.label,
      'class_ids',l.class_ids,'member_ids',l.member_ids,'active',l.active,'created_at',l.created_at)
      order by l.created_at desc),'[]'::jsonb)
    else '[]'::jsonb end
  from public.cepi_tutor_choice_links l where l.school_id=p_school_id and l.deleted_at is null;
$function$;

create or replace function public.set_cepi_tutor_choice_link_active(p_school_id uuid,p_link_id uuid,p_active boolean)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.is_cepi_manager(p_school_id) then raise exception 'Sem permissão.'; end if;
  update public.cepi_tutor_choice_links set active=p_active
  where id=p_link_id and school_id=p_school_id and deleted_at is null;
  if not found then raise exception 'Link não encontrado.'; end if;
end;
$function$;

create or replace function public.delete_cepi_tutor_choice_link(p_school_id uuid,p_link_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.is_cepi_manager(p_school_id) then raise exception 'Sem permissão.'; end if;
  update public.cepi_tutor_choice_links set active=false,deleted_at=now()
  where id=p_link_id and school_id=p_school_id and deleted_at is null;
  if not found then raise exception 'Link não encontrado.'; end if;
end;
$function$;
revoke all on function public.delete_cepi_tutor_choice_link(uuid,uuid) from public,anon;
grant execute on function public.delete_cepi_tutor_choice_link(uuid,uuid) to authenticated;

commit;
