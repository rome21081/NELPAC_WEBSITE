-- Step 2 of 2: Creates/activates the fixed local church used by admin accounts.
-- Run this only after supabase-admin-annual-local-church-migration.sql succeeds.

insert into public.local_churches (name, district, is_active)
values ('ADMIN-ANNUAL', 'ADMIN-ANNUAL', true)
on conflict (name, district) do update
set
  is_active = true,
  updated_at = now();
