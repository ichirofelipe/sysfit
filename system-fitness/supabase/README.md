# Supabase Workspace

This folder is the home for Sysfit's Supabase rollout.

## Achievement rewards (phase 97)

After phase 96, run [phase 97](migrations/20270219_phase97_achievement_rewards.sql) in the SQL Editor and release the updated client. It replaces the existing `hunter_path(text)` function and keeps the original milestone receipts. Already collected chapters stay collected. Previously earned trophies qualify for their new one-time rewards. A beta hunter who skipped the Rank D exam has no Rank D trophy objective unless they earned that trophy.

Each claim uses the signed-in hunter's verified progress. **Claim all** covers permanent achievements across all filters. Monthly crests and weekly clan chests remain separate. Rewards are recorded in the Forge wallet. Applying phase 97 again preserves claims and the beta switch.

## Beta signups (phase 96)

Run [phase 96](migrations/20270218_phase96_beta_starters.sql) in the Supabase SQL Editor after phase 95 and deploy the matching client. Accounts created from then on start at Rank D with 1,500 Gold and 15 each in Strength, Agility, Endurance, Speed and Stamina. Each first assessment replaces that stat's starting value. No assessments or exams are marked complete. Existing accounts, including those still in setup, keep their progress.

The beta stays active until explicitly disabled. **Only at the end of beta**, run the following command to restore the standard Rank E start for future accounts. Beta hunters keep their progress and remaining Gold.

```sql
alter table public.progression_state disable trigger sysfit_beta_signup;
```

## Voice Rooms and PvP after phase 90

Apply [phase 91](migrations/20270213_phase91_personal_voice_rooms.sql) for [personal Voice Rooms](HUNTER_ROOMS.md), then [phase 92](migrations/20270214_phase92_pvp_rank_and_rewards.sql) for PvP and Arena rewards. Phase 92 expires old waiting rooms. Hunters in active matches keep their original stats, entry fees and settlement.

Next apply [phase 93](migrations/20270215_phase93_voice_room_seats.sql) for reserved seats, seat mutes and session admins. The migration seats any unseated hosts and preserves existing seat choices. Muted occupants retain their seats and receive listener-only audio permissions. The existing voice function consumes the updated grant.

If the SQL Editor showed `42P01 relation "public.hunter_personal_rooms" does not exist` after Phase 92 succeeded, run the complete updated Phase 93 script in a new query. It includes the missing Phase 91 room setup and can be retried without resetting purchases, PINs or live seats. Skip Phase 91 after this repair because it installs an older version of the room function. Leave an already successful Phase 92 in place.

Apply [phase 94](migrations/20270216_phase94_hunter_tokens.sql) before releasing the matching client. Existing Token balances and gear prices stay unchanged. Unclaimed milestone rewards switch from Tokens to 50 Gold per Token. Rank exams and ordinary trials retain their Gold rewards. The first qualifying Dungeon Gate, clan raid and public PvP win each award one Token per week. The weekly receipts are private and available through `weekly_tokens()`. Check the [wallet rules](../README.md) for eligibility.

Apply [phase 95](migrations/20270217_phase95_clan_voice_room.sql) after Phase 94 and release the matching client. New clans cost 1,000 Gold. Existing clans keep their members and president, and start without a VP. Clan rooms have ten speaker seats. Leadership and VP changes release reserved seats automatically. Phase 95 replaces the Phase 93 room function.

The server uses the higher of the hunter's earned rank and the rank reached by their five-stat total. Each threshold equals the sum of that exam's five minimums. Unmeasured stats use the same starting values as combat. This keeps strong hunters in their equivalent bracket even when they postpone an exam. Their profile rank stays unchanged.

| PvP rank | Stat total | Entry in Gold | 1v1 prize | 8-player prize |
| --- | ---: | ---: | ---: | ---: |
| E | 0 | 10 | 20 | 80 |
| D | 75 | 15 | 30 | 120 |
| C | 145 | 20 | 40 | 160 |
| B | 305 | 30 | 60 | 240 |
| A | 510 | 40 | 80 | 320 |
| S | 820 | 60 | 120 | 480 |
| SS | 1,020 | 80 | 160 | 640 |
| SSS | 1,215 | 100 | 200 | 800 |
| Monarch | 1,415 | 150 | 300 | 1,200 |

Live matches, private codes and seven-day duels require matching PvP ranks. Live rooms recheck ranks before charging. Public matchmaking offers PvP ranks E through C free AI practice after 20 seconds alone. Accepting ends the search and cancels any intended stake. AI opponents use simulated timing and rank-based stats in Hunter mode, fixed stats in Equal mode and a preselected rep target in Fitness Duel. Only human games can transfer Gold.

Arena coin icons mark remaining Gold opportunities. Trial rewards follow the daily and weekly reset windows. Rune Recall and Dungeon Gates use the remaining amounts returned by the journal. Run `npm run test:run -- supabase/tests/pvp-ranks.test.mjs supabase/tests/multiplayer.test.mjs` to check the database rules.

## Rank progression after phase 88

Apply [phase 89](migrations/20270211_phase89_rank_progression.sql) once after phase 88, followed by [phase 90](migrations/20270212_phase90_rank_exams.sql). Release the matching client so previews agree with the server. Phase 90 updates the targets for new rank exams and dungeon waves. Rank D requires 15 in each of the five stats and starts with 10 squats, 5 push-ups and a 15-second plank. Existing exams retain their issued stages. Existing assessments finish on their original scale. Completed scores and ranks stay in place until the hunter retests or earns a promotion. New measurements on the 300-point scale average only with the last matching test and method. The Speed squat alternative stays at 20.

Check the [exam and dungeon table](../README.md#rank-exams-and-hunter-stats) in Arena. A hunter with 5 Speed should face one attack per turn in the E gate. At the Monarch gate, the boss has 348 Speed. Use `npm run test:run -- supabase/tests/rank-progression.test.mjs supabase/tests/gameplay.test.mjs` for local checks.

### Retrying a failed phase 89

If the full phase 89 script returned `P0001 Unexpected rank exam format` or `P0001 Unexpected rating calculation`, the transaction failed. Open a new SQL Editor query and paste the complete [corrected phase 89 file](migrations/20270211_phase89_rank_progression.sql) from this workspace. The corrected file contains `CREATE OR REPLACE FUNCTION public.hunter_assessment_78` and has no `Unexpected rating calculation` check. Run the entire file, then run [phase 90](migrations/20270212_phase90_rank_exams.sql) separately. Skip phase 89 if it already committed successfully.

Phase 89 installs the project definitions for `measurement_records`, `hunter_assessment_78`, `dungeon_gate` and `pvp_room`. If your deployment has custom edits to these functions, review those differences before applying the migration.

After phase 90, run this read-only check as the migration owner. The expected result is `15`, `15`, and `{10,5,15}`.

```sql
select physical, quick, goals from public.rank_exam_plan('D');
```

## Camera setup after phase 87

Apply [phase 88](migrations/20270210_phase88_camera_stage_setup.sql) before releasing this client. The camera calls `prepare_arena_stage` during the starting hold after the hand check and after each rest. This sets a server timestamp for the expected stage. It requires a verified attempt and an expired rest. A prolonged setup can refresh the timestamp before scoring begins. Scoring still checks the four-minute trace, timing, gaps and duplicates. Benchmark timing now includes the pose check in the existing upload allowance.

On a phone, complete stage one, leave the frame during rest, then return after more than a minute. Confirm the next clock waits for a three-second hold and that only the new exercise counts. Check both a standing and a floor exercise.

## Profile posts after phase 86

Apply [phase 87](migrations/20270209_phase87_hunter_posts.sql) before releasing the updated client. The existing `feed_page` function accepts a new `author` filter and an `author_id`. It uses the caller's permissions and excludes clan posts. It works independently of the game stats directory. The original filters and cursor format still work.

## Outdoor Speed and skill perks after phase 84

1. Apply [phase 85](migrations/20270207_phase85_outdoor_speed.sql) and release the matching client together. Older clients must update to begin a new official Speed test. Existing scores and tests in progress keep their original rules. New camera squats use version 3 and runs use version 4. A daily limit applies across both.
2. Apply [phase 86](migrations/20270208_phase86_skill_perks.sql) to enable the new workout XP rates and solo gate bonuses. The migration checks the expected training and dungeon functions before patching. Existing fights keep their entry stats. Existing equipped identities remain equipped.

Test a one-minute outdoor run on a physical phone before release. Check denied permission, poor reception, the start and finish tones, switching away and returning, and the next daily reset. The server checks timing, the halfway sample prefix, reported GPS accuracy, distance changes and duplicate recordings. It receives elapsed milliseconds, cumulative centimetres and accuracy in decimetres. It cannot prove that a phone was carried by a runner. Coordinates stay on the device.

## Hunter Rooms after phase 83

Follow the [database, LiveKit, moderator and test instructions](HUNTER_ROOMS.md). The new function uses the signed-in hunter's database permissions. Keep LiveKit credentials in Edge Function secrets.

## SYSFIT 1.0.46 after phase 81

Apply [phase 82](migrations/20270204_phase82_multiplayer.sql) once in Supabase SQL Editor. Deploy the web build or install the updated client on all participating devices. Existing seven-day Hunter Duels and ratings are independent.

* Public matches pair hunters by game, rules and entry fee. Private rooms use a ten-character code and are always free. One active room per account. Open any multiplayer mode to resume.
* Both players have five seconds to strike and five seconds to defend per exchange. The server uses arrival time, with the client estimating latency. Ten exchanges per fight, with two consecutive idle exchanges counting as a forfeit. Battle Royale runs four simultaneous opening fights, then two semifinals and a final. HP resets between rounds. Higher remaining HP percentage wins, then total timing accuracy. Exact ties eliminate both hunters in a bracket.
* Fitness Duel gives each player 75 seconds to begin, then 60 seconds of squats or push-ups with a camera checkpoint. Only motion samples go to the server. The scores remain hidden from the opponent until settlement.
* Gold entry is optional in public matches. All seats must be ready and funded before the transaction debits the displayed fee. The winner takes the full pool. Draws, no winner or fewer than two participants playing refund the entries. Check wallet events for PvP entry, PvP victory and PvP entry refund.
* The room RPC advances timers on requests. Participants poll while visible. After a total disconnect, returning to the room advances it, and other lobby traffic also settles overdue games. No scheduler is required. The app uses server timestamps and snapshots rather than continuous WebSocket connections.

Before public rollout, test free matches on two devices using different networks, then run a full eight-device bracket. Inspect server timing, camera permission flow, reconnects and wallet history before enabling broad use of paid games. Camera checks cannot verify identity.

## SYSFIT 1.0.45 after phase 80

Apply [phase 81](migrations/20270203_phase81_starter_stats.sql) once in the SQL Editor. New hunters start with 5 in each physical stat. Existing Rank E starter values are updated only for unmeasured stats. Completed results, including zeros, keep their value. New Dungeon Gates fights use these defaults until each stat is measured. No test results or rank qualifications are granted.

## SYSFIT 1.0.42 after phase 79

Install the updated client and apply [phase 80](migrations/20270202_phase80_rating_balance.sql) once in the Supabase SQL Editor. The new app supports the old official timer until the database upgrade. Earlier clients need an update to start a new official Speed test after the migration.

| Assessment | Previous full score | New full score |
| --- | --- | --- |
| Speed | 18 squats in 30 seconds | 35 squats in 45 seconds |
| Agility | 40 correct moves | 44 correct moves |

The Speed checkpoint moves to 22.5 seconds. Agility still ends at three misses and keeps survival time as the personal best. Strength, Endurance, Stamina and championship events are unchanged.

Existing attempts finish under their original rules. Previous ratings stay in place until reassessment. The first result under the new rules sets a fresh rating for that attribute. Later ratings average the two latest test scores under those rules. Speed records keep separate bests for the two durations. The daily limit stays in effect.

After upgrading, open Assessment and check that official Speed shows 45 seconds and Agility lists 44 correct moves. The local integration tests cover upgrading during an active test, scoring, records and server timing.

```sh
npm run test:run -- supabase/tests/rating-balance.test.mjs supabase/tests/boxing.test.mjs src/test/assessment-ui.test.tsx
```

## SYSFIT 1.0.29 after phase 74

Apply [phase 75](migrations/20270128_phase75_measurements.sql) once in the Supabase SQL Editor after phase 74. Deploy with the matching app. Older clients can read results but cannot initiate a new five-stage assessment. An already-open battery can finish during its original 45-minute window. There is no reset. To confirm the upgrade, run

```sql
select to_regprocedure('public.measurement_records(uuid)') is not null as records_installed,
  has_function_privilege('authenticated','public.hunter_assessment(jsonb)','execute') as individual_access,
  not has_function_privilege('authenticated','public.hunter_assessment_70(jsonb)','execute') as legacy_private;
```

All three values should be true. See [measurement rules and release checks](../docs/assessments-1.0.29.md).

## SYSFIT 1.0.15 after 1.0.14

Run [phase 68](migrations/20270121_phase68_timing.sql) once after phase 67. Confirm "SYSFIT 1.0.15 precision combat installed" and deploy the matching app. Dungeon Gates requires protocol 4. Active saves receive timing stats on their next sync. An existing incoming hit keeps its original clock, and an existing weapon turn gets a fresh timer. Previous skill cooldowns and stored counters are cleared. No account reset is required.

## SYSFIT 1.0.14 after 1.0.13

Run [phase 67](migrations/20270120_phase67_waves.sql) after phase 66 in Supabase SQL Editor. Check for "SYSFIT 1.0.14 dungeon waves installed". Deploy with the updated app. Dungeon Gates now requires combat protocol 3. Solo bests and pending saves are retained, with new three-wave bests stored separately. No account reset is needed.

## SYSFIT 1.0.13 after 1.0.12

Run [phase 66](migrations/20270119_phase66_defense.sql) in the SQL Editor after phase 65. Check for "SYSFIT 1.0.13 timed defense installed". Deploy the matching app with this RPC change. Dungeon Gates requires combat protocol 2. The update preserves previous saves, records, keys, gear and balances. No reset is needed. A pending enemy strike is settled once on defense or on the first sync after expiry.

## SYSFIT 1.0.11 after 1.0.10

Apply [phase 65](migrations/20270118_phase65_dungeon.sql) once after phase 64. Version 1.0.10 had no migration. Run the whole file in the Supabase SQL Editor and check for "SYSFIT 1.0.11 Dungeon Gates installed" before shipping the new client. This adds private resumable fights, personal bests, daily key usage, companion credits and full workout bonuses. It keeps existing gear and balances. No account reset is required.

## SYSFIT 1.0.9 after 1.0.8

Apply [phase 64](migrations/20270117_phase64_warden.sql) once after phase 63. Run the whole file in the SQL Editor and check for "SYSFIT 1.0.9 Warden progression installed". The Forge counts historical qualifying weeks on access and checks the victory threshold before crafting. Wallet balances, daily rewards and existing gear are preserved.

## SYSFIT 1.0.8 after 1.0.7

Run [phase 63](migrations/20270116_phase63_cosmetics.sql) once as a single SQL Editor query after phase 62. Look for "SYSFIT 1.0.8 cosmetics installed". It adds 16 Gold purchases, expands the portrait options and enables new sigils on the Arena board. It keeps existing balances, ownership, rank and profile settings.

## SYSFIT 1.0.7 after 1.0.6

Run [the portrait upgrade](migrations/20270115_phase62_portraits.sql) once in the SQL Editor as a single query before installing the new Android build. Check for "SYSFIT 1.0.7 portraits installed". It preserves uploaded photos, pinned artwork and existing purchases. The separate admin reset is optional and never runs during an upgrade.

## SYSFIT 1.0.6 after 1.0.5

If the project is on phase 49, apply the 1.0.5 upgrade below first. Back up the database and run [the integrity migration](migrations/20270114_phase60_61_integrity.sql) as one query in Supabase SQL Editor. Look for "SYSFIT 1.0.6 integrity installed" before distributing the new app. The new client reads Hall of Fame positions and clan totals from the upgraded database.

- Existing settled duels supply each hunter's rating changes and personal scoring credit. A completed duel counts toward the 50 Gold milestone only if the claimant scored. Already paid rewards stay paid.
- Deletion settles expired duels and keeps each remaining player's own result. Unfinished matches grant no credit. Closed championships retain anonymous placement counts by division and score. The open season still updates as players leave.
- Weekly clan training totals, participant counts and raid phases retain anonymous contributions. A survivor still has to contribute and claim the weekly rally before reset.
- The migration cannot reconstruct records erased before the upgrade. To rehearse the upgrade locally, run `npm run test:run -- supabase/tests/integrity.test.mjs` from `system-fitness`. The tests use disposable accounts in an in-memory database.

## SYSFIT 1.0.5 after phase 49

Run [the hunter upgrade](migrations/20270113_phase50_57_hunters.sql) once as a single query on a phase 49 project. The earlier rollout checker covers only phases 21–49. Keep a backup and rehearse the upgrade in staging. Install the database changes before distributing the new client. Existing users keep their balances, membership and history. The script removes the 13 known placeholder memberships with no user account and opens the leaderless starter clans. It does not reset accounts.

Verify the result **SYSFIT 1.0.5 installed**. If the connection drops, check the result before retrying.

```sql
select to_regclass('public.hunter_milestones') is not null as milestones,
       to_regprocedure('public.remove_my_account(text,uuid)') is not null as account_removal,
       to_regprocedure('public.clan_office(jsonb)') is not null as clan_office,
       to_regprocedure('public.chat_history(jsonb)') is not null as chat_history;
```

All four values should be true. Test with a disposable staging account. Upload an avatar and confirm deletion from Settings during a fresh session. Verify the avatar, profile, session and Auth identity disappear. A leader must transfer leadership or disband first. Avatar deletion runs through Storage before the transactional account removal, so a later failure can leave the account without its picture. Local database tests simulate managed Auth and Storage.

## Upgrading from phase 21 to 49

Run [the read-only rollout check](check_rollout.sql) in the target SQL Editor. The expected starting point has phase 21 detected and all 23 later files undetected. One marker per file can miss custom schema changes.

Back up the database and rehearse on a staging copy first. Pause app activity during the upgrade. Run the entire [phase 21 upgrade](SYSFIT-1.0.3-from-phase21.sql) once in a single query. This bundle replaces the 23 individual migrations for phases 22–49, including the phase 43 upgrade bundle. It credits eligible legacy equipment purchases and creates new wallet opening balances.

Expect `SYSFIT phase 49 verified`, then rerun the rollout check and confirm zero missing markers. On an error or a lost connection, check the rollout status again before retrying. Preserve existing tables and inspect the error for incompatible earlier changes.

Revision 2 handles the older `clan_a_id` / `clan_b_id` extension. It locks both legacy tables, checks their columns, dependencies and row visibility, and stops if either contains data. For the recognized empty layout it moves `clan_wars`, `clan_war_contributions`, `initiate_clan_war` and `contribute_to_clan_war` into the private `sysfit_legacy_wars` schema. These retired functions are archival copies only. The current app uses the new `public.clan_wars` and server-calculated contributions. If anything fails before commit, the transaction also rolls back the archive. Projects without this extension skip the archive step.

To regenerate the bundle from the original migrations, run `node supabase/local/phase21-upgrade.mjs` from the app directory. The generated SQL belongs outside the automatic migrations directory.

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
