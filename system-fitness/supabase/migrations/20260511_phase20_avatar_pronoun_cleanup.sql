-- Sysfit Phase 20 - Avatar upload support, pronoun cleanup, display preference

begin;

-- =============================================================
-- 1. profiles: add avatar_url and display_mode columns
-- =============================================================
alter table public.profiles
  add column if not exists avatar_url text;

alter table public.profiles
  add column if not exists display_mode text not null default 'rank'
    check (display_mode in ('rank', 'avatar'));

-- =============================================================
-- 2. profiles: fix pronoun constraint (remove 'custom' option)
-- =============================================================
-- Drop the old constraint that includes 'custom'
alter table public.profiles drop constraint if exists profiles_pronoun_check;

-- Migrate any existing 'custom' values to 'they/them'
update public.profiles set pronoun = 'they/them' where pronoun = 'custom';

-- Re-add the constraint without 'custom'
alter table public.profiles
  add constraint profiles_pronoun_check
    check (pronoun in ('he/him', 'she/her', 'they/them'));

-- =============================================================
-- 3. Supabase Storage: avatar bucket
--    NOTE: Storage bucket creation must be done via the
--    Supabase dashboard or the management API, not via SQL.
--    The bucket should be named 'avatars' with public access.
--
--    Dashboard steps:
--    1. Go to Storage > New Bucket
--    2. Name: avatars
--    3. Public: Yes
--    4. File size limit: 5 MB
--    5. Allowed MIME types: image/jpeg, image/png, image/webp
-- =============================================================

-- Storage RLS policies for the avatars bucket
-- (These will only work after the bucket is created via dashboard)

-- Users can upload to their own folder: avatars/{user_id}/*
create policy "Users upload own avatars"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Public read access to all avatars
create policy "Public avatar read"
  on storage.objects for select
  using (bucket_id = 'avatars');

-- Users can update/replace their own avatars
create policy "Users update own avatars"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Users can delete their own avatars
create policy "Users delete own avatars"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;
