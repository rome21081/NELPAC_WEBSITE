-- Apply after supabase-one-card-redemption-migration.sql.
begin;

alter table public.one_card_cards
  add column if not exists print_serial bigint generated always as identity;
create unique index if not exists one_card_print_serial_unique on public.one_card_cards (print_serial);

create or replace function public.admin_search_one_card_prints(p_search text default '')
returns table (
  card_id uuid,
  print_serial bigint,
  full_name text,
  avatar_url text,
  local_church_name text,
  district text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  search_text text := btrim(coalesce(p_search, ''));
  serial_text text := regexp_replace(search_text, '^no[.]?[[:space:]]*', '', 'i');
begin
  if not public.is_admin() then raise exception 'Only admins can search print cards'; end if;
  return query
    select card.card_id, card.print_serial,
      coalesce(nullif(btrim(profile.full_name), ''), nullif(btrim(profile.name), ''), 'No name provided.'),
      profile.avatar_url, church.name, church.district::text
    from public.one_card_cards card
    join public.profiles profile on profile.id = card.user_id
    left join public.local_churches church on church.id = profile.local_church_id
    where profile.role = 'user'
      and case
        when search_text = '' then true
        when serial_text ~ '^[0-9]+$' then card.print_serial::text = ltrim(serial_text, '0')
        else card.card_id::text = lower(search_text)
          or strpos(lower(coalesce(profile.full_name, '')), lower(search_text)) > 0
          or strpos(lower(coalesce(profile.name, '')), lower(search_text)) > 0
      end
    order by card.print_serial;
end;
$$;

revoke all on function public.admin_search_one_card_prints(text) from public, anon, authenticated;
grant execute on function public.admin_search_one_card_prints(text) to authenticated;

commit;
