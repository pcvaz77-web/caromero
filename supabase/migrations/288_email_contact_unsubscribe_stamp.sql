-- E-mails de contas existentes podem receber comunicados sem que a preferência
-- de novidades tenha sido criada. Registre a saída explícita mesmo quando o
-- valor email_updates já está false.
create or replace function public.platform_stamp_communication_preferences()
returns trigger language plpgsql set search_path = '' as $function$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.unsubscribe_token := gen_random_uuid();
    new.created_at := now();
    new.email_opted_out_at := null;
    new.whatsapp_opted_out_at := null;
    new.email_consented_at := case when new.email_updates then now() else null end;
    new.whatsapp_consented_at := case when new.whatsapp_updates then now() else null end;
  else
    new.user_id := old.user_id;
    new.unsubscribe_token := old.unsubscribe_token;
    new.created_at := old.created_at;
    new.email_consented_at := old.email_consented_at;
    new.whatsapp_consented_at := old.whatsapp_consented_at;
    new.whatsapp_opted_out_at := old.whatsapp_opted_out_at;
    if new.email_updates is distinct from old.email_updates then
      if new.email_updates then
        new.email_consented_at := now();
        new.email_opted_out_at := null;
      else
        new.email_opted_out_at := now();
      end if;
    elsif not new.email_updates and new.email_opted_out_at is distinct from old.email_opted_out_at
      and new.email_opted_out_at is not null then
      new.email_opted_out_at := now();
    else
      new.email_opted_out_at := old.email_opted_out_at;
    end if;
    if new.whatsapp_updates is distinct from old.whatsapp_updates
       or (new.whatsapp_updates and new.whatsapp_e164 is distinct from old.whatsapp_e164) then
      if new.whatsapp_updates then
        new.whatsapp_consented_at := now();
        new.whatsapp_opted_out_at := null;
      else
        new.whatsapp_opted_out_at := now();
      end if;
    end if;
  end if;
  new.consent_version := 'carometro-updates-2026-09';
  return new;
end;
$function$;
