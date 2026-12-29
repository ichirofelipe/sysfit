# Individual assessments in SYSFIT 1.0.29

Install [phase 75 after phase 74](../supabase/README.md) before the new app. Without it, the client offers the legacy assessment and private practice. The upgrade preserves existing users, rankings, items, historical sessions and assessments. The original workout screens remain accessible under Previous training & activity for history and existing reward flows.

## Official camera results

| Game attribute | Test | 100-point reference | Dungeon effect |
| --- | --- | --- | --- |
| Strength | Push-ups over 45 seconds | 30 reps | Attack |
| Agility | Three squat cues over 24 seconds | 100 response points | Timing windows |
| Endurance | Best continuous plank in 60 seconds | 55 seconds | Damage resistance |
| Speed | Squat cadence over 30 seconds | 18 reps | Tempo and hit count |
| Stamina | Sustained squats over 60 seconds | 32 reps | HP |

These are game benchmarks inherited from phase 70. Their use preserves comparison with previous results. They do not directly measure maximum force or running speed. Old five-test results contribute one observation per attribute. New tests update only their own rating. The first measurement sets the rating. Subsequent ratings average the latest two normalized observations, rounded to whole points. No previous running average or all-time best enters this calculation.

Each test permits one completed official result per UTC+8 day. A complete tracked attempt with zero qualifying reps counts. Camera interruption, rejected evidence or a stopped attempt leaves the previous result unchanged. The service requires server timing, a matching mid-test sample prefix and a new movement trace. This does not prove identity or prevent all fabrication. Ratings can fall without changing level, rank or best performance. New dungeon encounters read the latest values and use 10 for unmeasured attributes. Consistency remains separate.

Ratings are marked outdated at 30 days and expire for qualification at 60 days. Rank exams require all five current scores at the target. Ranked duels and championship entries require fresh assessments after the first 60 days of onboarding. Casual practice and existing matches remain available. Records are retained. Community challenges start as editable drafts.

## Private tests

The five benchmark formats and eight Movement Lab drills support timed practice. The seven GPS tests are local estimates. Location is requested on start. Keep SYSFIT visible throughout. A weak signal, large jump or long gap can invalidate the result. Only the best time or distance for each test and account is saved on that device. GPS and Movement Lab results never qualify hunters or affect combat.

## Release verification

Use the local database test in `supabase/tests/measurements.test.mjs` for lower results, personal bests, mixed histories, expired ratings, server timing and permission checks. Run `npm run test:run -- --maxWorkers=4` for the application suite. On a phone, check live tracking, interruptions and GPS accuracy over a known distance. Device GPS, vehicle detection and motion corroboration still need field validation before considering competitive distance scoring.
