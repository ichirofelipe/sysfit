# SYSFIT 1.0.30 · Front push-up checks

Use Assessment → Practice → Push-ups to try the setup without changing your ratings. Position the phone in front of both hands. About a metre is a starting point. Check that both elbows fit at the widest point of the movement. Move the phone farther back if either arm is clipped. If the torso obscures the legs, slightly raise or offset the phone.

## Reading the preview

- **Too close** and **Too far** use visible landmark bounds and scale. These are framing estimates. They do not measure physical distance.
- **Tilt down** asks for more room at the bottom of the picture. **Too low** asks for a return to the extended starting position.
- **Lower down** means the top has been recognized. **More depth** means the bend has not yet met the counting threshold. **Push up** means the low point was recognized. Wait for the check mark and new total at the top.
- A brief uncertain sample earns no credit. An official push-up assessment with no counted reps and at least three gaps of 400 ms or more that include missing observations, or more than 25% missing observations, requests a reset. This is a client-side protection against an unreliable zero. A valid, continuously tracked zero can still lower the rating. Do not assume every missed movement will trigger a reset.

## Reproduce the checks

Use the [local replay tool](camera-replay-1.0.27.md). The original [low front-view demonstration](https://www.dvidshub.net/video/283728/push-up-demonstration) supplies one repetition beginning with a setup hold at 66.1 s. The repeated clip uses three copies of the same 7.25-second excerpt. This checks the counter across multiple cycles, without adding independent participants. The tight alternative clip in the earlier report loses the wrists and remains unsuitable for scoring.

The camera tests also rotate synthetic 3D landmarks to simulate a low phone, exercise hidden-leg returns, and check that a bent leg, moving hands, missing wrists and partial returns cannot earn a rep. Device-specific lens, lighting, pose tracking and real user performance still need testing. No new database migration is required after phase 75.
