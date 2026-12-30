# Hunter Rooms

Choose **Voice Rooms** next to **News** in the main navigation. Rank E hunters can see the unlock requirement. From Rank D, hunters can choose the public lounge or their own clan hall.

## Enable the feature

1. Start with the database at phase 83. If the latest installed migration is phase 82, apply [phase 83](migrations/20270205_phase83_relics.sql) first. Run [phase 84](migrations/20270206_phase84_hunter_rooms.sql) once in the Supabase SQL Editor.
2. Use a LiveKit project or a reachable self-hosted LiveKit server. In [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets), set `LIVEKIT_URL` to its secure WebSocket URL (`wss://…`), `LIVEKIT_API_KEY` to the project key and `LIVEKIT_API_SECRET` to the signing secret. Keep the key and secret out of Vite, Capacitor, Git and browser storage. Use separate projects for staging and production.
3. From `system-fitness`, use the [Supabase CLI](https://supabase.com/docs/guides/functions/deploy) with the intended project. Keep JWT verification enabled. The function forwards the session to PostgREST using the platform's built-in `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy hunter-voice
```

4. Install dependencies with `npm ci`, run `npm run build`, then deploy the web build over HTTPS. For Android, sync the build with `npx cap sync android` and rebuild the native app. The updated manifest includes [microphone permission](https://developer.android.com/media/platform/mediarecorder) and audio routing permission. Test on a physical phone.
5. Add trusted moderators and verify both rooms with two accounts. Without the function or LiveKit configuration, seats, room chat and moderation still work. The voice control offers a retry. Opening the room does not request microphone permission.

## Access and moderation

Hunters with completed onboarding and Rank D or above can enter the public lounge and their own clan's hall. There is no additional age gate. A room holds 30 people including six speakers. The signed-in account has one active social room session across devices. PvP sessions and Gold are independent. A hunter who joins another room drops their old seat.

A clan leader can tap the participant count, select a member and appoint or dismiss a room moderator. For public moderators and community clans without a leader, use the SQL Editor as an administrator. Substitute the actual account UUID. For a clan, use `clan-` followed by its ID in place of `public`.

```sql
insert into public.hunter_room_staff(space,hunter)
values ('public','REPLACE_WITH_HUNTER_UUID') on conflict do nothing;

-- To revoke this assignment later, run separately.
-- delete from public.hunter_room_staff where space='public' and hunter='REPLACE_WITH_HUNTER_UUID';
```

Tap a portrait, name in the member list or chat message to open controls. Personal mute affects the current session. Blocking removes mutual follows and prevents sharing a room in either direction. Room moderators can remove messages, pause mic access for five minutes or remove someone for ten minutes. A moderator cannot act against the clan leader. Only the leader can moderate another clan moderator.

The last 50 messages are kept per room, separately from ordinary Hunter chat. Disbanding a clan clears its room. Reports are private and include a message copy when applicable. A voice report stores the room, participant, session ID, reason and time. The app does not record audio. Review open reports using the SQL Editor.

```sql
select id, space, reported, subject, reason, excerpt, event_id
from public.hunter_room_reports
where reviewed_at is null order by reported;

-- After review, use the matching report ID.
-- update public.hunter_room_reports set reviewed_at=now() where id='REPLACE_WITH_REPORT_UUID';
```

## Local checks

`npm run demo` uses disposable local data with text chat and no audio service. For two accounts and live media, run the official [LiveKit development server](https://docs.livekit.io/transport/self-hosting/local/) in a separate terminal on the same machine. Use the test credentials only on loopback.

```powershell
livekit-server --dev --bind 127.0.0.1 --node-ip 127.0.0.1
```

```powershell
$env:SYSFIT_ROOM_DEMO = '1'
npm run demo
```

Use two separate browser profiles or windows with isolated cookies at `http://127.0.0.1:5180/auth/login`. Sign in as `demo@example.test` and `mira@example.test`, both with the demo password `Hunter123!`. Keep both windows visible. In this mode both hunters belong to Iron Republic and the first is a room moderator. Stop and restart the demo without the variable to return to the default fixtures.

```sh
npm run test:run -- supabase/tests/hunter-rooms.test.mjs src/test/hunter-rooms.test.tsx src/test/room-audio.test.ts
```

## Release checks

- Verify that listeners can hear a seated hunter. An open seat starts muted. Unmute requests microphone access and highlights a speaking portrait. Denying permission should leave chat usable. Test browser autoplay recovery and headset output.
- Claim the same seat from both devices. Only one should succeed. Move to an open seat, step down, change rooms and background the app. Verify that capture stops and the audience loses the audio. A disconnected session expires after 30 seconds without a heartbeat.
- Verify room history, local mute, report review, moderator removal, rejoin cooldown, blocking and leaving the clan from another device. Verify a fresh login cannot resume another account's media session.
- Try two physical devices on different networks, including Android. Check reconnection after network loss and monitor bandwidth and service usage at the intended concurrency.

Room clients refresh the database snapshot every three seconds. The [LiveKit participant API](https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/) enables listening after a second membership check and grants microphone publishing only to a seated session. A 45-second connection token by itself has neither permission. Clients limit their outgoing audio to current session IDs. Connected clients request media reconciliation on roster changes and periodically. Expired database sessions are excluded on read and reclaimed on the next room action. This is client-driven reconciliation, so a database change and media disconnection can happen at different times.
