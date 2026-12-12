-- A conclusão da versão escrita é independente do estado da prova principal.
begin;

alter table public.cepi_written_adaptations add column ready_at timestamptz;

create function public.cepi_notify_written_adaptation_ready()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if old.ready_at is null and new.ready_at is not null and new.archived_at is null then
    insert into public.user_notifications (recipient_id,school_id,title,body,target_type,target_id)
    select m.user_id,new.school_id,'Prova adaptada pronta para impressão',
      new.title || ' está finalizada com ' || jsonb_array_length(new.questions) || ' questão(ões). Abra Meu CEPI > Provas para imprimir.',
      'cepi_test',new.test_id::text
    from public.school_members m
    where m.school_id=new.school_id and m.role in ('coordinator','school_admin')
      and m.status='active' and public.can_receive_school_notification(m.user_id,new.school_id);
  end if;
  return new;
end;
$fn$;

create trigger cepi_written_adaptation_ready_notification
  after update of ready_at on public.cepi_written_adaptations
  for each row execute function public.cepi_notify_written_adaptation_ready();

revoke all on function public.cepi_notify_written_adaptation_ready() from public,anon,authenticated;

commit;
