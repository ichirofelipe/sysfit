# SYSFIT camera replay • 1.0.27

## Results

All 11 camera movements ran through the bundled MediaPipe models and the app's readers and counters. Of 18 local video cases, 7 matched the reference, 2 counts differed, 8 did not calibrate, and 1 calibrated too late to validate a complete rep. This is a set of diagnostic clips with different framing and setup conditions. It cannot measure population accuracy. The same athlete appears in several cases.

| Exercise and footage | Observed result | Interpretation |
| --- | --- | --- |
| [Push-up, low front view](https://www.dvidshub.net/video/283728/push-up-demonstration) | 1 of 1 in both original and portrait crop | The portrait run started at 3.04 s. The largest live gap was 200 ms. The original had a 400 ms gap. |
| [Push-up, tight front view](https://www.dvidshub.net/video/590723/follow-me-fitness-normal-base-push-up) | Neither framing started | Wrists or elbows were out of bounds. Check the hand and arm prompts. |
| [Squats](https://www.dvidshub.net/video/517502/body-weight-squat) | 3 of 3 in both original and portrait crop | Oblique standing view. |
| [Forearm plank](https://www.dvidshub.net/video/825280/forearm-plank) | 5 seconds in side view, no start in front crop | Side view remains necessary to see alignment. The starting hold does not count. |
| [Jumping jacks](https://commons.wikimedia.org/wiki/File:Jumping_Jacks-GcfADxQr0kI.webm) | 7 of 7 wide, 0 of 7 cropped | A narrow crop can lose the arms on opening even when setup succeeds. |
| [Stationary reverse lunges](https://www.dvidshub.net/video/551833/stationary-reverse-lunge) | 2 of 2 | The oblique camera foreshortened the second step. |
| [Mountain climbers](https://www.dvidshub.net/video/757659/one-minute-mountain-climber-challenge) | No start | The high plank before moving was too brief for a stable calibration. |
| [Wall sit](https://www.dvidshub.net/video/757666/one-minute-wall-sit-challenge) | 0 seconds against about 6 visually seated | Knees measured around 136° in the shallow second hold. The app requires 75–112°. Test a deeper, labeled hold before adjusting this rule. |
| [Burpee](https://www.dvidshub.net/video/757663/one-minute-burpee-challenge) | No start for a visible rep | The starting stance did not stay stable long enough. |
| [High knees](https://www.dvidshub.net/video/558574/high-knees) | No start | Side view with feet cropped. Needs a front-view positive clip. |
| [Jump squat, calf raise and an additional push-up](https://github.com/namnq/workout-free-videos) | Jump squat and push-up did not start. Calf raise calibrated after 2.33 s of a 3 s loop. | These short demonstration loops lack a sufficient setup and complete measured cycle. Treat them as supplementary inputs, not verified participant recordings. |

## Repeat locally

Use Node, npm dependencies, Edge and FFmpeg on PATH. Set FFMPEG to the local executable path if needed, and CAMERA_BROWSER to another installed Chromium channel if desired. No server is started. The test browser serves only the local model, runtime and decoded frames via request interception. No game login is involved. This is a developer tool and never submits results.

1. Keep videos in the ignored `.camera-qa` folder outside `public`. The test machine already has the reference clips and manifest. A fresh checkout requires local footage. [Example cases](../tools/camera/examples.json) list the original filenames and timestamps.
2. In `.camera-qa/cases.json`, supply an array of cases. Each needs a unique id, move, relative file and duration in seconds. Optional start is a time in seconds. Use expected for a manual count or whole seconds *after* setup. A null expected is diagnostic only. Use tolerance 1 for a timed hold if appropriate.
3. Run `npm run test:camera -- .camera-qa/cases.json --all`. The JSON report is saved beside the manifest. A mismatch, missing setup, live gap over 900 ms, low sample rate, unlabeled case or decoder failure returns a nonzero status. The all option also fails on missing movements. The diagnostic set above intentionally returns a nonzero status.
4. The optional debug flag `--debug` writes per-frame pose traces beside the manifest. Keep these local. The runner removes decoded PNGs on normal completion. Use only footage you have permission to test.

`portrait: true` crops the center of a landscape video to 3:4 as a stress test. Omit this for actual portrait recordings. A crop cannot reproduce a different lens, angle, depth, performance or distance. The runner samples source timestamps without interpolating frames. It checks the 3-second setup for scored movements and the actual lab calibration for the other eight. Counts after a simulated interruption are diagnostic only. Server, permission, autofocus and live phone timing require separate device tests.

## Next recordings

Use an upright phone on the floor facing the athlete, a side-on phone and a deliberately too-close negative control. Start with five seconds in the guide pose. Record three complete reps and a partial rep, or a ten-second hold. Remain in view for two seconds after the last return. Record the actual distance, angle, phone model, lighting and an independent count. Include slow and fast motions and different participants. The distances and angles in the guide are starting suggestions, not measured device-specific thresholds.
