# Push-up tracking during descent in SYSFIT 1.0.26

## Reproduction

The [previous portrait test](front-push-1.0.25.md) used two single-person reference photos with the bundled Full pose model. Six consecutive low observations returned two poses. At 166 ms intervals the old reader lost its top reference before the next single pose. Further low frames were unusable. The 1,494 ms gap exceeded the 900 ms scoring limit.

## Changes

- Only push-up stages use a 0.95 pose presence threshold. This suppresses weak duplicate torso detections before pose selection. The model can still return two poses, in which case the app rejects the observation. Other stages use the previous 0.5 threshold.
- A brief depth error no longer switches an established front view to side measurements. Lowered shoulders and stable wrist positions permit a partly obscured arm with strong presence and a hidden leg with unreliable depth. The angles still require two arms and at least one measured leg. The earlier top expires after a gap over 900 ms or six seconds without a new top.
- Private camera practice can resume after a long gap. Partial reps and hold time reset. Scored attempts still require continuous evidence. The assessment ignores brief warning flashes for 300 ms without adding frames or extending the scoring window.

## Local checks

The photo replay used a 480 × 640 canvas, white background and 66 observations. The top photo was replaced by the bottom photo during frames 35–42 and 52–59 inclusive, counting from zero. Each image had its original aspect ratio, horizontal centering, a 76 px vertical offset, 2 px sinusoidal jitter and a repeating 0–5 px width adjustment. The model ran in video mode at 150 ms intervals with two pose slots and detection and tracking thresholds of 0.6. The resulting observations were replayed through the app at 125, 166, 200 and 250 ms intervals.

| Base width in pixels | Largest gap at 166 ms | Reps at each interval |
| --- | --- | --- |
| 570 | 332 ms | 2 |
| 620 | 332 ms | 2 |
| 670 | 498 ms | 2 |
| 706 | 332 ms | 2 |
| 740 | 332 ms | 2 |
| 780 | 166 ms | 2 |
| 820 | 498 ms | 2 |

Two darker, blurred variants and a model setting change during setup also counted both reps. A two-person composite never passed setup. A separate simulated 45-second UI test dropped 50 of 250 observations and checked that the 200 remaining angle samples included the original checkpoint prefix. The server requires at least four valid samples per second on average, so a 4 Hz replay with drops can count locally but fail server submission.

## Device checks still needed

Try **Hunter Assessment → Test push-up tracking** on a portrait phone on the floor. Check full reps, partial reps, pauses, bent legs and a second person entering the frame. Then try a scored check with a stable connection. Record the on-screen warning, phone model and stage if interrupted. Repeat with a side angle and different lighting. The higher presence threshold may miss a real person in difficult lighting. These local tests use stills and synthetic motion and cannot establish real-world accuracy.
