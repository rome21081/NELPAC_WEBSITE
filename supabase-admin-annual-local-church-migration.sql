-- Step 1 of 2: Adds the ADMIN-ANNUAL district enum value.
-- Run this query first in Supabase SQL Editor, then run
-- supabase-admin-annual-local-church-seed.sql as a separate query.

alter type public.nelpac_district add value if not exists 'ADMIN-ANNUAL';
