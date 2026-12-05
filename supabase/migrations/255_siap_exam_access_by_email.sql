-- Gestão da Correção de Provas por e-mail no painel do proprietário.
-- Reutiliza a concessão por usuário e sua auditoria, sem alterar a licença do Assistente.
create or replace function public.platform_manage_siap_exam_access_by_email(
  p_email text,
  p_action text default 'lookup',
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_email text := lower(btrim(p_email));
  v_user_id uuid;
  v_grant public.siap_exam_access_grants%rowtype;
  v_status text;
begin
  if auth.uid() is null or not public.is_platform_owner() then
    raise exception 'Somente o proprietário pode gerenciar Correção de Provas.' using errcode = '42501';
  end if;
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Informe um e-mail válido.';
  end if;
  if p_action not in ('lookup', 'grant', 'revoke') or p_action is null then
    raise exception 'Ação inválida.';
  end if;

  select id into v_user_id from auth.users where lower(email) = v_email limit 1;
  if v_user_id is null then
    return jsonb_build_object('found', false, 'email', v_email);
  end if;

  if p_action = 'grant' then
    perform public.platform_set_siap_exam_access(v_user_id, true, p_expires_at);
  elsif p_action = 'revoke' then
    perform public.platform_set_siap_exam_access(v_user_id, false, null);
  end if;

  select * into v_grant from public.siap_exam_access_grants where user_id = v_user_id;
  v_status := case
    when v_grant.user_id is null then 'not_granted'
    when v_grant.revoked_at is not null then 'revoked'
    when v_grant.expires_at is not null and v_grant.expires_at <= now() then 'expired'
    else 'active'
  end;
  return jsonb_build_object(
    'found', true, 'email', v_email, 'status', v_status,
    'expiresAt', v_grant.expires_at
  );
end;
$function$;

revoke all on function public.platform_manage_siap_exam_access_by_email(text,text,timestamptz) from public, anon;
grant execute on function public.platform_manage_siap_exam_access_by_email(text,text,timestamptz) to authenticated;
