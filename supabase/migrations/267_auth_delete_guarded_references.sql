-- Foreign-key SET NULL updates caused by deleting an Auth user must not be
-- mistaken for edits to historical authorship. Keep ordinary edit guards.
begin;

create or replace function public.is_auth_delete_reference_detach(
  p_old jsonb, p_new jsonb, p_columns text[]
) returns boolean
language sql stable security definer set search_path = ''
as $function$
  select pg_trigger_depth() > 1
    and auth.uid() is null
    and (p_old - p_columns) = (p_new - p_columns)
    and exists (
      select 1 from unnest(p_columns) col
      where p_old -> col is distinct from p_new -> col
    )
    and not exists (
      select 1 from unnest(p_columns) col
      where p_old -> col is distinct from p_new -> col
        and (p_old -> col = 'null'::jsonb or p_new -> col <> 'null'::jsonb)
    );
$function$;

revoke all on function public.is_auth_delete_reference_detach(jsonb,jsonb,text[]) from public, anon, authenticated;

create or replace function public.guard_class_exam_question_bank()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if tg_op = 'UPDATE' and public.is_auth_delete_reference_detach(
    to_jsonb(old), to_jsonb(new), array['created_by']
  ) then
    return new;
  end if;
  if new.created_by is distinct from auth.uid() then
    raise exception 'A autoria da questão deve corresponder ao usuário atual.';
  end if;
  if tg_op='UPDATE' and (new.school_id is distinct from old.school_id or new.created_by is distinct from old.created_by) then
    raise exception 'Escola e autoria da questão não podem ser alteradas.';
  end if;
  new.subject := upper(btrim(new.subject));
  if new.class_id is not null and not exists (
    select 1 from public.classes c where c.id=new.class_id and c.school_id=new.school_id
      and (tg_op='UPDATE' or c.archived_at is null)
  ) then
    raise exception 'A turma da questão deve pertencer à escola ativa.';
  end if;
  if new.exam_kind='enem' then
    if not exists (
      select 1 from jsonb_array_elements(public.class_enem_plan(new.enem_model)) entry
      where upper(entry->>'subject')=new.subject
    ) then
      raise exception 'A disciplina não pertence ao caderno ENEM selecionado.';
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.lock_occurrence_identity()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if tg_op = 'UPDATE' and public.is_auth_delete_reference_detach(
    to_jsonb(old), to_jsonb(new), array['created_by','updated_by']
  ) then
    return new;
  end if;
  if auth.uid() is null and session_user = 'supabase_auth_admin' then
    return new;
  end if;
  if old.student_id is distinct from new.student_id
    or old.class_id is distinct from new.class_id
    or old.class_name is distinct from new.class_name
    or old.created_by is distinct from new.created_by
    or old.created_by_name is distinct from new.created_by_name
    or old.created_at is distinct from new.created_at then
    raise exception 'Aluno, turma, responsavel e data de criacao da ocorrencia nao podem ser alterados';
  end if;
  return new;
end;
$function$;

create or replace function public.set_occurrence_responsible()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if tg_op = 'UPDATE' and public.is_auth_delete_reference_detach(
    to_jsonb(old), to_jsonb(new), array['created_by','updated_by']
  ) then
    return new;
  end if;
  if auth.uid() is null and session_user = 'supabase_auth_admin' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_by_name := old.created_by_name;
    new.created_at := old.created_at;
    new.updated_by := auth.uid();
    select coalesce(nullif(pg_catalog.btrim(full_name), ''), nullif(pg_catalog.btrim(email), ''), 'Não informado')
      into new.updated_by_name
    from public.profiles
    where id = auth.uid();
    new.updated_by_name := coalesce(new.updated_by_name, 'Não informado');
    new.updated_at := now();
    return new;
  end if;
  new.created_by := auth.uid();
  select coalesce(nullif(pg_catalog.btrim(full_name), ''), nullif(pg_catalog.btrim(email), ''), 'Não informado')
    into new.created_by_name
  from public.profiles
  where id = auth.uid();
  new.created_by_name := coalesce(new.created_by_name, 'Não informado');
  return new;
end;
$function$;

commit;
