# Movement Lab validation

All eight counters are experimental. Only the three established movements are accepted by scored Arena trials. The new detectors run locally and have no reward or promotion path.

## Run a comparison

1. With a consenting tester, open Arena → Practice grounds → Movement lab. Select a movement that is available under the tester’s movement restrictions.
2. Turn on **Hide estimate until observer count is saved**. Choose **Free** for a comparison with an independent count. Preset targets stop the camera as soon as the detector reaches the target, which can bias a comparison. Use those in separate tests of the automatic stop.
3. Use the indicated camera view. Keep the camera fixed, with one person visible. Hold the indicated start for at least 1.2 seconds. Recalibrate after moving the camera.
4. Have an independent observer count the agreed movement or time the longest continuous hold without looking at the app’s estimate. Include natural pauses, partial movements and negative examples. Stop the camera to finish.
5. Enter the observed count or whole seconds. Save comparison downloads JSON with the detector version, movement, view, observed and detected values, signed difference, usable frame count, total frames and tracking gaps. Version 2 also includes the optional target, calibration count, interrupted sequences, elapsed milliseconds from the first camera sample and relative timestamps when the displayed total increased. For wall sits those timestamps indicate each new whole-second best. No footage, coordinates or account identifiers are included. A positive difference means overcounting.
6. Use **Add to session checks** once per comparison. The panel reports mean absolute error and signed bias in reps or seconds for each movement, the share of usable frames, and total gaps. The panel separates free practice from each preset target and reports extra and missed counts separately. Preset attempts also show false and missed clears. Test negative examples and record unsuccessful calibrations separately. **Export session** saves the comparisons as a JSON array. Clear the panel between participants. Leaving Practice grounds clears the session.
7. Track failed calibrations separately. Record device, orientation, lighting, camera distance and observer notes without personal identifiers. Review a range of participants and devices before considering scoring changes.

| Movement | Count or time | Specific false positives to check |
| --- | --- | --- |
| Jumping jacks | Full opening and return | Arms alone, feet alone |
| Reverse lunges | Rear step, bend and standing return | Forward lunges, stationary squats, camera facing direction |
| High knees | Each alternating raised knee | Repeated same leg, small steps |
| Mountain climbers | Alternating knee drives in plank | Stationary plank, obscured far knee |
| Squat jumps | Bend, both feet off the floor and standing return | Ordinary squat, heel lift, camera movement |
| Burpees | Standing to straight floor plank and back | Kneeling, bending without a plank. The prototype does not require a jump |
| Wall sit | Longest uninterrupted seated posture in seconds | Chair sitting and unsupported squats. Pose alone cannot verify wall contact |
| Calf raises | Heel lift and return with stationary toes | Shuffling, camera movement and foot occlusion |

## Interpreting the counter

- A tracking interruption cancels the current transition. Return to the starting pose to continue. A wall sit can begin a fresh interval after a brief gap. The total always represents the longest continuous interval.
- A gap of 1.5 seconds or longer requires a new calibration. Earlier completed repetitions remain in the drill total. Hiding the page or leaving the drill releases the camera.
- Usable frames indicate visible required joints and a compatible camera angle. They do not measure rep accuracy. Unstable starts, framing problems, fast movements and occluded joints can affect the estimate.
- To check the local detector and UI with synthetic landmark sequences, run `npm run test:run -- src/test/movement-lab.test.ts src/test/camera-ui.test.tsx`.

## Review before eligibility

Compare missed and extra repetitions separately, absolute errors per attempt, hold duration error, false clears, missed clears, calibration failures and tracking gaps. Matching totals can hide missed and extra repetitions within a run. Use independent observations to check individual transitions too.

Set acceptance criteria before evaluating a separate participant group. Investigate device and participant differences and repeat after detector changes. A passing synthetic test only demonstrates expected code behavior. Competitive use also requires a reviewed server scorer, equivalent challenge rules, and a fresh assessment of what camera evidence can establish.
