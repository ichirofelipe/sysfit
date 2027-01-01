# Hunter Rooms

Choose **Voice Rooms** next to **News**. Rank D hunters and above can join live rooms for free. A one-time purchase of 500 Gold unlocks one personal room per hunter. The server checks the balance and records the debit in the wallet. Repeated purchases return the current balance without charging again.

- **Start public** lists the room for eligible hunters while the owner is present.
- **Start private → PIN** lists a locked room. The owner chooses a four-digit PIN each time. The database stores a salted hash and pauses attempts for a minute after five failures from the same hunter. Invited hunters can skip the PIN.
- **Start private → Invite only** hides the room from everyone except invitees. Choose **Invite hunters** inside either private mode. Search friends, clanmates and hunters in the public directory. The invitation appears in the recipient's **Live rooms** list.
- **End room** disconnects guests. Leaving, switching rooms or hiding the app also ends a hosted session. A lost connection expires after 30 seconds. Reopening clears chat, admin access, seat mutes, PIN and invitations.
- Each clan has one members-only room with 10 speaker seats. Any eligible member can enter without a purchase or leader. It stays available when members leave.

## Enable the feature

1. Apply migrations in order through phase 92, including [phase 91](migrations/20270213_phase91_personal_voice_rooms.sql) for room ownership. Then apply [phase 93](migrations/20270215_phase93_voice_room_seats.sql) for main seats and admins, [phase 94](migrations/20270216_phase94_hunter_tokens.sql) for weekly Token earnings and [phase 95](migrations/20270217_phase95_clan_voice_room.sql) for clan rooms. The existing `hunter-voice` function uses the new database grants without changes.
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

Hunters must have completed onboarding and reached Rank D. There is no additional age gate. A room holds 30 people. The signed-in account has one active social room session across devices. A hunter who joins another room drops their old seat.

Personal rooms have six regular seats and two main seats. The owner starts in the first main seat with the microphone off and can move to any open seat. Owners stay seated until ending the session. Tap the participant count, choose a hunter and select **Make room admin**. One admin can serve per opening. The role ends on dismissal, departure or session expiry. Dismissing an admin in a main seat moves them to the audience.

The owner and admin can mute or unmute empty and occupied seats in **Room controls**, change an existing PIN, delete messages and remove guests for ten minutes. Admins cannot remove the owner, change the owner's current seat mute, grant admin access or invite hunters. PIN rotation keeps current guests and invitations. Only the owner starts a session or chooses the access mode. Future room decorations are reserved for the owner and will use Hunter Tokens.

Seat mutes apply to everyone who sits there. A muted seat has listener permissions. Moving between two unmuted seats preserves an active mic. After a seat mute, move to an unmuted seat and tap **Unmute** to broadcast again. **Mute for me** affects playback on your device alone.

The clan president is the existing clan leader. The president can appoint or remove one VP under **My Clan → Vice president**. Both officers join in their own top seats with their microphones off. They can step down and use the eight regular seats like everyone else. A vacant top seat stays reserved. Leaving the clan ends the VP role. Transferring the presidency to the VP frees the VP title.

Personal room owners moderate their sessions. A clan president can tap the participant count, select a member and appoint or dismiss a room moderator. VP access and moderation are independent. For community clans without a leader, use the SQL Editor as an administrator. Substitute the clan ID and account UUID below.

```sql
insert into public.hunter_room_staff(space,hunter)
values ('clan-REPLACE_WITH_CLAN_ID','REPLACE_WITH_HUNTER_UUID') on conflict do nothing;

-- To revoke this assignment later, run separately.
-- delete from public.hunter_room_staff where space='clan-REPLACE_WITH_CLAN_ID' and hunter='REPLACE_WITH_HUNTER_UUID';
```

Tap a portrait, name in the member list or chat message to open controls. Personal mute affects the current session. Blocking removes mutual follows and prevents sharing a room in either direction. Clan moderators can remove messages, pause mic access for five minutes or remove someone for ten minutes. A moderator cannot act against the clan president. Only the president can moderate another clan moderator.

The last 50 messages are kept per room, separately from ordinary Hunter chat. Disbanding a clan clears its room. Reports are private and include a message copy when applicable. A voice report stores the room, participant, session ID, reason and time. The app does not record audio. Review open reports using the SQL Editor.

```sql
select id, space, reported, subject, reason, excerpt, event_id
from public.hunter_room_reports
where reviewed_at is null order by reported;

-- After review, use the matching report ID.
-- update public.hunter_room_reports set reviewed_at=now() where id='REPLACE_WITH_REPORT_UUID';
```

## Local checks

`npm run demo` uses disposable local data with text chat and no audio service.

### Two-browser demo

Run `npm run demo:rooms` from `system-fitness`. This starts a separate in-memory demo at [port 5181](http://127.0.0.1:5181/auth/login). It uses a direct WebRTC connection between the two test browsers on this computer. Only the two seeded accounts have audio in this mode.

1. Sign in with the prefilled Rank D account `demo@example.test`. Open a private window and sign in as `mira@example.test`. Both use `Hunter123!`.
2. Keep the windows visible side by side. Open **Voice Rooms** in both. Demo Hunter has 1,500 Gold and Mira has 1,000. Buy a room with either account and start a session. Join from the other account's live list. Both hunters can also enter **Iron Republic** independently.
3. In the clan room Demo Hunter is president and Mira is VP. Verify both start in their reserved seats. Select **Unmute** and allow microphone access. Use headphones to avoid feedback. The other hunter can listen from the audience. Leaving the room or hiding the tab stops capture.

### LiveKit integration

Use this setup to check the production media path and LiveKit permissions. Run the official [LiveKit development server](https://docs.livekit.io/transport/self-hosting/local/) in a separate terminal on the same machine. Use the test credentials only on loopback.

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
- Claim the same seat from both devices. Only one should succeed. Mute the guest seat, verify that capture stops and try moving to another seat. Promote the guest, rotate the PIN and verify that dismissing the admin releases their main seat. Verify that stepping down, changing rooms and backgrounding the app stop capture. A disconnected session expires after 30 seconds without a heartbeat.
- Verify room history, local mute, report review, moderator removal, rejoin cooldown, blocking and leaving the clan from another device. Verify a fresh login cannot resume another account's media session.
- Try two physical devices on different networks, including Android. Check reconnection after network loss and monitor bandwidth and service usage at the intended concurrency.

Room clients refresh the database snapshot every three seconds. The [LiveKit participant API](https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/) enables listening after a second membership check and grants microphone publishing only to a seated session. A 45-second connection token by itself has neither permission. Clients limit their outgoing audio to current session IDs. Connected clients request media reconciliation on roster changes and periodically. Expired database sessions are excluded on read and reclaimed on the next room action. This is client-driven reconciliation, so a database change and media disconnection can happen at different times.
