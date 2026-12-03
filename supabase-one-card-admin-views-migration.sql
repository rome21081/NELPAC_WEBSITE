-- Apply after supabase-one-card-redemption-migration.sql.
begin;

create or replace view public.one_card_admin_reward_inventory
with (security_invoker = true) as
select reward.*,
  coalesce(reservations.reserved_quantity, 0) as reserved_quantity
from public.rewards reward
left join (
  select reward_id, count(*) as reserved_quantity
  from public.reward_claims
  where claim_status = 'Pending' and stock_reserved
  group by reward_id
) reservations on reservations.reward_id = reward.id
where (select public.is_admin());

create or replace view public.one_card_admin_points_history
with (security_invoker = true) as
select entry.id, entry.points, entry.description, entry.created_at,
  (entry.created_at at time zone 'Asia/Manila')::date as entry_date,
  coalesce(nullif(btrim(member.full_name), ''), nullif(btrim(member.name), '')) as member_name,
  church.name as local_church_name,
  coalesce(entry.awarded_by_name, nullif(btrim(actor.full_name), ''), nullif(btrim(actor.name), ''), entry.created_by::text) as actor_name,
  event.title as event_title
from public.one_card_points entry
join public.profiles member on member.id = entry.user_id
left join public.local_churches church on church.id = member.local_church_id
left join public.profiles actor on actor.id = entry.created_by
left join public.events event on event.id = entry.event_id
where (select public.is_admin());

revoke all on public.one_card_admin_reward_inventory, public.one_card_admin_points_history
  from public, anon, authenticated;
grant select on public.one_card_admin_reward_inventory, public.one_card_admin_points_history
  to authenticated;

commit;
