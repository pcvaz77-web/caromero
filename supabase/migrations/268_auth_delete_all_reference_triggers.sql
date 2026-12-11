-- Permit only automatic Auth FK SET NULL updates through the child-table
-- trigger chain. This protects all user-owned modules, including future
-- records in CEPi, exams and attendance, while normal edits keep validation.
begin;

create or replace function public.is_auth_delete_reference_detach(
  p_table regclass, p_old jsonb, p_new jsonb
) returns boolean
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_columns text[];
  v_column text;
  v_changed boolean := false;
begin
  if pg_trigger_depth() <= 1 or auth.uid() is not null then
    return false;
  end if;
  select array_agg(distinct a.attname)
    into v_columns
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.conrelid = p_table
    and c.confrelid = 'auth.users'::regclass and c.confdeltype = 'n'
    and array_length(c.conkey,1) = 1;
  if v_columns is null or (p_old - v_columns) <> (p_new - v_columns) then
    return false;
  end if;
  foreach v_column in array v_columns loop
    if p_old -> v_column is distinct from p_new -> v_column then
      if p_old -> v_column = 'null'::jsonb or p_new -> v_column <> 'null'::jsonb then
        return false;
      end if;
      v_changed := true;
    end if;
  end loop;
  return v_changed;
end;
$function$;

revoke all on function public.is_auth_delete_reference_detach(regclass,jsonb,jsonb)
  from public, anon, authenticated;

do $migration$
declare
  v record;
  v_definition text;
  v_marker text;
  v_injection text;
  v_pos integer;
begin
  for v in
    select distinct p.oid, p.proname
    from pg_constraint c
    join pg_trigger tr on tr.tgrelid = c.conrelid
      and not tr.tgisinternal and (tr.tgtype & 16) <> 0
    join pg_proc p on p.oid = tr.tgfoid
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.confdeltype = 'n'
    order by p.proname, p.oid
  loop
    v_definition := pg_get_functiondef(v.oid);
    if position('public.is_auth_delete_reference_detach(tg_relid' in v_definition) > 0 then
      continue;
    end if;
    v_marker := chr(10) || 'begin' || chr(10);
    v_pos := position(v_marker in lower(v_definition));
    if v_pos = 0 then
      v_marker := chr(10) || 'begin' || chr(13) || chr(10);
      v_pos := position(v_marker in lower(v_definition));
    end if;
    if v_pos = 0 then
      raise exception 'Cannot safely patch trigger function %', v.proname;
    end if;
    v_injection := '  if tg_op = ''UPDATE'' and public.is_auth_delete_reference_detach(tg_relid, to_jsonb(old), to_jsonb(new)) then'
      || chr(10) || '    return new;' || chr(10) || '  end if;' || chr(10);
    v_definition := substr(v_definition,1,v_pos + length(v_marker) - 1)
      || v_injection || substr(v_definition,v_pos + length(v_marker));
    execute v_definition;
  end loop;
end;
$migration$;

commit;
