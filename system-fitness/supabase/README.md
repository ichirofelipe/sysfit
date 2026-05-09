# Supabase Workspace

This folder is the home for Sysfit's Supabase rollout.

Current migration direction:

- Supabase is the single source of truth
- no guest mode
- online-only app behavior
- no migration from legacy browser localStorage
- email/password plus Google auth
- email verification required

Suggested usage:

- `migrations/` for schema and RLS changes
- `functions/` for Edge Functions
- `policies/` for policy notes or extracted SQL policy helpers
- `seed/` for optional dev-only setup data

## Step 3 SQL

The exact SQL for Step 3 now lives in:

- [20260502_step3_base_schema.sql](C:/Users/IchiroFelipe/MyFiles/personal/projects/sysfit/system-fitness/supabase/migrations/20260502_step3_base_schema.sql)

If you're using the Supabase website directly:

1. Open your Supabase project
2. Go to `SQL Editor`
3. Create a new query
4. Paste the full contents of `20260502_step3_base_schema.sql`
5. Run it once

What this migration gives us:

- base player profile table
- progression, fatigue, mission progress, skill equip, equipment, adaptation, trust badge, weight log, sleep, device, and external workout tables
- automatic `profiles` + default state creation when a new auth user is created
- row level security on all user-owned tables
- owner-only policies for reads and writes

This is the schema foundation for Step 4 onward. The app still uses auth metadata as a temporary onboarding marker until we wire these tables into onboarding completion.
