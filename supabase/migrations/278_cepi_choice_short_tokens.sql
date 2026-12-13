begin;

alter table public.cepi_tutor_choice_links
  alter column token set default trim(trailing '=' from translate(encode(uuid_send(gen_random_uuid()),'base64'),'+/','-_'));

commit;
