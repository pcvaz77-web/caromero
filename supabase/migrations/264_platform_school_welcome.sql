begin;

alter table public.platform_settings
  add column if not exists school_welcome_enabled boolean not null default false,
  add column if not exists school_welcome_video_url text;

alter table public.platform_settings
  add constraint platform_school_welcome_video_url_check
  check (school_welcome_video_url is null or
    (length(school_welcome_video_url) <= 2048 and
     school_welcome_video_url ~* '^https://(www\.)?(youtube\.com|youtu\.be)/[^[:space:]]+$'));

create or replace function public.platform_set_school_welcome(
  p_enabled boolean, p_video_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_url text := nullif(btrim(p_video_url), '');
begin
  if auth.uid() is null or not public.is_platform_owner() then
    raise exception 'Acesso negado.';
  end if;
  if p_enabled is null or (p_enabled and v_url is null) then
    raise exception 'Informe o link do tutorial antes de ativar.';
  end if;
  if v_url is not null and (length(v_url) > 2048 or
    v_url !~* '^https://(www\.)?(youtube\.com|youtu\.be)/[^[:space:]]+$') then
    raise exception 'Informe um link HTTPS do YouTube.';
  end if;
  update public.platform_settings
  set school_welcome_enabled = p_enabled,
      school_welcome_video_url = v_url,
      updated_at = now()
  where id = true;
  if not found then
    raise exception 'Configuração da plataforma não encontrada.';
  end if;
end;
$function$;

revoke all on function public.platform_set_school_welcome(boolean, text) from public, anon;
grant execute on function public.platform_set_school_welcome(boolean, text) to authenticated;

commit;
