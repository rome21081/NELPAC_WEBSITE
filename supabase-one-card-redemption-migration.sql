-- Apply after supabase-rewards-vouchers-migration.sql.
begin;

create table if not exists public.one_card_cards (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  card_id uuid not null unique default gen_random_uuid()
);

alter table public.one_card_cards enable row level security;
revoke all on public.one_card_cards from public, anon, authenticated;
grant select on public.one_card_cards to authenticated;
drop policy if exists "one_card_read_own" on public.one_card_cards;
create policy "one_card_read_own" on public.one_card_cards
  for select to authenticated using (user_id = auth.uid());

create or replace function public.issue_one_card()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.one_card_cards (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.issue_one_card() from public, anon, authenticated;
drop trigger if exists issue_one_card on public.profiles;
create trigger issue_one_card after insert on public.profiles
  for each row execute function public.issue_one_card();

insert into public.one_card_cards (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

create or replace function public.admin_lookup_one_card(p_card_id uuid)
returns table (
  full_name text, avatar_url text, local_church_name text, district text,
  points_balance bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can scan One Cards'; end if;
  return query
    select coalesce(nullif(btrim(profile.full_name), ''), nullif(btrim(profile.name), ''), 'No name provided.'),
      profile.avatar_url, church.name, church.district::text,
      (select coalesce(sum(entry.points), 0) from public.one_card_points entry where entry.user_id = profile.id)
    from public.one_card_cards card
    join public.profiles profile on profile.id = card.user_id
    left join public.local_churches church on church.id = profile.local_church_id
    where card.card_id = p_card_id and profile.role = 'user';
  if not found then raise exception 'One Card not found'; end if;
end;
$$;

alter table public.one_card_points add column if not exists awarded_by_name text;

drop function if exists public.admin_create_points_entry(uuid, integer, text, public.points_entry_type, uuid);
create or replace function public.admin_create_points_entry(
  p_user_id uuid,
  p_points integer,
  p_description text,
  p_entry_type public.points_entry_type default 'earned',
  p_event_id uuid default null,
  p_request_id uuid default null
)
returns public.one_card_points
language plpgsql security definer set search_path = ''
as $$
declare
  entry_id uuid := coalesce(p_request_id, gen_random_uuid());
  award public.one_card_points;
  administrator_name text;
begin
  if not public.is_admin() then raise exception 'Only admins can create points entries'; end if;
  select coalesce(nullif(btrim(full_name), ''), nullif(btrim(name), ''), id::text)
  into administrator_name from public.profiles where id = auth.uid();

  insert into public.one_card_points (
    id, user_id, entry_type, points, description, event_id, created_by, awarded_by_name
  ) values (
    entry_id, p_user_id, p_entry_type, p_points, p_description, p_event_id, auth.uid(), administrator_name
  )
  on conflict (id) do nothing returning * into award;
  if found then
    perform public.create_notification(
      p_user_id,
      case when p_points >= 0 then 'Points added' else 'Points updated' end,
      p_description || ' (' || p_points::text || ' pts)',
      'points'
    );
  else
    select * into award from public.one_card_points where id = entry_id;
    if award.id is null or award.user_id is distinct from p_user_id
      or award.created_by is distinct from auth.uid() or award.points is distinct from p_points
      or award.description is distinct from p_description or award.event_id is distinct from p_event_id
      or award.entry_type is distinct from p_entry_type then
      raise exception 'This points request has already been used with different details';
    end if;
  end if;
  return award;
end;
$$;

revoke all on function public.admin_create_points_entry(uuid, integer, text, public.points_entry_type, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_create_points_entry(uuid, integer, text, public.points_entry_type, uuid, uuid)
  to authenticated;

create or replace function public.admin_award_one_card_points(
  p_card_id uuid, p_points integer, p_request_id uuid
)
returns public.one_card_points
language plpgsql security definer set search_path = ''
as $$
declare
  recipient uuid;
begin
  if not public.is_admin() then raise exception 'Only admins can award One Card points'; end if;
  if p_points is null or p_points <= 0 or p_request_id is null then
    raise exception 'Enter a positive whole number of points';
  end if;
  select card.user_id into recipient
  from public.one_card_cards card
  join public.profiles profile on profile.id = card.user_id
  where card.card_id = p_card_id and profile.role = 'user';
  if not found then raise exception 'One Card not found'; end if;

  return public.admin_create_points_entry(recipient, p_points, 'One Card QR award', 'earned', null, p_request_id);
end;
$$;

revoke all on function public.admin_lookup_one_card(uuid) from public, anon, authenticated;
revoke all on function public.admin_award_one_card_points(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.admin_lookup_one_card(uuid) to authenticated;
grant execute on function public.admin_award_one_card_points(uuid, integer, uuid) to authenticated;

-- Ledger and claim writes go through guarded functions.
drop policy if exists "one_card_points_admin_insert" on public.one_card_points;
drop policy if exists "reward_claims_admin_insert" on public.reward_claims;
drop policy if exists "reward_claims_admin_update" on public.reward_claims;
drop policy if exists "reward_claims_admin_delete" on public.reward_claims;

alter table public.reward_claims
  add column if not exists stock_reserved boolean not null default false,
  add column if not exists request_id uuid;

create unique index if not exists reward_claim_request_unique
  on public.reward_claims (user_id, request_id) where request_id is not null;
create unique index if not exists reward_claim_reserved_pending_unique
  on public.reward_claims (user_id, reward_id) where claim_status = 'Pending' and stock_reserved;

create or replace function public.lock_one_card_spending(p_user_id uuid)
returns void
language sql set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 671423));
$$;

revoke all on function public.lock_one_card_spending(uuid) from public, anon, authenticated;

create or replace function public.one_card_reserved_points(p_user_id uuid)
returns bigint
language sql stable set search_path = ''
as $$
  select coalesce(sum(points_used), 0) from public.reward_claims
  where user_id = p_user_id and claim_status = 'Pending' and stock_reserved;
$$;

revoke all on function public.one_card_reserved_points(uuid) from public, anon, authenticated;

-- Keep existing claim-history views compatible with their deployed column order.
create or replace function public.get_my_reward_points()
returns table (points_balance bigint, reserved_points bigint)
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(entry.points), 0), public.one_card_reserved_points(auth.uid())
  from public.one_card_points entry
  where entry.user_id = auth.uid();
$$;

revoke all on function public.get_my_reward_points() from public, anon, authenticated;
grant execute on function public.get_my_reward_points() to authenticated;

create or replace function public.protect_reserved_one_card_points()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  reserved_points bigint;
  balance bigint;
begin
  perform public.lock_one_card_spending(new.user_id);
  reserved_points := public.one_card_reserved_points(new.user_id);
  if reserved_points > 0 then
    select coalesce(sum(points), 0) into balance from public.one_card_points where user_id = new.user_id;
    if balance + new.points < reserved_points then raise exception 'Points are reserved for pending reward claims'; end if;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_reserved_one_card_points() from public, anon, authenticated;
drop trigger if exists protect_reserved_one_card_points on public.one_card_points;
create trigger protect_reserved_one_card_points before insert on public.one_card_points
  for each row when (new.points < 0) execute function public.protect_reserved_one_card_points();

drop function if exists public.submit_reward_claim(uuid);
drop function if exists public.submit_reward_claim(uuid, text);
create or replace function public.submit_reward_claim(
  p_reward_id uuid, p_selected_size text default null, p_request_id uuid default null
)
returns public.reward_claims
language plpgsql security definer set search_path = ''
as $$
declare
  claimant uuid := auth.uid();
  reward_record public.rewards;
  profile_record public.profiles;
  church_record public.local_churches;
  current_balance bigint;
  new_claim public.reward_claims;
begin
  if claimant is null then raise exception 'Not authenticated'; end if;
  perform public.lock_one_card_spending(claimant);
  if p_request_id is not null then
    select * into new_claim from public.reward_claims where user_id = claimant and request_id = p_request_id;
    if found then
      if new_claim.reward_id <> p_reward_id or new_claim.selected_size is distinct from nullif(btrim(p_selected_size), '') then
        raise exception 'This reward request has already been used with different details';
      end if;
      return new_claim;
    end if;
  end if;

  if exists (select 1 from public.reward_claims where user_id = claimant
      and reward_id = p_reward_id and claim_status = 'Pending') then
    raise exception 'You already have a pending claim for this reward';
  end if;

  select * into reward_record from public.rewards where id = p_reward_id and is_active for update;
  if not found then raise exception 'Reward is not available'; end if;
  if reward_record.stock_quantity <= 0 then raise exception 'Reward is out of stock'; end if;
  if reward_record.reward_type = 'Shirt' and (
    p_selected_size is null or not (p_selected_size = any(reward_record.available_sizes))
  ) then raise exception 'Select an available shirt size'; end if;

  select * into profile_record from public.profiles where id = claimant;
  select * into church_record from public.local_churches where id = profile_record.local_church_id;
  select coalesce(sum(points), 0) into current_balance from public.one_card_points where user_id = claimant;
  if current_balance - public.one_card_reserved_points(claimant) < reward_record.required_points then
    raise exception 'Insufficient points';
  end if;

  update public.rewards set stock_quantity = stock_quantity - 1 where id = p_reward_id;
  insert into public.reward_claims (
    user_id, reward_id, points_used, claimant_name, district, local_church_id,
    local_church_name, selected_size, stock_reserved, request_id
  ) values (
    claimant, reward_record.id, reward_record.required_points,
    coalesce(nullif(btrim(profile_record.full_name), ''), nullif(btrim(profile_record.name), ''), 'No name provided'),
    church_record.district::text, church_record.id, church_record.name,
    nullif(btrim(p_selected_size), ''), true, p_request_id
  ) returning * into new_claim;

  insert into public.notifications (user_id, title, message, type)
  values (claimant, 'Reward claim submitted', 'Your claim for ' || reward_record.name || ' is pending admin review.', 'reward_claim');
  return new_claim;
end;
$$;

revoke all on function public.submit_reward_claim(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.submit_reward_claim(uuid, text, uuid) to authenticated;

create or replace function public.admin_review_reward_claim(
  p_claim_id uuid,
  p_new_status public.reward_claim_status,
  p_admin_notes text default null,
  p_code_expires_at timestamptz default now() + interval '30 days'
)
returns public.reward_claims
language plpgsql security definer set search_path = ''
as $$
declare
  old_claim public.reward_claims;
  reward_record public.rewards;
  current_balance bigint;
  reserved_points bigint;
  generated_code text;
  updated_claim public.reward_claims;
begin
  if not public.is_admin() then raise exception 'Only admins can review reward claims'; end if;
  if p_new_status is null or p_new_status not in ('Approved', 'Rejected') then
    raise exception 'Use Approved or Rejected for admin review';
  end if;
  select * into old_claim from public.reward_claims where id = p_claim_id for update;
  if not found then raise exception 'Reward claim not found'; end if;
  if old_claim.claim_status = p_new_status then return old_claim; end if;
  if old_claim.claim_status <> 'Pending' then raise exception 'Only pending reward claims can be reviewed'; end if;

  perform public.lock_one_card_spending(old_claim.user_id);
  select * into reward_record from public.rewards where id = old_claim.reward_id for update;
  if p_new_status = 'Approved' then
    -- Legacy pending claims did not reserve inventory or points.
    if not old_claim.stock_reserved and reward_record.stock_quantity <= 0 then
      raise exception 'Reward is out of stock';
    end if;
    select coalesce(sum(points), 0) into current_balance
    from public.one_card_points where user_id = old_claim.user_id;
    reserved_points := public.one_card_reserved_points(old_claim.user_id)
      - case when old_claim.stock_reserved then old_claim.points_used else 0 end;
    if current_balance - reserved_points < old_claim.points_used then
      raise exception 'User has insufficient points';
    end if;

    if not old_claim.stock_reserved then
      update public.rewards set stock_quantity = stock_quantity - 1 where id = reward_record.id;
    end if;
  elsif old_claim.stock_reserved then
    update public.rewards set stock_quantity = stock_quantity + 1 where id = reward_record.id;
  end if;

  update public.reward_claims set claim_status = p_new_status, admin_notes = p_admin_notes, stock_reserved = false,
    reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_claim_id returning * into updated_claim;

  if p_new_status = 'Approved' then
    insert into public.one_card_points (user_id, entry_type, points, description, created_by)
      values (old_claim.user_id, 'redeemed', -old_claim.points_used, 'Reward redeemed: ' || reward_record.name, auth.uid());

    loop
      generated_code := upper(substr(md5(gen_random_uuid()::text), 1, 12));
      continue when exists (select 1 from public.redeem_codes where code = generated_code)
        or exists (select 1 from public.registration_discount_vouchers where code = generated_code);
      if reward_record.reward_type = 'Discount' then
        insert into public.registration_discount_vouchers (
          claim_id, user_id, event_id, code, discount_percentage, allowed_registration_types, expires_at
        ) values (
          p_claim_id, old_claim.user_id, reward_record.discount_event_id, generated_code,
          reward_record.discount_percentage, reward_record.discount_registration_types, p_code_expires_at
        ) on conflict (code) do nothing;
      else
        insert into public.redeem_codes (claim_id, user_id, code)
        values (p_claim_id, old_claim.user_id, generated_code) on conflict (code) do nothing;
      end if;
      exit when found;
    end loop;

    if reward_record.reward_type <> 'Discount'
      and (reward_record.reward_type in ('Shirt', 'ID Lace') or reward_record.merch_form_id is not null) then
      insert into public.reward_merch_allocations (
        claim_id, user_id, local_church_id, merch_form_id, reward_id, reward_name, reward_type, selected_size
      ) values (
        p_claim_id, old_claim.user_id, old_claim.local_church_id, reward_record.merch_form_id,
        reward_record.id, reward_record.name, reward_record.reward_type, old_claim.selected_size
      );
    end if;
    perform public.create_notification(old_claim.user_id, 'Reward claim approved',
      case when reward_record.reward_type = 'Discount'
        then 'Your discount voucher is ready for event registration.'
        else 'Your reward claim was approved. A collection code has been generated.' end,
      'reward_claim');
  else
    perform public.create_notification(old_claim.user_id, 'Reward claim rejected',
      coalesce(p_admin_notes, 'Your reward claim was rejected by an admin.'), 'reward_claim');
  end if;
  perform public.record_audit_log('review_reward_claim', 'reward_claims', p_claim_id, to_jsonb(old_claim), to_jsonb(updated_claim));
  return updated_claim;
end;
$$;

revoke all on function public.admin_review_reward_claim(uuid, public.reward_claim_status, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_review_reward_claim(uuid, public.reward_claim_status, text, timestamptz)
  to authenticated;

create or replace function public.release_deleted_reward_reservation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.rewards set stock_quantity = stock_quantity + 1 where id = old.reward_id;
  return old;
end;
$$;

revoke all on function public.release_deleted_reward_reservation() from public, anon, authenticated;
drop trigger if exists release_deleted_reward_reservation on public.reward_claims;
create trigger release_deleted_reward_reservation after delete on public.reward_claims
  for each row when (old.claim_status = 'Pending' and old.stock_reserved)
  execute function public.release_deleted_reward_reservation();

-- Keep archived rewards visible in claim history for the members who claimed them.
drop policy if exists "rewards_read_own_claim_history" on public.rewards;
create policy "rewards_read_own_claim_history" on public.rewards
  for select to authenticated using (
    exists (select 1 from public.reward_claims claim where claim.reward_id = rewards.id and claim.user_id = auth.uid())
  );

comment on column public.rewards.stock_quantity is 'Available stock excluding units reserved by pending reward claims.';

commit;
