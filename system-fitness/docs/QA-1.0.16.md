# SYSFIT 1.0.16 assessment and rewards QA

**Recommendation** — Hold competitive rollout until the qualification and Agility findings are resolved. The standard suite passed. The separate release audit reproduced five defects and three progression rules worth reviewing.

## Reproduction

From the system-fitness directory, run `node supabase/local/assessment-audit.mjs`. It builds an isolated Phase 68 database and applies the exact 1.0.16 upgrade bundle. It prints observed values and exits with status 1 while a defect reproduces. REVIEW lines describe design choices and do not affect the exit code. The script uses synthetic samples and advances fixture timestamps. It never connects to Supabase.

## Defects

| Priority | Finding | Evidence and expected behavior |
| --- | --- | --- |
| Critical | A zero-movement retest restores expired eligibility | A hunter with an expired 80-day-old assessment initially failed the eligibility check. The server accepted five timed stages with zero valid movements. It averaged in expired scores, awarded 35–50 points per physical attribute and allowed a Rank D exam to start. Passing the exam is still required for promotion. Require current evidence for every qualifying attribute and exclude expired measurements from eligibility. See phase 70, lines 139–149. |
| High | Agility rewards an early movement | The same valid response 3.625 seconds after each cue scored 33 alone and 100 with an earlier false start. The detector verifies that some full squat exists, then takes the earliest bent frame even if it belongs to another movement. Score only the movement cycle qualifying for the cue. See phase 70, lines 51–64. |
| High | Final check can start too late | The server accepted a 60-second final check with 15 seconds left before expiry. Its midpoint then failed with an expired assessment and the four completed stages were no longer resumable. Reserve enough time at stage start or honor an already issued test until its own deadline. See phase 70, lines 89–105. |
| Medium | Client and server accept different tracking gaps | The camera allows up to 900 ms between frames. The server rejects a last sample 625 ms before the deadline even when earlier samples and the checkpoint were valid. Use the same final-frame threshold on both sides and give actionable retry feedback. See HunterAssessment.tsx and phase 70, lines 124–126. |
| Medium | Dungeon damage preview ignores resistance | With 100 Endurance and Ground Breaker, an incoming attack showed 10 damage before the move. The defense prompt and actual HP loss were both 8. Show the expected damage after passive resistance, before any optional shield. See DungeonGates.tsx line 227 and phase 71 line 210. |

## Progression rules to review

- A fully tracked test with zero valid movements still starts a 14-day cooldown. Distinguish an invalid measurement from a valid low score before applying a cooldown.
- In two fresh profiles with identical full-body work and one weekly credit each, daily first earned 304 XP and 40 Gold. Weekly first earned 224 XP and zero Gold. The second session paid nothing in both orders. Consider a common base reward for equivalent work or explain the trade-off before starting.
- Twenty one-main-set workouts in one day unlocked and equipped Endurance Monk. None qualified for the daily training reward, mastery or permanent physical stats. Decide whether skill unlocks should require qualifying training days.

## Other checks

The existing 418 tests, lint and production build passed. Upgrade preserved the test hunter's rank, XP, stats, wallet and open fight, and prevented a second daily payout. The bundle refused repeat application. Tested all six buff types, expiration and charge use in local PostgreSQL. The APK passed signature verification with the same certificate as 1.0.15. Version code 17, camera permission, pose model and assessment bundles were present.

No live database changes or device installation were performed. Real participants, camera quality, low-end phone performance and network variability still require physical-device validation.
