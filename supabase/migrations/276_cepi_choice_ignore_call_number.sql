begin;

create or replace function public.cepi_choice_name_key(p_name text)
returns text language sql immutable set search_path=''
as $function$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        translate(lower(coalesce(p_name,'')),
          'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
        '^[[:space:][:digit:][:punct:]]+', ''),
      '[[:space:][:digit:][:punct:]]+$', ''),
    '[[:space:][:punct:]]+', ' ', 'g'));
$function$;

commit;
