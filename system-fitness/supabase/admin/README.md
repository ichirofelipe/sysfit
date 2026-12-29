# Manual reset of all SYSFIT hunters

This directory is outside the migration chain. Do not deploy these scripts as migrations or expose them through a client RPC.

## Before running

Use [reset_all_hunters.sql](reset_all_hunters.sql) on the intended SYSFIT project (tested through phase 74, version 1.0.22). Take a restorable backup, ask players to finish pending workouts, and pause play until verification finishes. Unsubmitted workouts on a device cannot be saved after their registered plan is removed.

## What the reset changes

Every hunter returns to Level 1, Rank E and 0 XP. Physical stats and fatigue start at database defaults. The reset removes game workout logs, tracked weights, missions, achievements, training cycles, skills, Arena records, rivals and ratings, Season Pass and championship history including anonymous standings, assessments, active boosts, Dungeon Gates, raid progress, Forge inventory, currency balances, wallet history and Rune Recall progress. Clan members and leaders stay in place. Clan progression returns to Patrol, completed wars are removed and current or future wars start at zero.

Auth users, profiles, completed onboarding, movement restrictions, equipment, training preferences, imported health data, subscriptions and shop cosmetics stay in place. Removing Stealth switches off sharing for those players to keep them private. Social content, historical rank labels in old posts and chats, follows, blocks and reports remain. Some social features require regaining their normal rank thresholds. Existing historical posts are not proof of current progress.

## Recovery snapshot

The confirmed run creates an administrator-only schema named `sysfit_reset_<UTC timestamp>` in the same transaction. It contains row copies of the affected gameplay tables, relevant notifications and sharing settings, with no Auth credentials. Keep the returned `backup_schema` name. The snapshot is private, contains player data and persists until removed by a database administrator. Use it for recovery only. Review retention and remove the snapshot when recovery is no longer needed. This is a data snapshot without constraints or triggers. Restore or reconcile affected rows in a test database first, keeping newer account and privacy changes intact.

## Running in Supabase SQL Editor

1. Run the entire file with the default `PREVIEW`. It reports counts without changing persistent data. Verify the project and the number of accounts. Check `previous_level_13_rank_c` for the expected match.
2. In the editor only, replace `PREVIEW` on the `insert into pg_temp.sysfit_reset_request` line with the exact `next_confirmation` value. Keep the single quotes. Leave the two checks inside the function unchanged.
3. Run the whole file again. Confirm `verified_fresh` equals `accounts`. A failed transaction rolls back all changes. If the response is lost, run a fresh preview before considering a retry.
4. Have players sign out and sign in again. If an old device-only workout still appears, discard the stale local copy through Training. New workouts should start from Training.

The local regression test uses an isolated PostgreSQL database. Run `npm run test:run -- supabase/tests/resetHunters.test.mjs` from `system-fitness`.
