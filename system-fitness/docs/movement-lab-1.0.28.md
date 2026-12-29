# Movement Lab camera checks for SYSFIT 1.0.28

The selected video suite covers all 11 camera movements. Across the main and stress replays, 16 positive counts and three zero controls matched. Two additional wrong-exercise checks could not calibrate. These are regression examples used during development. They do not estimate accuracy on new people or phones. The eight Movement Lab exercises remain practice only. Nothing in the replay submits game results.

## What changed in detector 5

| Exercise | New behavior | Local video result after setup |
| --- | --- | --- |
| [Mountain climbers](https://www.dvidshub.net/video/757659/one-minute-mountain-climber-challenge) | A steady high plank can calibrate in 600 ms with at least eight clear samples. A knee drive must persist across frames with support and alternating sides. | 4 of 4 drives |
| [High knees](https://www.pexels.com/video/man-exercising-high-knees-6326808/) | Stand still or use two alternating lifts to establish the floor under each supporting foot. The setup lifts are excluded. | 4 of 4 subsequent lifts in portrait |
| [Wall sit](https://www.dvidshub.net/video/757666/one-minute-wall-sit-challenge) | Setup works standing or already seated. Both knees still need to measure 75–112°. The visible ankle can anchor a hold when the other ankle jitters. Wall contact is unobservable. | 5 whole seconds in the deeper hold. The later shallow hold registered 0 seconds. |
| [Burpee](https://www.dvidshub.net/video/757663/one-minute-burpee-challenge) | The plank requires hand support. Wrist visibility during standing no longer blocks setup. Crouch, plank, tuck and return must all be visible. | 1 of 1 |
| [Squat jumps](https://www.dvidshub.net/video/549351/prisoner-squat-jump) | Front or side view. Both feet must leave the floor and land. The landing can begin the next squat. | 5 of 5 front and 1 of 1 in the [short side demo](https://github.com/namnq/workout-free-videos) |
| [Calf raises](https://www.dvidshub.net/video/636502/explosive-calf-raise) | Average the initial foot position. Recalibrate after both feet shift. Check heel rise relative to toes, plus ankle and hip travel for subtle lifts. | 5 of 5 after a step onto a platform and automatic recalibration |

The [ordinary squat control](https://www.pexels.com/video/woman-working-out-at-home-4487994/) registered zero squat jumps, but it also had a 1.2-second tracking gap. A missing start is never accepted as a zero. The [other five exercises and original diagnostics](camera-replay-1.0.27.md) include cropped and short clips that still need better framing. The new suite reuses the low front push-up and squat videos in both original and portrait crops, a side plank, wide jumping jacks and reverse lunges. These matched one push-up, three squats, five seconds, seven jacks and two lunges respectively.

## Additional stress checks

The deep wall sit initially stopped at two seconds in the portrait crop. After adjusting for disagreement between the two estimated thigh heights during a hold, the crop and original both recorded five seconds. The shallow control still registered zero. The cropped front squat jumps matched all five despite one tracking gap. Three ordinary squats gave zero jumps with continuous tracking.

The same three-squat clip did not meet the calf-raise foot placement or burpee side-view setup. Both tests were inconclusive. Keep them separate from the 19 calibrated cases. To replay them, duplicate the plain-squat-vs-jumps entry with unique IDs and change its move to calves and burpees respectively.

## Reproduce locally

Use the [replay instructions](camera-replay-1.0.27.md#repeat-locally) and copy [practice.json](../tools/camera/practice.json) into `.camera-qa/` beside the local videos. Paths are relative to the manifest. Use the filenames in the manifest or adjust them locally. The calf clip uses one camera from the split-screen source. To isolate that view, run `ffmpeg -i cr.mp4 -vf crop=512:288:256:288 -an -c:v libx264 -crf 15 cr-side.mp4` in the diagnosis directory. The clips and raw pose traces stay local.

- Run `npm run test:camera -- .camera-qa/practice.json --all` for the bundled pose models. The report includes setup progress, calibration count, tracking losses, discarded sequences and count timestamps. Review these alongside the totals.
- Run `npm run test:run -- src/test/lab-variation.test.ts src/test/movement-lab.test.ts src/test/lab-camera.test.ts` for controlled tests without footage. The matrix varies timing, aspect ratio, mirroring, simulated perspective and landmark jitter. It exercises the counter independently of MediaPipe.
- On a real phone, use Movement Lab in free practice with the estimate hidden. Have an observer count after calibration, then compare with the app. Check a natural floor placement and a deliberately tight framing separately. Record the phone, lens, angle, distance, lighting and interruptions. A digital crop does not simulate a floor-level camera.

Keep new participants and devices separate from the development clips. Check completion rates, false counts, setup time and interruptions before considering ranked play.
