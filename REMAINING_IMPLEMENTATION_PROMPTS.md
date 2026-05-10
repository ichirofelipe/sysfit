# SysFit — Remaining Implementation Prompts

These prompts cover all remaining work after the 6-area audit and implementation. Each prompt is self-contained and can be copy-pasted directly into a coding assistant.

## Recommended Order

1. **Prompt 1** — SQL Migration: S Rank Preview + Chat Messages + Profile Extended Fields
2. **Prompt 2** — Profile Edit: Supabase Persistence (replace localStorage-only save)
3. **Prompt 3** — TypeScript Build Verification & Fixes
4. **Prompt 4** — Final Output Summary + Manual Testing Checklist

---

# Prompt 1: SQL Migration — All New Tables & Columns

## Goal
Create a single Supabase migration file that adds all new database objects required by the 6-area feature audit. This covers: the `has_seen_s_rank_preview` column on `profiles`, the `chat_messages` table, and extended profile fields (`bio`, `pronoun`, `preferred_focus`) on `profiles`.

## Context
The React app has already been updated to use these database objects, but no SQL migration file has been created. The app code references:
- `has_seen_s_rank_preview` column on `profiles` (used in `supabasePlayerState.ts` ProfileRow type, line 24)
- `chat_messages` table (used in `services/supabaseChat.ts` — full Supabase CRUD + realtime)
- Profile fields `bio`, `pronoun`, `preferred_focus` that are saved to localStorage in `EditProfileScreen.tsx` but should eventually be persisted to Supabase

**Migration naming convention** used by this project: `YYYYMMDD_phaseNN_description.sql` (see existing files in `system-fitness/supabase/migrations/`). The latest migration is `20260509_phase18_social_graph_fatigue_auth.sql`.

**Existing `profiles` table schema** (from `20260502_step3_base_schema.sql`):
```sql
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text not null default 'Hunter',
  age integer not null default 0,
  sex text not null default 'other',
  height_cm integer not null default 0,
  weight_kg numeric(6,2) not null default 0,
  fitness_goal text not null default 'general',
  body_profile text not null default 'balanced',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
```

## Files to inspect
- `system-fitness/supabase/migrations/20260502_step3_base_schema.sql` — existing profiles table DDL
- `system-fitness/supabase/migrations/20260509_phase18_social_graph_fatigue_auth.sql` — latest migration (pattern reference)
- `system-fitness/src/services/supabaseChat.ts` lines 1–30 — SQL schema documented in header comments
- `system-fitness/src/services/supabasePlayerState.ts` lines 14–26 — ProfileRow type

## File to create
- `system-fitness/supabase/migrations/20260510_phase19_chat_profile_srank.sql`

## Required SQL content

```sql
-- Sysfit Phase 19 - Chat messages, S-rank preview flag, extended profile fields

begin;

-- ══════════════════════════════════════════════════════════════
-- 1. profiles: add has_seen_s_rank_preview flag
-- ══════════════════════════════════════════════════════════════
alter table public.profiles
  add column if not exists has_seen_s_rank_preview boolean not null default false;

-- Mark existing users who have completed onboarding as having already seen it
-- (prevents the S Rank preview from showing to returning users)
update public.profiles
  set has_seen_s_rank_preview = true
  where onboarding_completed_at is not null;

-- ══════════════════════════════════════════════════════════════
-- 2. profiles: add extended profile fields (bio, pronoun, preferred_focus)
-- ══════════════════════════════════════════════════════════════
alter table public.profiles
  add column if not exists bio text not null default '';

alter table public.profiles
  add column if not exists pronoun text not null default 'he/him'
  check (pronoun in ('he/him', 'she/her', 'they/them', 'custom'));

alter table public.profiles
  add column if not exists preferred_focus text not null default 'general'
  check (preferred_focus in ('strength', 'endurance', 'weight-loss', 'general'));

-- ══════════════════════════════════════════════════════════════
-- 3. chat_messages table
-- ══════════════════════════════════════════════════════════════
create table if not exists public.chat_messages (
  id uuid default gen_random_uuid() primary key,
  channel_type text not null check (channel_type in ('clan', 'friends', 'public')),
  channel_id text not null,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null,
  sender_rank text not null default 'E',
  message text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_chat_channel
  on public.chat_messages (channel_type, channel_id, created_at desc);

alter table public.chat_messages enable row level security;

-- Anyone authenticated can read chat messages
drop policy if exists "chat_messages_select_authenticated" on public.chat_messages;
create policy "chat_messages_select_authenticated"
  on public.chat_messages for select
  using (auth.role() = 'authenticated');

-- Users can only insert their own messages
drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
  on public.chat_messages for insert
  with check (auth.uid() = sender_id);

-- Users can delete their own messages
drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
  on public.chat_messages for delete
  using (auth.uid() = sender_id);

-- ══════════════════════════════════════════════════════════════
-- 4. Enable realtime for chat_messages
-- ══════════════════════════════════════════════════════════════
alter publication supabase_realtime add table public.chat_messages;

commit;
```

## Constraints
- Follow existing migration style: `begin; ... commit;` transaction wrapper
- Use `if not exists` / `if not exists` for idempotency
- Use `drop policy if exists` before `create policy` (pattern from phase 18)
- Include RLS policies for all new tables
- Do NOT modify any existing columns or constraints
- Do NOT drop any existing tables

## Verification
1. Run the migration in the Supabase SQL Editor (or via CLI `supabase db push`)
2. Verify `profiles` table has 3 new columns: `has_seen_s_rank_preview`, `bio`, `pronoun`, `preferred_focus`
3. Verify `chat_messages` table exists with correct schema
4. Verify RLS policies: `select * from pg_policies where tablename = 'chat_messages'`
5. Verify realtime: `select * from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages'`
6. Verify existing users who completed onboarding have `has_seen_s_rank_preview = true`

## Final output
Report: migration file path, tables/columns created, RLS policies applied, realtime status, any errors encountered.

---

# Prompt 2: Profile Edit — Supabase Persistence

## Goal
Update the Edit Profile screen to persist profile changes to Supabase (in addition to localStorage). Add a new `updateProfileFields()` function to `supabasePlayerState.ts` and call it from `EditProfileScreen.tsx`'s `handleSave()`.

## Context
Currently, `EditProfileScreen.tsx` saves profile data ONLY to localStorage under key `sysfit-profile-display`. The Supabase `profiles` table already stores `name`, `height_cm`, `weight_kg`, `fitness_goal`, and with the Phase 19 migration (Prompt 1) will also have `bio`, `pronoun`, and `preferred_focus`.

The existing pattern for Supabase profile updates can be seen in `markSRankPreviewSeen()` (simple update by user ID) and `completeSupabaseOnboarding()` (multi-field update on profiles table).

## Files to inspect
- `system-fitness/src/screens/profile/EditProfileScreen.tsx` — current component, especially the `handleSave()` function (line 81-89) and state variables (lines 70-79)
- `system-fitness/src/services/supabasePlayerState.ts` — existing ProfileRow type (lines 14-26), `markSRankPreviewSeen()` (lines 697-707), `completeSupabaseOnboarding()` (lines 460-490 for the profiles update pattern)
- `system-fitness/src/domain/types.ts` — UserProfile interface (lines 17-30)
- `system-fitness/src/lib/supabase.ts` — `getSupabaseBrowserClient`, `isSupabaseConfigured`
- `system-fitness/src/stores/useAuthStore.ts` — auth store with `currentUser`

## Files to modify
- `system-fitness/src/services/supabasePlayerState.ts` — add `updateProfileFields()` function
- `system-fitness/src/screens/profile/EditProfileScreen.tsx` — update `handleSave()` to call Supabase
- `system-fitness/src/domain/types.ts` — add `bio`, `pronoun`, `preferredFocus` to UserProfile (optional, for future use)

## Required changes

### 1. supabasePlayerState.ts — Add `updateProfileFields()`

Add this function BEFORE the final export line (`export { mapMetadataUser as mapSupabaseMetadataUser };`):

```typescript
/**
 * Update editable profile fields in Supabase.
 * Fields: name, height_cm, weight_kg, fitness_goal (preferred focus), bio, pronoun.
 * Non-destructive — only updates the fields provided.
 */
export async function updateProfileFields(
  userId: string,
  fields: {
    name?: string;
    heightCm?: number;
    weightKg?: number;
    fitnessGoal?: string;
    bio?: string;
    pronoun?: string;
    preferredFocus?: string;
  },
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const supabase = getSupabaseBrowserClient();

  // Map camelCase to snake_case for Supabase
  const updatePayload: Record<string, unknown> = {};
  if (fields.name !== undefined) updatePayload.name = fields.name.trim() || 'Hunter';
  if (fields.heightCm !== undefined) updatePayload.height_cm = fields.heightCm;
  if (fields.weightKg !== undefined) updatePayload.weight_kg = fields.weightKg;
  if (fields.fitnessGoal !== undefined) updatePayload.fitness_goal = fields.fitnessGoal;
  if (fields.bio !== undefined) updatePayload.bio = fields.bio;
  if (fields.pronoun !== undefined) updatePayload.pronoun = fields.pronoun;
  if (fields.preferredFocus !== undefined) updatePayload.preferred_focus = fields.preferredFocus;

  if (Object.keys(updatePayload).length === 0) return;

  const { error } = await supabase
    .from('profiles')
    .update(updatePayload)
    .eq('id', userId);

  if (error) {
    console.error('[profile] updateProfileFields error:', error.message);
    throw new Error(error.message);
  }
}
```

Also add `isSupabaseConfigured` to the imports from `'../lib/supabase'` if not already imported:
```typescript
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
```

### 2. EditProfileScreen.tsx — Update handleSave()

Add the import at the top of the file:
```typescript
import { updateProfileFields } from '../../services/supabasePlayerState';
```

Add a `saving` state:
```typescript
const [saving, setSaving] = useState(false);
```

Replace the current `handleSave()` function (lines 81-89) with:

```typescript
async function handleSave() {
  setSaving(true);

  // 1. Always persist to localStorage (fast, works offline)
  try {
    localStorage.setItem(
      PROFILE_DISPLAY_KEY,
      JSON.stringify({ name, title, bio, pronoun, focus, tracking }),
    );
  } catch { /* ignore */ }

  // 2. Persist to Supabase (async, best-effort — don't block navigation)
  if (currentUser?.id) {
    try {
      await updateProfileFields(currentUser.id, {
        name,
        heightCm,
        weightKg,
        fitnessGoal: focus,
        bio,
        pronoun,
        preferredFocus: focus,
      });
    } catch (err) {
      console.warn('[EditProfile] Supabase save failed, localStorage only:', err);
    }
  }

  setSaving(false);
  navigate(-1);
}
```

Update the save button to show saving state:
- Find the save button element (look for `handleSave` in onClick)
- Update its text to show `{saving ? 'Saving...' : 'Save'}` (or equivalent)
- Disable it while saving: `disabled={saving}`

### 3. ProfileRow type update (supabasePlayerState.ts)

Extend the `ProfileRow` type (lines 14-26) to include the new columns so future reads work:

```typescript
type ProfileRow = {
  id: string;
  name: string;
  age: number;
  sex: string;
  height_cm: number;
  weight_kg: number;
  fitness_goal: string;
  body_profile: string;
  onboarding_completed_at: string | null;
  has_seen_s_rank_preview: boolean | null;
  bio: string | null;           // NEW
  pronoun: string | null;       // NEW
  preferred_focus: string | null; // NEW
  created_at: string;
};
```

Note: The SELECT queries in `readSupabaseUserProfile()` will need the new columns added to their select strings too. Find all `.select(` calls that query profiles and add `bio, pronoun, preferred_focus` to the column list.

## Constraints
- Keep localStorage as primary fast-path (offline-first)
- Supabase save is best-effort — never block navigation if it fails
- Do NOT break existing `readProfile()` or `readSupabaseUserProfile()` behavior
- Do NOT change the ProfileDisplay localStorage schema (it stores `title` and `tracking` which are NOT in Supabase — that's fine)
- Use the same Supabase client pattern as existing functions
- TypeScript strict mode — no `any` types

## Verification
1. `npx tsc --noEmit` — no TypeScript errors
2. `npm run dev` → navigate to `/profile/edit`
3. Change name, bio, height, weight, focus → click Save
4. Check Supabase dashboard → `profiles` table → user's row should reflect the changes
5. Refresh the app → profile should load from Supabase with updated values
6. Disable network → edit and save → should save to localStorage silently (no crash)
7. No console errors except the expected Supabase warning when offline

## Final output
Report: files changed, function signatures added, what was preserved, Supabase integration status, any caveats.

---

# Prompt 3: TypeScript Build Verification & Fixes

## Goal
Run the TypeScript compiler in check mode across the entire project and fix any type errors introduced by the 6-area feature audit changes.

## Context
Multiple files were modified or created during the 6-area feature audit:
- S Rank Preview: `domain/types.ts`, `supabasePlayerState.ts`, `SRankPreviewScreen.tsx`, `router.tsx`, `AuthCallbackScreen.tsx`, `SplashScreen.tsx`
- Chat: `supabaseChat.ts` (new), `FloatingChat.tsx` (rewritten)
- Mission Board: `MissionBoardScreen.tsx` + `.module.css`
- Edit Profile: `EditProfileScreen.tsx` + `.module.css` (rewritten)
- Clan: `supabaseSocial.ts`, `ClanCreationScreen.tsx` (rewritten)

If Prompt 2 (Profile Edit Supabase Persistence) was implemented, also check `updateProfileFields()` in `supabasePlayerState.ts`.

## Files to inspect
- `system-fitness/tsconfig.json` — compiler options (strict mode, jsx, paths)
- All files listed above in context

## Steps

### Step 1: Run the type checker
```bash
cd system-fitness
npx tsc --noEmit
```

### Step 2: If errors appear, fix them one by one

Common expected issues and fixes:

**A. `supabaseChat.ts` — `RealtimeChannel` import**
If `@supabase/supabase-js` doesn't export `RealtimeChannel` at the top level:
```typescript
// Fix: import from the correct path
import type { RealtimeChannel } from '@supabase/supabase-js';
// If that doesn't work, try:
// import type { RealtimeChannel } from '@supabase/realtime-js';
```

**B. `FloatingChat.tsx` — `channelRef` type**
The `useRef` for the realtime channel might need explicit typing:
```typescript
const channelRef = useRef<ReturnType<typeof subscribeToChatChannel>>(null);
```
This should resolve to `RealtimeChannel | null`.

**C. `SRankPreviewScreen.tsx` — Missing component imports**
Verify these components are exported from `src/components/index.ts`:
- `RankSigil`, `HighTierStatsPanel`, `ScanLines`, `CornerBrackets`

**D. `ClanCreationScreen.tsx` — `ClanMembership` type**
Verify `ClanMembership` is exported from `src/domain/types.ts`. If not, check if it's defined elsewhere or inline the type:
```typescript
type ClanMembership = 'open' | 'invite-only';
```

**E. `EditProfileScreen.tsx` — `RankBadgeImg` component**
Verify `RankBadgeImg` is exported from `src/components/index.ts`.

**F. `router.tsx` — `resolveAuthenticatedPath` usage**
The function takes 2 params. Verify ALL call sites pass both arguments:
- `router.tsx` — in `PublicOnlyGate` and `RequireCompletedOnboardingGate`
- `AuthCallbackScreen.tsx` — in the navigate call
- `SplashScreen.tsx` — in the routing logic

**G. `supabaseSocial.ts` — `normalizeRank` and `RANK_ORDER`**
Verify these are defined in the file or imported. `normalizeRank` should return a `Rank` type. `RANK_ORDER` should be `Rank[]`.

### Step 3: If you added `updateProfileFields()` (Prompt 2), verify:
- `isSupabaseConfigured` is imported in `supabasePlayerState.ts`
- The function signature matches what `EditProfileScreen.tsx` calls
- No implicit `any` in the `updatePayload` object

### Step 4: Run final check
```bash
npx tsc --noEmit
```
Must output zero errors.

### Step 5: Verify dev server starts
```bash
npm run dev
```
Confirm no build errors in the terminal output.

## Constraints
- Fix ONLY type errors — do not refactor working code
- Do not change any runtime behavior while fixing types
- Do not add `@ts-ignore` or `@ts-expect-error` comments — fix the actual type
- Do not weaken types (e.g., don't change `Rank` to `string` to avoid errors)
- If a fix requires changing a type definition, verify it doesn't break other consumers

## Verification
1. `npx tsc --noEmit` exits with code 0
2. `npm run dev` starts without errors
3. No `@ts-ignore` or `any` casts added
4. All existing tests still pass (if any exist): `npm test -- --run` or `npx vitest run`

## Final output
Report: number of errors found, each error (file + line + message), the fix applied, and final clean build confirmation.

---

# Prompt 4: Final Output Summary + Manual Testing Checklist

## Goal
Produce the comprehensive final output summary that was requested for the 6-area feature audit. This is a documentation-only prompt — no code changes.

## Context
The user's original request specified this exact output format for the final deliverable. All 6 feature areas have been implemented. This prompt gathers the status of everything and produces the definitive summary.

## Information to gather (read-only)

Read each of these files and confirm their current state:

1. `system-fitness/src/domain/types.ts` — confirm `hasSeenSRankPreview` on UserProfile
2. `system-fitness/src/services/supabasePlayerState.ts` — confirm `markSRankPreviewSeen()`, `updateProfileFields()` (if added), ProfileRow type
3. `system-fitness/src/screens/onboarding/SRankPreviewScreen.tsx` — confirm exists with full implementation
4. `system-fitness/src/app/router.tsx` — confirm `resolveAuthenticatedPath` takes 2 params, S rank route exists
5. `system-fitness/src/screens/auth/AuthCallbackScreen.tsx` — confirm passes `hasSeenSRankPreview`
6. `system-fitness/src/screens/splash/SplashScreen.tsx` — confirm passes `hasSeenSRankPreview`
7. `system-fitness/src/services/supabaseChat.ts` — confirm full implementation (fetch, send, subscribe, unsubscribe)
8. `system-fitness/src/components/FloatingChat/FloatingChat.tsx` — confirm real Supabase integration, no dummy data
9. `system-fitness/src/screens/missions/MissionBoardScreen.tsx` — confirm animated exam card (examOuter, examSweepBorder)
10. `system-fitness/src/screens/missions/MissionBoardScreen.module.css` — confirm dangerSweep + dangerPulse keyframes
11. `system-fitness/src/screens/profile/EditProfileScreen.tsx` — confirm pronouns, bio, height/weight, focus, tracking, danger zone
12. `system-fitness/src/services/supabaseSocial.ts` — confirm rank validation in createClan
13. `system-fitness/src/screens/social/ClanCreationScreen.tsx` — confirm rank gating UI

Then run:
```bash
cd system-fitness && npx tsc --noEmit
```

## Required output format

Produce a markdown document with these exact sections:

### Section 1: Issues Found (per area)
For each of the 6 areas, list what was found wrong/missing during the audit:
- Area 1 (S Rank Preview): [what was wrong]
- Area 2 (Real-Time Chat): [what was wrong]
- Area 3 (Rank Mission Animation): [what was wrong]
- Area 4 (Edit Profile): [what was wrong]
- Area 5 (Rank Up Animation): [what was found]
- Area 6 (Clan Functionality): [what was wrong]

### Section 2: Changes Made
For each file, list: path, action (new/modified/rewritten), summary of changes.

### Section 3: Database Changes Required
Full SQL migration content. Note whether it has been applied or still needs to be run.

### Section 4: Remaining Future Work
Items that were intentionally deferred:
- Clan chat channel: needs real clan membership data to resolve channel IDs
- Friends chat: needs friend system implementation
- Profile edit → Supabase sync: needs Prompt 2 to be completed (or confirm it was done)
- Tracking toggles: currently cosmetic, need sensor API integration
- Danger zone buttons: "Reset Calibration" and "Delete Account" need backend handlers
- Attachment button in chat: cosmetic only, no file upload implementation

### Section 5: Manual Testing Checklist
```
[ ] S Rank Preview shows ONCE for new users after email confirmation
[ ] S Rank Preview does NOT show for returning users
[ ] S Rank Preview does NOT show before email confirmation
[ ] S Rank Preview "Continue" button navigates to /onboarding/profile
[ ] Public chat: messages load from Supabase
[ ] Public chat: sending a message persists to Supabase
[ ] Public chat: real-time messages appear without refresh
[ ] Clan chat tab shows "coming soon" empty state
[ ] Friends chat tab shows "coming soon" empty state
[ ] Chat head appears on all main screens
[ ] Chat head is hidden during active sessions (/session/*)
[ ] Rank exam card has animated sweeping border (dangerSweep)
[ ] Rank exam card has pulsing red inner glow (dangerPulse)
[ ] Rank exam card has hexagonal "!" icon
[ ] Rank exam card has ENTER EXAM button that navigates correctly
[ ] Edit Profile: pronouns selector works (4 options)
[ ] Edit Profile: bio has 180 char max with counter
[ ] Edit Profile: height/weight inputs are editable numbers
[ ] Edit Profile: preferred focus 2x2 grid selection works
[ ] Edit Profile: tracking toggles switch on/off
[ ] Edit Profile: danger zone buttons are visible
[ ] Edit Profile: save persists to localStorage
[ ] Edit Profile: save persists to Supabase (if Prompt 2 done)
[ ] Rank up animation: confirmed at parity (no changes needed)
[ ] Clan creation: users below Rank A see error banner
[ ] Clan creation: create button is disabled for ineligible users
[ ] Clan creation: Rank A+ users can fill form and submit
[ ] Clan creation: service validates rank before DB insert
[ ] App builds without TypeScript errors (npx tsc --noEmit)
[ ] App starts without runtime errors (npm run dev)
```

### Section 6: Confirmations
- [ ] No existing features were broken
- [ ] All changes use TypeScript (no `any` casts, no `@ts-ignore`)
- [ ] All styling uses CSS Modules (no inline stylesheets, no global CSS pollution)
- [ ] No new dependencies were added
- [ ] All Supabase interactions use the existing client pattern (`getSupabaseBrowserClient`)
- [ ] RLS policies are defined for all new tables
- [ ] Realtime is enabled for chat_messages

## Constraints
- This is a READ-ONLY documentation prompt — no code changes
- Be factual — only report what you actually verified by reading files
- If something is NOT done, say so clearly (don't mark it as done)

## Final output
The complete markdown document as described above.

---

# END OF PROMPTS
