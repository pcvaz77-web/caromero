-- Aplica aos coordenadores existentes o padrão concedido aos novos vínculos
-- pela migration 291. A administração pode ajustar cada conta depois.
begin;

insert into public.school_member_permissions (member_id)
select id from public.school_members where role = 'coordinator'
on conflict (member_id) do nothing;

update public.school_member_permissions p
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
    can_manage_family_portal = true,
    can_prepare_school_year = false,
    updated_at = now()
from public.school_members m
where m.id = p.member_id and m.role = 'coordinator';

commit;
