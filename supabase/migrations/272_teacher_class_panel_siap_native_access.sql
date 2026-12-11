-- SIAP tools in the class panel belong to every active teacher of the school.
-- Keep the school, class and active-membership checks; retire the old opt-in.
begin;

alter table public.school_member_permissions
  alter column can_import_siap_attendance set default true;

update public.school_member_permissions p
set can_import_siap_attendance = true, updated_at = now()
from public.school_members sm
where sm.id = p.member_id and sm.role = 'teacher'
  and p.can_import_siap_attendance is distinct from true;

create or replace function public.can_import_counselor_attendance(
  target_school_id uuid, target_class_id uuid
) returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.school_members sm
    join public.classes c on c.id = target_class_id and c.school_id = sm.school_id
    where sm.school_id = target_school_id and sm.user_id = auth.uid()
      and sm.status = 'active' and sm.role = 'teacher'
  );
$function$;

do $migration$
declare
  v_definition text;
  v_old text := '(v_actor.role=''teacher'' and coalesce(permissions.can_import_siap_attendance,false))';
begin
  v_definition := pg_get_functiondef('public.clear_siap_class_import(uuid,uuid,integer,integer,text,text)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Unexpected SIAP cleanup authorization definition';
  end if;
  v_definition := replace(v_definition, v_old, '(v_actor.role=''teacher'')');
  execute v_definition;
end;
$migration$;

comment on column public.school_member_permissions.can_import_siap_attendance is
  'Legado: ferramentas SIAP do Painel da Turma são nativas para professores com vínculo ativo.';

commit;
