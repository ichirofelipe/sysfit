# SYSFIT camera startup validation

The previous countdown required three uninterrupted seconds of perfect samples. A single low-confidence wrist could restart it. The guide also treated any readable skeleton as green, even if the starting position was wrong.

## Changes

- Read both sides independently in pixels. Prefer the last complete side when confidence changes by less than 0.08. Never assemble one pose from disconnected left and right joints.
- In assessment and championship setup, accumulate three seconds of good observations. An isolated missed wrist or borderline joint angle pauses progress. The next acceptable sample can resume it within 550 ms. Missing samples earn no credit. At most 250 ms is credited per good reading.
- Reset on a clearly different pose, multiple people, a longer gap, or fewer than four acceptable observations in the last eight. Require a fresh valid frame to start. Practice and benchmark setup use the same logic with their own shorter timers.
- Keep raw angle samples and server scoring intact. The tolerance for starting a check cannot complete a rep or extend a scored hold. Championship endurance still ends on the first tracking loss or invalid hold.
- Movement Lab v3 separately tolerates up to 450 ms of lost landmarks in initial calibration. Partial movements are still discarded after tracking loss.

## Evidence and limitations

The [MediaPipe graph](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/cc/vision/pose_landmarker/pose_landmarker_graph.cc) only turns on its landmark smoothing for one pose. SYSFIT requests two to detect a bystander. [MediaPipe's Web guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web) documents visibility and separate tracking and detection settings. [Google's pose classification guidance](https://developers.google.com/ml-kit/vision/pose-detection/classifying-poses) discusses camera angle limitations and testing across body shapes and environments. The numerical tolerances above are SYSFIT engineering choices pending participant testing.

Run `npm run test:run -- --maxWorkers=4` from system-fitness. Tests use synthetic landmarks, mocked media streams, simulated timers and local databases. They exercise application logic after inference. They do not measure the camera model's accuracy on real people.

## Device validation before competitive rollout

1. Start in Arena → Practice Grounds → Push-ups. Turn on hands-free start. Use a stationary, level phone facing the side of the body. Include the near wrist and ankle. Repeat facing the other way.
2. For each phone and participant, repeat with bright and dim light, different clothing, and slight off-axis views. Record time from reaching the top position to countdown completion, resets, and the last displayed cue. Compare against 1.0.22. Do not collect identifiable video.
3. Check that an extended-arm start survives a momentary wrist occlusion. Check that a sustained low position, kneeling, leaving the frame, or adding another person prevents a start. Verify a stopped camera releases its indicator.
4. Compare observed and counted complete reps, partial reps and hold durations separately. Include changeovers, camera permission denial and retry, backgrounding and a frozen stream. Use test accounts for timed checks and limited championship attempts.
5. If failures persist, compare the Lite and Full models on the same participant scenarios. Track missed starts, false starts, completed-rep error, frame rate, latency and thermal slowdown. Validate changes against the server's sample timing requirements before changing models or score thresholds.
