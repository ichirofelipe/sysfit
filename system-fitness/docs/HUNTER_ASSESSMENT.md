# SYSFIT 1.0.16 pilot

## Installation

For a database already on phase 68, run `supabase/SYSFIT-1.0.16-from-phase68.sql` once in the Supabase SQL editor. It applies phases 69–71 together and checks the RPC permissions, rank exam trigger and Dungeon function before commit. Migration-managed projects can instead apply the three dated migration files in order. Use one installation method.

Install `android/releases/SYSFIT-1.0.16.apk` after the database update. Servers running these phases reject manual recalibration from older clients. Existing players retain their level, rank, balance, achievements, equipment, and old results. Existing fights keep their entry snapshot. New fights use a starter value of 10 for each physical attribute until the hunter finishes an assessment.

## What the pilot measures

Open Arena → Hunter Assessment. Only enable the camera once the phone is positioned for a side view. The test starts automatically after three seconds of stable framing. Each stage follows the server clock. A 45-second rest follows each of the first four stages. The assessment expires 45 minutes after starting. Interrupted checks can be retried without discarding earlier stages within that window.

| Check | Time | Game score before smoothing |
| --- | --- | --- |
| Strength | 45 s | 30 complete push-ups score 100 |
| Agility | 24 s | Mean response points across three randomized squat cues |
| Endurance | 60 s | A 55-second uninterrupted plank scores 100 |
| Speed | 30 s | 18 complete squats score 100 |
| Stamina | 60 s | 32 complete squats score 100 |

The game caps scores at 100 and averages the latest two measurements when both are available. Scores can go down. A fresh assessment can be taken after 14 days. Score eligibility lasts 60 days. Existing daily, weekly and Survival requirements still apply. Promotion always requires passing the next rank exam.

Discipline is computed separately from distinct days with successful camera trials in the last 30 days. Each day contributes five points up to 100. It has no exam minimum.

These thresholds are provisional game settings. The three squat checks capture different aspects of the same movement. Validate detection quality, accessibility and rank cutoffs with participants before competitive rollout. Camera angle samples are client-originated. Server timing, mid-stage sample checks and duplicate detection cannot establish identity or rule out a modified client. The service stores result history and fingerprints of the samples. Video stays on device.

## Training and equipment

One fully completed mission or eligible custom session earns training rewards each day, resetting at midnight UTC+8. Custom workouts require four main sets. Partial work and additional workouts stay in activity history. Focus can affect skill XP and workout selection. No workout grants physical attributes. A paid day advances that category's mastery and lets the hunter claim 10 additional Gold or a category buff before reset. Buffs replace each other, last 24 hours at most and consume one charge on each of three new Dungeon entries, including practice. The existing title modifier picker supports mastery titles for 5, 15, 30, 60, 100, 180 and 365 days in a category.

## Device checks before release

1. Create a new hunter. Verify onboarding has no manual score entry and the first exam opens the assessment. Verify existing hunters retain their possessions after upgrade.
2. Try denying camera access, interrupting a stage and returning from the background. Verify capture stops and the interrupted stage can be retried.
3. Compare counted movements with an observer across supported phones, lighting conditions, camera distances and body types. Include incomplete movements and multiple people in view. Record false counts, missed counts and framing failures.
4. Check that the cue and countdown are legible from the exercise position. Test on slow connections as well as Wi-Fi.
5. On a test account, complete an assessment. Verify score history, cooldown, active restrictions, exam eligibility and Dungeon attributes. Exercise both sides of each qualification threshold with fixtures.
6. Test both daily reward choices on separate days. Check expiry, the three-entry cap, and that practice and ranked exams never receive Dungeon buffs.
