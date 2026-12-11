-- The Auth service's FK cleanup is not a user edit and must not notify staff.
begin;
do $migration$
declare
  v_definition text;
  v_marker text;
  v_pos integer;
  v_injection text;
begin
  v_definition := pg_get_functiondef('public.notify_occurrence_change()'::regprocedure);
  if position('session_user = ''supabase_auth_admin'' and' in v_definition) > 0 then
    return;
  end if;
  v_marker := chr(10) || 'begin' || chr(13) || chr(10);
  v_pos := position(v_marker in lower(v_definition));
  if v_pos = 0 then
    v_marker := chr(10) || 'begin' || chr(10);
    v_pos := position(v_marker in lower(v_definition));
  end if;
  if v_pos = 0 then
    raise exception 'Cannot safely patch occurrence notification function';
  end if;
  v_injection :=
    '  if tg_op = ''UPDATE'' and auth.uid() is null and session_user = ''supabase_auth_admin'' and ('
    || chr(10) || '    (old.created_by is not null and new.created_by is null and old.created_by is distinct from new.created_by)'
    || chr(10) || '    or (old.updated_by is not null and new.updated_by is null and old.updated_by is distinct from new.updated_by)) then'
    || chr(10) || '    return new;'
    || chr(10) || '  end if;'
    || chr(10);
  v_definition := substr(v_definition,1,v_pos + length(v_marker) - 1)
    || v_injection || substr(v_definition,v_pos + length(v_marker));
  execute v_definition;
end;
$migration$;
commit;
