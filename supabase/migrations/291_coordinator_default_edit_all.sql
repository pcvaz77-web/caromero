-- Novos coordenadores recebem o mesmo conjunto de permissões concedido pelo
-- botão "Editar tudo". A concessão ocorre uma vez, na criação do vínculo ou
-- na promoção para coordenador; alterações posteriores do administrador ficam.
-- "Preparar novo ano letivo" permanece uma autorização separada.
begin;

create or replace function public.grant_new_coordinator_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.role <> 'coordinator' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.role = 'coordinator' then
      return new;
    end if;
  end if;

  insert into public.school_member_permissions (member_id)
  values (new.id)
  on conflict (member_id) do nothing;

  update public.school_member_permissions
  set can_add_students = true,
      can_edit_students = true,
      can_delete_students = true,
      can_edit_all = true,
      can_edit_photo = true,
      can_edit_name = true,
      can_edit_class = true,
      can_edit_report = true,
      can_edit_guardian_contact = true,
      can_manage_observation_options = true,
      can_invite_teachers = true,
      can_manage_member_permissions = true,
      can_view_uniform = true,
      can_edit_uniform = true,
      can_mark_all_uniform_received = true,
      can_view_occurrences = true,
      can_register_occurrences = true,
      can_edit_occurrences = true,
      can_delete_occurrences = true,
      can_manage_counselors = true,
      can_view_class_summary = true,
      can_prepare_school_year = false,
      updated_at = now()
  where member_id = new.id;

  return new;
end;
$function$;

revoke all on function public.grant_new_coordinator_permissions() from public, anon, authenticated;

drop trigger if exists grant_new_coordinator_permissions on public.school_members;
create trigger grant_new_coordinator_permissions
after insert or update of role on public.school_members
for each row execute function public.grant_new_coordinator_permissions();

commit;
