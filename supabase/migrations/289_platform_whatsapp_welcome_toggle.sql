-- O dono pode pausar as boas-vindas automáticas sem afetar o bot e as campanhas.
alter table public.platform_whatsapp_bot_settings
  add column if not exists welcome_enabled boolean not null default true;
