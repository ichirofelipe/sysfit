# System Fitness

System Fitness is a React, TypeScript and Capacitor training app backed by Supabase. The review uses [the v7 design](../sysfit/SystemFitness_GDD_v7.md) and the existing application rules. The main release risk was disagreement between local workout results and saved player progress.

## Rank exams and hunter stats

**Beta signups** start at Rank D with 15 in each physical stat and 1,500 Gold once [phase 96](supabase/README.md#beta-signups-phase-96) is installed. New hunters still need to measure all five stats and meet the usual requirements for Rank C. The table below shows the standard progression.

After phase 88, apply [phase 89](supabase/migrations/20270211_phase89_rank_progression.sql) and [phase 90](supabase/migrations/20270212_phase90_rank_exams.sql) in order, then release the matching client. **Arena → Rank exam → All rank exams** shows the full progression. Each circuit runs in the order shown. Each stat in a group must meet the indicated minimum. All five assessments must be less than 60 days old. Daily and weekly clears count across distinct UTC+8 periods.

| Rank | Squats / push-ups / plank by circuit | STR, STA, END | SPD, AGI | Other clears | Scout / elite / boss Speed |
| --- | --- | ---: | ---: | --- | --- |
| E | Starting rank | — | — | None | 6 / 7 / 8 |
| D | 10 / 5 / 15s | 15 | 15 | None | 15 / 17 / 19 |
| C | 15 / 10 / 25s | 35 | 20 | 1 daily | 20 / 23 / 25 |
| B | 25 / 15 / 40s | 65 | 55 | 2 daily | 55 / 62 / 69 |
| A | 35 / 22 / 60s | 110 | 90 | 3 daily | 90 / 101 / 112 |
| S | 35 / 25 / 60s → 45 / 30 / 90s | 180 | 140 | 4 daily, 1 weekly | 140 / 157 / 174 |
| SS | 40 / 30 / 75s → 55 / 40 / 105s | 220 | 180 | 2 weekly | 180 / 202 / 224 |
| SSS | 30 / 22 / 60s → 45 / 33 / 90s → 60 / 45 / 120s | 255 | 225 | 3 weekly | 225 / 252 / 279 |
| Monarch | 40 / 25 / 75s → 55 / 40 / 105s → 70 / 55 / 150s | 285 | 280 | 3 weekly, 9 Survival stages | 280 / 314 / 348 |

The 300-point test targets are 45 push-ups in 45 seconds for Strength, 50 squats in 60 seconds for Stamina, a 55-second plank within 60 seconds for Endurance, 60 correct shadow boxing moves for Agility and 300 metres in 60 seconds for Speed. Each completed test scores proportionally up to 300. The first result on the new scale starts a new average for that test. Earlier records and earned ranks stay intact. These are game balance settings awaiting playtesting.

Hunter Speed and Agility cap at 300 including gear and skill bonuses. Dungeon scouts match the rank’s Speed requirement from D onward. Elites add 12% and bosses add 24% to the scout value, rounded up. Monster Speed can exceed 300. The preview shows the Speed needed to prevent enemy combos when you are below that threshold.

## Camera starts and rest

Apply [phase 88](supabase/migrations/20270210_phase88_camera_stage_setup.sql) after phase 87 before releasing this client. For a camera trial, enable the camera, follow the hand prompts if shown, and hold the starting position for 3 seconds. A tone signals the start. The 45-second rest ends in a fresh pose check for the next exercise. You can sit, change position or step out of frame during rest and setup. Keep the app open and the camera running. In workouts without camera tracking, tap **Start next set** when ready.

## News, Voice Rooms and profiles

**News** opens on Latest. **Voice Rooms** sits beside it in the main navigation. Open **My posts** from News or Profile to publish updates, read replies or delete your posts. Tap a name or picture in News to see that hunter's public posts. The same likes and discussions appear in both places.

Apply [phase 87](supabase/migrations/20270209_phase87_hunter_posts.sql) after phase 86 before releasing this client. The new filter loads public posts by author, even when game stats are private. It excludes clan posts and respects blocks in both directions.

## Speed and skills

Apply [phases 85 and 86](supabase/README.md) after Hunter Rooms. The in-app header opens your profile from the selected photo, hunter icon or badge.

**Assessment → Speed** defaults to a 60-second outdoor run. A clear GPS signal starts the clock. Each metre earns one game point up to 300 at 300 m. The camera alternative earns one point per full squat in 45 seconds, capped at 20. This reaches the Speed requirement for ranks D and C. Rank B needs 55. Both methods share one official daily result. Saving a lower result can reduce your rating. Only tests using the same scoring rules are averaged. Earlier records remain available. Choose the private practice link for an unscored minute.

Only the built-in **Demo Hunter** (`demo@example.test` in the local demo) can open Skills during development. Other hunters see a locked card on their profile. Equipped skills retain their bonuses. Each skill adds a perk to solo Dungeon Gates. Gear and skill bonuses stack at entry and remain fixed until that fight ends. Strength, Speed and Stamina skills add 12%, 18% or 25% base workout XP for a matching focus, or 5% for other focuses. The first qualifying workout of the day earns XP. Streak perks keep their existing conditions. Wanderer unlocks through five different workout types. Skills have no effect on measured ratings, championship results or Versus combat.

## Arena categories

Arena opens on **Trials**. Select a rank exam to see the exercises and **Take Rank … exam**. When the exam is locked, the page lists the missing requirements. The back arrow returns to Arena. Other categories keep their own back links.

| Category | Activities |
| --- | --- |
| Trials | Rank exam, Daily trial, Weekly trial, Practice grounds, Survival and Hunter Assessment |
| Versus | Hunter Clash, Fitness Duel, Battle Royale and Hunter duels |
| Dungeons | Dungeon Gates, Boss raids and Rune Recall |
| Season | Championships and Season Pass |

The coin icon marks activities that still have Gold available. Apply [phase 92](supabase/migrations/20270214_phase92_pvp_rank_and_rewards.sql) after phase 91 for the updated journal, [PvP rank and stake rules](supabase/README.md#voice-rooms-and-pvp-after-phase-90) and AI practice. The Rank D demo hunter's stats put them in PvP rank C. In **Versus → Hunter Clash**, search for a match and choose **Play against AI** after 20 seconds alone.

The legacy Training board, missions, guided workouts and return workouts are hidden by default. Old mission and session bookmarks return to Arena. Assessment still provides access to movement restrictions. To build with the old workout screens, set `VITE_LEGACY_TRAINING=true` before starting Vite or building the app. The Training instructions below apply to that build. Changing this setting does not delete workout records.

## Voice Rooms

Open **Voice Rooms** at any rank. Rank E hunters see how to unlock rooms at Rank D. Joining is free. Buy one permanent personal room for 500 Gold to host public, PIN or invite-only sessions. Personal rooms have six regular seats and two main seats for the owner and one admin. Leaving as host ends the session. Each clan has a free, members-only room with eight regular seats and two reserved seats for the president and VP. Both room types hold 30 people and start with the mic off.

After phases 91 and 92, apply [phase 93](supabase/migrations/20270215_phase93_voice_room_seats.sql), [phase 94](supabase/migrations/20270216_phase94_hunter_tokens.sql) and [phase 95](supabase/migrations/20270217_phase95_clan_voice_room.sql) in order before releasing the updated client. The [Voice Rooms guide](supabase/HUNTER_ROOMS.md) includes voice service configuration, a two-browser demo and moderator setup.

## Release 1.0.43

News opens on Latest at every rank. Hunters can post, comment and like updates immediately. Scrolling loads older posts with a manual fallback. Events have their own filter. Chat and clans still require Rank D. Find Awakening in Arena and Hunter Journey under Profile → Achievements.

Profile → Overview shows the five physical stats. Arena activity counts days with a successful camera trial in the last 30 days. The existing bonus caps at 20 days and contributes to all-time and by-rank standings at assessment time.

This client includes the [phase 80 assessment update](supabase/README.md). Apply the migrations in order through phase 80 to enable the 45-second Speed assessment and 44-hit Agility target. The profile updates in 1.0.43 use the phase 80 database.

## Release 1.0.22

Run [phase 74](supabase/migrations/20270127_phase74_championships.sql) once after phase 73. The existing monthly trial points, crests, medals, claims, sharing preferences, and season history are now under Arena → Season Pass. Older references to championships in the release notes below describe that competition.

Arena → Championships is a separate monthly competition. Each hunter has three starts per event. Align for three seconds to start. Cancellation before alignment is free. Leaving or losing tracking after the start consumes the attempt. All events use the same camera rules within all divisions. The first start locks Open (E–B), Elite (A–S) or Apex (SS–Monarch) for the month. Score before the next month starts at 00:00 UTC+8.

- Strength and Speed count controlled push-ups and squats respectively during a 60-second window.
- Endurance records one continuous forearm plank. The client banks consecutive segments every 30 seconds and submits the final partial segment on release. An interruption can lose unsubmitted seconds.
- Survival counts completed rounds of squats, push-ups and a plank. Each leg has up to 45 seconds, with 15 seconds of rest and 60 seconds to start the next leg. The first targets are 5, 3 and 10 seconds. Each round adds 2, 2 and 5 up to 24, 20 and 35. Only complete rounds score.
- Overall requires positive scores in all four. For each event divide the hunter’s best by the division best, multiply by 1,000 and round. Sum the four values. A new best can change the live standings.

Each first-place finisher, including ties, earns an exclusive badge, title and frame at month close. Pin it first in Profile → Achievements → Trophies. Season and division results are retained in the Hall of Fame. Scores count anonymously when sharing is off, Stealth is on, a block is active, or an account is deleted. These settings never change places. No separate scheduled job is needed.

The server checks timing, a live sample prefix, replay fingerprints, movement restrictions and form. Video stays on device. This cannot establish identity or prove client integrity. Physical tests of form thresholds, camera coverage and connection reliability are still needed before a competitive rollout. Championship activity adds game fatigue and private history without granting exam credit, permanent stats or Season Pass points.

## Release 1.0.21

Apply [phase 73](supabase/migrations/20270126_phase73_chains.sql) after phase 72 and use the matching client for Dungeon Gates. Version 5 of the combat protocol keeps the current fight, HP and any defense deadline during upgrade. An already issued split strike finishes with the original damage. Earlier clients must update to resume.

Arena → Rank exam → All rank exams shows the requirements for each tier.

Attack and Defend are the only manual combat actions. Energy and Ultimate are retired. Companions automatically assist on the first successful hit when ready and rest for three hunter actions. Time Shift slows the marker and Bulwark reduces incoming damage. With the full Warden set, a parry followed by a gold attack shields the next enemy combo in that wave.

HP carries through all three waves. Only explicit healing and revival abilities restore HP within a run. For each wave the faster fighter gets one timed action per whole multiple of the slower fighter’s Speed. For example, 60 against 20 grants three actions. Zero counts as one for this division. Both sides use the same rule. Each hit can deal full damage. The first kill ends the sequence, and a hunter timeout forfeits the remaining attacks. One or more parries prime one counter for the next action. A shield covers the next enemy sequence.

Speed scales time per pass by the square root of (hunter Speed + 10) divided by (enemy Speed + 10), with the ratio inside the square root. Agility scales both blue and gold widths by 3 × (hunter Agility + 1) divided by (2 × hunter Agility + enemy Agility + 3). Equal attributes give baseline timing. There is no minimum width or fixed maximum marker speed. Extreme mismatches can produce windows shorter than a display frame or network jitter.

## Release 1.0.15

Install [phase 68](supabase/migrations/20270121_phase68_timing.sql) after phase 67, together with the updated client. Dungeon Gates now compares Speed for marker pace and Agility for timing zone width. Hunter Agility is the rounded average of Stamina and Discipline at entry. It does not add a separate training currency. Attack turns last four passes of the bar (normally 4 to 7.4 seconds). Enemy attacks still have one pass per hit.

| Zone | Attack | Defense |
| --- | --- | --- |
| Gold | Full damage, or twice weapon damage after a parry | Parry and arm Power attack for the next turn |
| Blue | Half damage rounded up | Dodge all damage |
| Outside or expired | Miss and face the enemy | Take the incoming hit |

A parry automatically changes the weapon button. Only a gold weapon hit cashes in the bonus. Using another action or timing out loses it. A double strike can prime one bonus. A missed companion action uses its cooldown, and a missed ultimate spends energy. Full shields still skip the defense prompt. Random basic criticals and random dodges have been removed. The Storm Falcon's special attack retains its damage multiplier.

The Arc Katana and Warden Greatsword now add 3 and 6 weapon damage. Warden Sentinel shields and grants 12 energy. Unavoided Feints from the Fallen Knight and Crush hits from the Abyss Commander now drain 15 and 30 energy respectively. The countdown runs during a retreat prompt. Pending deadlines are resolved on sync. Network timing can affect close taps.

## Release 1.0.14

Install [phase 67](supabase/migrations/20270120_phase67_waves.sql) after phase 66 and update the client. A new gate has three enemies. Beat the scout and elite to reach the boss. Between waves you recover up to 15% max HP and keep your energy and cooldowns. Only a boss win grants loot. The previous solo fights can still finish, with three-wave records tracked separately.

Hunters can enter one gate above their rank. Its enemies gain 35% HP and 20% damage. Damage from training still starts at 15 plus 1 per 10 Strength, capped at 45 base attack before equipment, crits, abilities and timing. Fitness exams remain the only way to increase rank.

Both meters can hesitate and reverse. Watch the actual marker. A fast enemy with at least twice your Speed splits its damage across two hits. Tap Defend separately for each blade. The follow-up comes from the opposite side. Either perfect parry primes the next counter. Crush penalties apply at most once per pair. A full shield covers both hits. The new balance is provisional pending device and player testing.

## Release 1.0.13

Install [phase 66](supabase/migrations/20270119_phase66_defense.sql) after phase 65 and upgrade the client together. Older clients will ask players to update when they open Dungeon Gates. Saved fights continue with a hunter turn.

In **Arena → Dungeon Gates**, time an attack, then watch the boss's red blade. Strike moves quickly, Feint pulls back and Crush takes longer to land. Tap **Defend** once in blue to take about 30% of the incoming damage and stop Crush effects. Gold prevents the whole hit and powers up your next move. Full shields and finishing blows skip the defense prompt. The attack bar loops, while each enemy strike only passes once. Missing the window, switching apps or leaving mid-strike lets the blow land. The server grades arrival time, so connection jitter can affect timing. The system reduced-motion setting removes camera shake, flashes and impact animations.

## Release 1.0.12

Arena opens on the mode picker. The promotion card shows the next qualification, and Dungeon Gates sits alongside it on desktop and just below it on mobile. Exam links open the details directly. Use **All modes** to return to the picker. The app uses the existing phase 65 database.

## Release 1.0.11

Install [phase 65](supabase/migrations/20270118_phase65_dungeon.sql) after phase 64 before updating the client.

Open **Arena → Dungeon Gates** for a turn-based boss fight. Choose any gate up to your earned rank, from E through Monarch. Read the boss's next move and tap an action as the marker crosses the gold zone. Guard to set up counters, use your companion, and spend full energy on an ultimate. Timing is graded on server arrival, so variable network delay can affect the result. Leaving via Arena saves the fight. Retreat ends it.

One key is free each day. Complete a full training session for a second. Each rewarded victory spends one key and pays 30 Gold, up to 60 Gold per day. Keys reset at midnight UTC+8. Defeat and retreat cost nothing. After spending your keys you can practice and improve your best turn count. Dungeon wins give no rank, raid progress or competitive points.

**Profile → Equipment** shows each item's effects. Gear and hunter stats are fixed when a battle starts. Strength adds attack, stamina adds health, speed improves critical hits and dodges, and discipline increases energy gain. The full Warden set unlocks Warden Burst, which also blocks the incoming attack.

| Equipped item | Full workout or companion bonus |
| --- | --- |
| Arc Katana | +5% workout XP |
| Veil Armor | +5% training Gold |
| Solar Wings | +10% companion progress toward awakening |
| Warden Helmet | +5% workout XP |
| Warden Armor | +10% training Gold |
| Warden Greatsword | +10% workout XP |

XP bonuses add together before rounding and exclude skill and mission XP. Gold bonuses apply to Gold earned from the workout. Solar Wings bank a tenth of a clear for each eligible growth event while worn with a companion. Every ten credits grant an extra clear at the next eligible awakening step, including the current clear if it earns the tenth credit. Mastery still requires its designated challenge.

## Release 1.0.10

Open **Profile → Equipment** to see all six slots and your backpack. Tap equipped items to inspect or remove them. Choose a backpack item to preview it, then equip it to replace the current item in that slot. Companion progress stays with the companion. This uses the existing Forge service and requires no database changes after phase 64.

## Release 1.0.9

Apply [phase 64](supabase/migrations/20270117_phase64_warden.sql) before releasing. The Warden Helmet, Armor and Greatsword require 1, 2 and 3 contributed weekly victories respectively, in addition to their existing Gold and Iron costs. Each winning week counts once, even across clans. A win requires all three phases and at least two hunters. A hunter must record a successful raid clear for that clan in that week to qualify. The weeks can be nonconsecutive and wins are never spent. Existing items remain usable.

A hunter's first successful camera-checked raid clear each day earns 40 Gold and 2 Iron fragments. The first clear each week also pays 1 Hunter Token. Practice grants no loot. Void Signal and Monarch Seal have upgraded artwork for all owners.

## Release 1.0.8

Apply the [cosmetics upgrade](supabase/README.md) before deploying. Filter the store and inventory by Frame, Sigil, Name, Background or Profile. Lionheart, Ocean Phantom and Nightshade each include both male and female portraits. Existing Gold and Void sigils automatically use the new designs.

## Release 1.0.7

Apply the [portrait upgrade](supabase/README.md) first. Tap the portrait beside your rank to change your picture, or the image button on the card to change the banner. Each follows your rank by default. Choose a male or female version and select **Follow my rank** to resume automatic upgrades, or pin a specific unlocked look. Uploaded photos remain available under Edit profile. To share generated pictures with other hunters, turn on Show hunter card and game stats sharing. Rank and Stealth restrictions still apply.

Each store portrait includes both versions, usable in either slot. Jade Serpent costs 450 Gold, Moonlit Ronin 600 and Neon Rush 750. Original portraits, including Silver and Ember, stay free.

## Release 1.0.6

Apply the [integrity migration](supabase/README.md) before installing the updated client. Completed duel ratings, closed championship positions and clan progress now survive another hunter's account deletion. Hunter Journey requires a personal point in a completed duel. Hidden leaderboard and Hall of Fame entries keep their positions.

## Release 1.0.5

Install the [database upgrade after phase 49](supabase/README.md) before using this release. Run npm ci and npm run build followed by npx cap sync android when building locally.

- Profile → Overview → Achievements lists Hunter Journey goals. Assessment shows results for each measured stat. Lifetime standings use cumulative level XP plus attributes. The weekly and championship formulas are unchanged.
- News → Clans lets a hunter request admission to a private clan. In My Clan, leaders review applications, pass leadership to another member, or disband an empty clan after confirming the tag. Disbanding removes chat and war records and does not refund Gold. Clan training days from Rank C onward unlock headquarters styles at 10, 30 and 60 days. Weekly rally rewards require six combined days, two hunters and a personal contribution.
- Arena → Seasonal championships offers three monthly crests at 3, 8 and 16 points. Claim before the monthly reset at UTC+8. The highest crest of the latest collected season is visible on the shared card under existing privacy controls.
- Training → Setup can schedule Android reminders at device local time. Save changes on each device. Sign-out cancels reminders. Test permission denial, notification taps, app restart and delivery on a physical phone. Calendar export is still available.
- Settings → Delete my account requires a fresh sign-in and typed confirmation. This permanently removes the current player only. The local demo has no managed Auth sessions and hides the control.

## Local demo account

After `npm ci`, run `npm run demo` from `system-fitness`. Open [the local login page](http://127.0.0.1:5180/auth/login) and click **Log in**. The prefilled account is `demo@example.test` with password `Hunter123!`. It starts at Rank D, level 8 with 1,500 Gold and completed onboarding. Five sample assessments from yesterday leave today's attempts available.

To try [Voice Rooms with a second hunter](supabase/HUNTER_ROOMS.md#local-checks), run `npm run demo:rooms` and open [the separate rooms demo](http://127.0.0.1:5181/auth/login).

To test onboarding, log out in Settings and choose **New hunter**. Use a different address ending in `@example.test` with the same demo password. Use fictional data only. All local accounts use the same public password and reset when the server restarts. Run `npm run test:demo` in a second terminal while the demo is running to check the login and signup screens.

Restart the demo to load new migrations only when you are ready to reset the local accounts and progress. The demo runs an in-memory database on the loopback interface. It supports local auth and a subset of the gameplay API. Email, Google login, Realtime and hosted storage are unavailable. The normal `npm run dev` command and production builds use the configured Supabase project. If its hostname fails to resolve, check the project status and the URL in your local environment.

## Hunter forge and Rune Recall in 1.0.3

For a database already on phase 43, apply these migrations once in order on staging before updating production. Installing the Android app alone does not update Supabase. The local demo runs all migrations when it starts.

1. [Phase 44 · Wallet and earnings](supabase/migrations/20270110_phase44_economy.sql) preserves coins as Gold and creates a private transaction history. Existing balances appear as opening entries. Hunter Tokens and Iron Fragments start at zero.
2. [Phases 45–48 · Hunter forge](supabase/migrations/20270111_phase45_48_forge.sql) adds inventory, crafting, companion progress and opt-in inspection. Keep the old store and training inventory. No gear affects competitive scores.
3. [Phase 49 · Rune Recall](supabase/migrations/20270112_phase49_rune_recall.sql) adds the first arcade game. The server checks each answer and awards 5 Gold once per round per day up to 30. The client sees the sequence to display it. This is casual play with no competitive credit, XP, workout or streak effects.

| Earned from | Gold | Hunter Tokens | Iron Fragments |
| --- | ---: | ---: | ---: |
| First or daily mission | 40 | 0 | 0 |
| Weekly mission | 120 | 0 | 0 |
| Daily trial | 25 | 0 | 0 |
| Weekly trial | 150 | 0 | 0 |
| Raid phase | 40 | 1 per week | 2 |
| Survival clear | 50 | 0 | 0 |
| Promotion from D through Monarch | 250–1,500 | 0 | 0 |
| Dungeon boss with a key | 30 | 1 per week at your rank or above, minimum D | 0 |
| Public live PvP win | Depends on entry | 1 per week at earned Rank A or above | 0 |
| Permanent achievement | 25–500 once per achievement | 1 for each of eight rare trophies | 2 for Recruitment |

**Profile → Achievements** shows unlocked goals first. Collect individual rewards or use **Claim all** across categories. The Trophies tab lets you pin up to three titles independently of claiming rewards. The [phase 97 update](supabase/migrations/20270219_phase97_achievement_rewards.sql) awards one Token for each of the five exam trophies from A through Monarch, Limitless (18 Survival stages), Grand Champion and Eternal. These eight one-time rewards do not consume weekly awards.

Tap **Tokens** in the Forge to check weekly progress. Each source resets Monday at midnight UTC+8. Public free and paid matches count when at least two human participants played and did not withdraw. AI matches, private rooms and seven-day duels have no Token rewards.

Open **Hunter store → Hunter forge**. Equip a companion, complete 10 full workouts, then earn 15 camera-checked clears. Finish the companion's listed mastery challenge after awakening. Switching companions preserves each one's progress. Craft all three Iron Warden pieces to claim the aura. Contribute to ten winning raid weeks to claim the Sentinel. The forge credits qualifying raid history when opened.

**Profile → Manage → Show hunter card** and game stats sharing control public inspection. Equipped pieces display acquisition and evolution dates. The ownership percentage covers all onboarded hunters once there are at least 20. Only the owner can access wallet history. Rune Recall is under Arena and in the forge wallet. Rewards reset at midnight UTC+8.

## Workout recovery and progression in 1.0.2

For an existing phase 41 database apply [phase 42 training](supabase/migrations/20270108_phase42_training.sql), then [phase 43 progression](supabase/migrations/20270109_phase43_progression.sql). Test on staging first. Both migrations run in transactions. The local demo loads both on a fresh start.

- Pause → Save & leave keeps a workout on the current device. Sign in with the same account and choose Resume in Training. Clearing app data or uninstalling removes unsynced work. A timed set needs an explicit restart after backgrounding. Ending early keeps measured seconds and cannot award mission completion for a partial block.
- Rest quality uses the countdown between logged sets. Each interval is capped at the prescribed duration. Pausing or adding time gives no extra points. Older clients without rest records get a half-credit estimate for prescribed intervals. Workout receipts contain the calculated score and survive retries.
- Camera trials keep tracking during intermediate stage retries. The camera stops after final-stage submission. A profile refresh can be retried independently of the confirmed result. Camera checks are signals of performance and cannot authenticate the participant.
- Level titles unlock at 5, 15, 20, 25 and 40, including levels previously earned. Manage them in Settings → Titles and emotes → Modifiers. A pinned trophy can override the visible title. Hunter rank still requires a camera exam.
- Stamina estimates now use the test variant. Game settings scale 420 knee lifts over three minutes, 70 over 30 seconds, or 720 meters over three minutes to 100 points. The three-minute step test uses the existing 80, 65, 50, 35 and 20 points for effort ratings 1 through 5. These are provisional game values. Validate across participants before release. Existing stats are unchanged. Recalibration cannot grant discipline, and omitted movements keep their existing values.

## Arena and training

- News opens after login. Profile shows the hunter banner, next exam and today's priorities. Tap the picture icon on the banner to change hunters. The three social counts open Followers, Following and Likes. The profile has three tabs, Overview, My posts and Manage. Use Manage → Share rank card to share your progress. The store sells cosmetics.
- New players start at E. Existing ranks remain visible as previous ranks until a promotion is recorded. Only a passed camera exam can promote a player. Monarch is the final rank. Practice grounds offers single-movement camera drills. Rank exams offer a camera mock exam, and other trials can be rehearsed manually. These practice attempts stay on the device and pay no rewards.
- Each exam has up to four minutes per movement with 45 seconds between stages. Initial targets are game settings for testing. Validate the thresholds, timing and accessibility with real participants before release.

See the [current rank requirements](#rank-exams-and-hunter-stats) for all stages and stat thresholds.

The camera requires a secure context such as HTTPS or loopback. SYSFIT loads [Google's Pose Landmarker Lite model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) and MediaPipe locally. Trial stages send time offsets and joint angles for rescoring. The database retains trial summaries. Frames and raw video stay on the device. Keep request bodies out of logs. Client evidence can be fabricated or replayed. Motion checks cannot establish identity or guarantee fair play.

## Phases 38D through 41

- Camera trials speak the three-second pose countdown on browsers with speech synthesis. Framing prompts use local landmark visibility, position and size. New cleared stages and saved benchmarks also store a fingerprint relative to the first sample. This detects an identical recording with shifted timestamps. It cannot establish identity, detect every replay or validate a new exercise.
- Hunter duels match the closest available rating in a 24-hour queue. Both players start together at the next midnight UTC+8. A player starts at 1,000 and gains or loses 16 per ranked decision. Draws award zero. Either participant opening the duel screen settles finished results once. Rematches require both players to opt in and are unrated, as are invitation matches.
- Store → Inventory shows owned cosmetics, emotes and earned trophies. Pin up to three in order. The first sets a title and animated frame. Clearing all pins restores the normal title. Profiles only share pins with eligible viewers under the existing card visibility rules. Trophies award no gameplay advantages.
- Earn trophies through promotions, boss victories, ranked duel wins, Survival milestones, monthly podiums and championship totals of 4, 8 and 12 points. Three seasons at 12+ earn Eternal. Three daily clears during days 1–7 of a single month earn First Light. Season history counts division titles by hunter identity and respects current sharing and block settings.

## Phase 37 training programs

- Training → Weekly starts an optional four-week program. Enrollment is saved per hunter. Each week runs seven days from enrollment in UTC+8. The normal goal rotation, training days, equipment and restrictions still apply. Completing a cycle leaves its review visible until the next enrollment.
- Week one establishes the baseline. Weeks two and three can add one rep or five seconds after matching successful days with the same targets, sets and recorded loads. Daily targets stay within three reps or ten seconds of the current baseline. Elevated fatigue and next-workout difficulty adjustments take priority. Week three links to the weakest eligible exam movement. Week four reduces main sets by one, with a minimum of one, and offers reassessment. The game never automatically increases lifted weight.
- Training → Activity shows the five most recent entries per exercise and lifetime records. The calendar shows individual sets. Weight in kg, zero for bodyweight and skipped entries are saved alongside the corresponding measured set in the workout transaction. Earlier standalone weights remain available as last-load hints. They cannot be assigned reliably to past sets.
- Weekly reviews compare completed main sets with the prior seven-day window, plus training days, completed sessions, difficult ratings and early finishes. Arena activity remains in the calendar and does not grant program sets.
- The Arena preparation card uses camera scores from the past 28 days. Lifetime records remain visible. The bodyweight shortcut starts with the chosen main exercise. Mock exams identify missed repeat stages locally. Only official scored attempts can promote a hunter.

## Training and Arena rules

### Training and recovery

- Full main sets earn 28 base XP each before completion, fatigue and skill modifiers. Warm-ups and cooldowns earn no XP. Completed main blocks contribute fractional stat progress across workouts. Each full main set adds three fatigue points and each support set adds one. Partial effort scales proportionally, rounded up per block. Only completed workouts can raise future volume. After measured main effort, an early finish can still be rated difficult. Empty and warm-up-only runs preserve previous difficulty adjustments.
- Full rest requires a day without recorded exercise. If a hunter logs full rest and later trains or scores a camera movement that day, the server cancels the entry and restores its actual reduction. Sleep and other recovery choices remain separate.
- Weekly strength needs three different UTC+8 dates. Cardio needs two. The qualifying daily mission and the corresponding weekly mission share one credit per category each day. Extra training still earns workout XP. Schedule changes take effect today. Previous days use their saved schedules, starting with the schedule on file at migration.
- Clan goals count the first complete session per C+ hunter per day. In an active war, each B+ hunter scores one point per day, or two if their best completed workout includes six or more main sets. A larger workout upgrades the score by the difference. The first contributing clan holds that date. Existing clan totals remain intact. Roll out between wars at the daily reset because older sessions have no per-war credit ledger.

### Preparing for a promotion

- Arena → Rank exam compares each movement against the highest single-stage target of the upcoming exam. A missed movement uses evidence since that exam. The lifetime best stays visible. Repeated stages are separate and must all be cleared in one official attempt.
- Training suggests practice after a miss. A completed workout with that movement in a main block changes the suggestion to a camera recheck. A subsequent checked result meeting the missed target resolves the gap. The official exam remains available whenever its qualification rules are met.
- Arena → Practice grounds offers local drills and separate saved benchmarks for squats, push-ups and forearm planks. A benchmark ends on request or at four minutes. It uses the camera counter and server timing checks, with the longest continuous hold used for planks. The server receives angle samples and stores a fingerprint, movement, time and score. It stores no video or raw pose trace. A positive saved result adds six game fatigue points and a private activity record. It earns no coins, XP, promotion, streak, clan or championship credit.
- Each distinct rank-exam threshold reached in one set counts once. Mock exams run the target sequence locally, without saving a result or awarding credit. A camera result does not establish identity or guarantee exam success. Test devices and participants before relying on the counters or tuning values.

## Phase 34 gameplay and Arena rules

- A maximum effort rating reduces main sets by one with a one-set minimum and scales numeric reps and holds by 0.9. Explicit workout types and weekly mission categories stay fixed. Registered workouts retain their original targets until saved.
- Player sync and server-side workout scoring reconcile expired streaks before awarding XP. Planned rest and the existing one-day Streak Guard allowance still apply.
- Each camera-scored stage adds up to six game fatigue points, proportional to the fraction of its target achieved and rounded up. The meter caps at 100. Empty stages and retries add nothing. Overtime counts. Arena activity is separate from training XP, training streaks and prescribed mission rewards.
- Training → Activity includes completed and partial Arena attempts with measured work. It groups stages under one attempt and shows camera time for measured stages, excluding setup and rest. Earlier attempts have no saved stage times. Private practice stays outside the log.

### Arena rules

The database checks [exam qualifications and stage targets](#rank-exams-and-hunter-stats). Practice stays available while qualifying.
- Daily Trials shuffle nine two- or three-stage combinations in nine-day cycles with a common order for every hunter. A personal record counts consecutive cleared stages on that combination. Weekly Trials rotate Iron ascent, Storm front and Still water on Mondays. Clearing a themed week awards its relic once for that period.
- Survival rotates Mirror, Carousel and Reversal stage orders across days with a shared sequence for all hunters. Milestone trophies unlock at 9, 12 and 18 cleared stages in one run. Survival banks 20 coins and a single clear at nine stages once per day. Choose to continue during each round break. A timeout, exit or miss preserves the banked clear. Further rounds increase by two squats, one push-up and five seconds of plank up to 35, 30 and 75 seconds, respectively. Rounds continue at those caps without additional rewards.
- Boss Raids alternate weekly between the Iron Warden and Night Sovereign. The opening phase has three stages. Guard and core split the Warden’s squats or Sovereign’s plank across the first and last stages, with the longer set first for guard and last for core. A phase clear earns 10 coins and two personal damage once per hunter per day. Finish on the same day in the same clan. The clan earns two damage once per phase in order, from armor through guard to core. Hunters who start a phase together all receive personal credit. A win requires all three phases and at least two hunters.
- Seasonal Championships award one point per shared daily or weekly trial cleared before its reset and within its opening month (UTC+8). All scored modes count toward the personal eight-clear crest in Arena → Season → Season Pass. The first championship point of the month fixes the division. Open covers E through B, Elite covers A and S, and Apex covers SS through Monarch. Hunters who share results at the end of the season compete for gold, silver and bronze profile medals. Ties share a place and skip the following places. Previous champions are shown while sharing stays on and Stealth is off. Blocking hides names without recalculating placements.
- Arena records use lifetime totals for promotions and best stages. History loads eight attempts at a time. News loads 12 posts at a time and opens discussions on demand in pages of 20 comments.

Practice Grounds checks each drill’s starting position and reports tracked frames and detected movement range or hold breaks. Arena → Practice grounds → Movement lab offers eight illustrated camera drills with free practice, optional automatic targets and a local comparison download. Counts stay out of training history and competitive scoring. The separate [Movement Lab test guide](docs/movement-lab.md) covers the eight experimental movements. The competitive scorer remains limited to squats, push-ups and forearm planks.

Before enabling additional scored movements or releasing the new targets, compare counts against independently observed repetitions and timed holds across participants, devices and lighting conditions. Record missed and extra reps, timing errors, tracking interruptions, clear rates and participant feedback by stage. Review the targets and rest intervals before rollout. Automated frame fixtures only test scorer behavior.

Camera trials start after a three-second hold of the correct pose. Brief camera flicker pauses setup. Losing the pose resets the hold without restarting the trial. A tracking gap over 900 ms during a scored stage still ends the attempt.

Unrelated workouts and private drills leave the exam recommendation intact. Custom sessions offer estimated 5, 15 and 30 minute options plus the full session. Warm-up, cooldown and rest can push a short session past the estimate. Under Training → Setup, download the recurring calendar reminder and import it into a calendar. Later edits require updating that calendar separately.

Choose one of four portraits on the Profile banner. Profile → Manage → Show hunter card is off by default. Other eligible players can see the selected artwork and cosmetics when game stats sharing is enabled and Stealth is inactive. Profile → Overview → Achievements → Trophies shows earned titles. Achievement posts open as drafts. The server checks the completed run before adding a milestone label. Owned emotes can be previewed, removed or sent as stickers in chat and comments. Clan leaders can select an emblem.

Standings are opt-in and reset each month. The weekly spotlight highlights the most championship points this week among the top 100 places in a division. Hunter Duels supports one private duel at a time. Invitations expire after 24 hours. New matches start at the first UTC+8 midnight after joining and last seven full days. Seven daily openings and the Monday weekly opening inside that window are eligible. Earlier clears never carry over. Matches already underway at rollout keep their original clock. The private scorecard shows both players’ names, scheduled movements and points per challenge. Only daily and weekly camera challenges begun and cleared during the duel score points. No message is sent automatically.

## Phase 32 gameplay rules

- Begin a workout while online. The server checks the chosen workout type, tier and block targets against the training catalog, recent difficulty tuning and active movement restrictions. It retains the exact plan and permitted swaps until a successful save. A time budget can shorten an optional workout. A missed trial can grant a smaller first target based on the recorded result until that movement has been practiced in a full workout.
- The server checks the registered targets, set amounts and timed effort before awarding credit. It recalculates the quality score from completion, ratings and rest. Tier selection, equipment, ratings and manual repetitions still rely on the player’s device. A registered workout can finish offline and retry on reconnect. A partial workout can earn XP but cannot extend the training streak.
- Attempts stopped by the player or interrupted by tracking loss retain confirmed stages in Arena history. They award no clear and leave the previous scored attempt in place for training recommendations. If the device disconnects, the next successful trial start closes any unfinished attempt. After a rest, the next scored clock waits for a new three-second hold.
- Before installing phase 32, finish and sync workouts from older builds, including pending saves. Old receipts are still retrievable. A workout without a registered plan cannot earn new credit after rollout. Deploy the updated client and database together. Future exercise changes must update the server catalog and alternatives in a new migration. Run the generator comparison in `supabase/tests/gameplay.test.mjs` after changing either side.

## Workout recovery and history

- Finish saving in Training or Profile reopens a pending session for the same account on the same device. Automatic retry runs while the save screen is open when connectivity returns. An unchanged run ID prevents duplicate credit if a response went missing. The server uses the date it first accepts a run. Returning to an earlier day's unsaved session requires confirmation before retrying.
- An unfinished training checkpoint expires after 24 hours. Finished, unconfirmed workouts persist in local browser storage until confirmation or explicit discard. Clearing site data or losing the device removes that copy. A storage error prompts you to stay on the page. Arena camera evidence is never queued.
- Training → Activity loads monthly totals, including the previous six days for week boundaries. Open a day to see ten sessions per page. Expand a session to see sets, reps and seconds. The calendar marks days with only partial effort in amber. Earlier workouts without measured sets keep their original summary.
- Training → Movement restrictions lets a player add or remove individual filters. They expire after 14 days. Matching fixed trials and drills pause while a restriction is active. A resumed session can skip a newly restricted block without receiving completion credit. These filters use the exercise catalog and do not evaluate individual medical conditions.
- Rest and sleep each reduce the game fatigue meter once per UTC+8 day. The server applies the existing point values in one transaction per entry and shows the amount actually deducted. Sleep ranges use approximate hours. Fatigue history now displays actual training minutes. No XP bonus or streak repair is awarded by logging rest.
- After four days away, Training and Community offer a shorter bodyweight session. The preview recalculates time after movement filters. This workout uses standard training XP and does not count as a daily mission.

## Phase 28 verification and moderation

Deploy the app and migration together after active sessions and camera attempts finish. Phase 28 requires measured sets and a live prompt check. A fresh local demo loads the migration automatically. Existing in-memory demos need a restart, which erases local test data.

- Timed blocks have a start, pause and resume timer. Leaving the screen pauses the timer. Finish early with the partial button to log elapsed seconds. Work intervals and recovery intervals within a set are timed in order. A set of repetitions is still self-reported.
- Session blocks store an array of attempted set amounts, completed seconds for timed sets and completed reps for counted sets. The server counts only full sets toward block completion and base XP. Partial effort remains visible. The daily mission keeps the best attempt. Separate partial workouts cannot be added together to earn mission rewards. Weekly credit, completed workout counts, clan contributions and workout posts require a full session. Old records stay unchanged. Old unfinished checkpoints get no time credit for previously estimated repetitions.
- Swaps are available before the first attempt on a block. Only listed options that match the selected equipment and active restrictions are offered. The replacement uses its own target and tracking settings.
- A scored camera attempt requires a randomized sequence of three hand positions within 40 seconds. The server verifies relative wrist heights and timing before accepting stage results. The server stores a fingerprint of the submitted samples for each cleared stage to reject exact duplicates. Video stays on the device. This cannot prove identity or detect every edited, replayed or fabricated input. Test on physical devices before competitive release.
- Open the menu on a post, comment or chat message to report it or block the author. Authors can permanently delete their own content. Post deletion also removes replies and likes. Reports keep a private excerpt for review. Blocking removes both follows and hides feed, directory and chat content in both directions. Blocking also hides both players from each other’s Arena standings, cancels their open duel and prevents new matches between them. Shared clan rosters may still show names. Profile → Manage → Blocked hunters restores visibility without restoring follows.

### Staff review

Only a trusted database administrator should handle the report queue. The client has no permission to read the queue or resolve cases. Review pending reports in the Supabase SQL editor with the following query.

```sql
select id, kind, reason, excerpt, created_at
from public.community_reports where status='pending' order by created_at;
```

For each decision use `select public.review_community_report('<report UUID>', false)` to dismiss it, or use `true` to remove the reported content and resolve pending reports against it. Removal is permanent. Establish a review owner and a retention period for excerpts before public release. Staff notifications and an in-app admin console are outside this release.

## Local checks

Run these commands from `system-fitness` with Node and npm installed. The tests use a local PostgreSQL engine and simulated Supabase services. They do not need a live project.

```sh
npm ci
npm run lint
npm run test:run
npm run build
```

For interactive use, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in an untracked `.env` for a test project, then run `npm run dev`. Keep privileged service credentials outside the client.

## Rollout

**Release the database and app together.** The new client expects completion receipts. Older clients use write paths that these migrations revoke, including direct rank promotion. Coordinate the Android update before switching existing players.

1. Back up the target database and rehearse on a staging copy. Confirm the schema includes phase 21. For a blank Supabase project, the full migration sequence is in `supabase/migrations` in filename order. Several older files share a date prefix, so track the full filenames when using the SQL editor.
2. For an existing phase 21 project, run [phase 22 gameplay](supabase/migrations/20261221_phase22_gameplay.sql) once, followed by [phase 23 social](supabase/migrations/20261222_phase23_social.sql) once. Then apply [phase 24 Arena](supabase/migrations/20261223_phase24_arena.sql) and [phase 25 duels](supabase/migrations/20261224_phase25_rivals.sql), followed by [phase 26 hunter artwork](supabase/migrations/20261225_phase26_hunter_art.sql). Then apply [phase 27 hunter cards, social rewards and trial rotation](supabase/migrations/20261226_phase27_showcase.sql). Continue with [phase 28 workout validation, camera checks and moderation](supabase/migrations/20261227_phase28_integrity.sql). Apply [phase 29 Arena, training credit and paged history](supabase/migrations/20261228_phase29_arena.sql). Follow it with [phase 30 activity history and restrictions](supabase/migrations/20261229_phase30_training_history.sql) and [phase 31 recovery](supabase/migrations/20261230_phase31_recovery.sql). Apply [phase 32 gameplay rules](supabase/migrations/20261231_phase32_gameplay.sql), then [phase 33 Arena](supabase/migrations/20270101_phase33_arena.sql) and [phase 34 gameplay](supabase/migrations/20270102_phase34_gameplay.sql). Apply [phase 35 training](supabase/migrations/20270103_phase35_training.sql), [phase 36 preparation](supabase/migrations/20270104_phase36_preparation.sql) and [phase 37 training](supabase/migrations/20270105_phase37_training.sql). Then apply [phases 38D and 39](supabase/migrations/20270106_phase38_39_arena.sql) followed by [phases 40 and 41](supabase/migrations/20270107_phase40_41_rewards.sql), [phase 42](supabase/migrations/20270108_phase42_training.sql) and [phase 43](supabase/migrations/20270109_phase43_progression.sql) before deploying the new app build. Phase 34 repairs existing maximum effort ratings and recalculates the open championship only. Earlier podiums and personal crests are preserved. Schedule the change after active trials finish. Phase 33 seeds the current month at each hunter’s rank at migration. Earlier seasons have no retroactive podiums or relics. Each file is a separate transaction. Check the existing schema before retrying a partially completed rollout.
3. Deploy the matching app build, verify sign-in and test the flows below. Ensure the project has auth redirects, avatar storage and Realtime set up for the intended platforms.
4. If rollout fails, stop new writes while reconciling progress and restoring the matching database and client versions. A client-only rollback will leave older clients unable to save workouts.

## Review findings and changes

| Area | Gap | Implemented behavior |
| --- | --- | --- |
| First workout | Separate onboarding writes could leave incomplete accounts or reset inventory. | A single transaction activates the profile. Retrying preserves progress. Missing onboarding data leads back to setup. |
| Sessions and progression | Workouts, missions and exams could disagree on XP, promotion and rewards. | Training receipts record XP, stats, missions and coins. Arena receipts track stage results and rank changes separately. Both paths support retries. |
| Loadouts and skills | Equipment choices and equipped skills could diverge after a refresh. | Training equipment is free and bodyweight is always available. Phase 24 credits each previously owned nonstarter item once at its old server price. No purchase ledger exists, so granted items also qualify. |
| Training feedback | Sample heart rates and unmeasured form could look like real measurements. | The session shows recent readings or a disconnected state. The summary identifies unmeasured form and estimated rest. A saved effort rating adjusts the next prescription. |
| Social and privacy | Channel membership, public profiles and displayed standings were inconsistent. | Clan chat requires membership. Direct messages require mutual follows. Shared stats are opt-in, Stealth hides listings, and the Hall of Fame ranks shared S+ profiles. Device location history is cleared on logout. |
| Clans | Example opponents and outcomes appeared as live matches. | C+ members contribute one completed workout per day to weekly goals. Scheduled wars use the best completed workout each day for B+ members. A retry cannot score twice. |
| Account and store | Example purchases could grant a paid plan. Some settings and cosmetic states were placeholders. | Plan checkout is preview-only. Players cannot self-issue subscriptions. Coin purchases remain separate. Settings supports privacy, profile editing, password reset, permissions, progress export, and access to titles and owned emotes. |
| Runtime | The entry bundle loaded every screen. Lint errors masked regressions. | Routes load on demand. Build, lint and the regression suite cover the revised client and migrations. |

## Product decisions to verify

- Mission days and Monday resets use UTC+8. Daily, weekly, first-workout and successful exam rewards are 25, 60, 40 and 75 coins respectively. Daily and weekly Arena clears award 10 and 40 coins respectively.
- Speed unlocks at levels 1, 6 and 13. The third tier gives 25% for its stat path. System Devotion unlocks at 30. Effort ratings from 1 to 5 adjust reps by +10%, +5%, 0%, −5% and −10%. The hardest rating also reduces a set and requests safer alternatives.
- Clan creation requires Rank A and costs 1,000 Gold. The president can appoint one VP in **My Clan → Vice president**.
- Staff schedule wars by inserting paired clan IDs and start/end times in `clan_wars`. Avoid overlapping fixtures for the same clan. Matchmaking and prizes remain undecided. The Hall of Fame shows up to 20 players per category, with average quality calculated over runs with completed blocks.

## Checks before release

- Test account creation with optional permissions denied and granted. Verify the first workout, reload, then sign in as a different person on the same device.
- Test an interrupted save and a retry of the same run. Compare the receipt, balance, mission, skill XP and history after reload. Check a failed exam, a passed exam and an interrupted attempt. Test camera permissions, framing, dropped tracking and clean shutdown on real Android and web devices. Verify PNG export and native sharing.
- With two accounts, test opt-in, Stealth, mutual messages, unfollowing, clan departure and live subscriptions. Check chat history and new message delivery separately.
- Test Android auth redirects, motion, GPS, health data, disconnection, and JSON download on hardware. Confirm migration behavior against existing accounts including legacy equipment declarations.
- The PostgreSQL tests exercise database rules with local auth, publication and storage stand-ins. They do not verify hosted Supabase, browser navigation, Android packaging or hardware. The completion protocol still accepts client-reported activity, calibration, sensor status and quality scores. Stronger verification and background synchronization across devices remain open. Account deletion requires a privileged backend flow.
