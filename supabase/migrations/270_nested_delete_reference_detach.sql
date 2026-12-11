-- Auth deletion also cascades through school_members; those child FKs are
-- cleared by the same internal action and require the same narrow exception.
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
  select array_agg(distinct a.attname) into v_columns
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.conrelid = p_table
    and c.confdeltype = 'n' and array_length(c.conkey,1) = 1;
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
commit;
