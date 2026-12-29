# SYSFIT authentication setup

The signed Android build uses the hosted Supabase project. The in-memory demo has its own accounts and never sends mail or opens Google.

## Hosted project

1. In Authentication → URL Configuration, set Site URL to the deployed web app. Use its public HTTPS origin. Add each exact redirect URL below, replacing `YOUR_DOMAIN`. Include local URLs only for the development environments you actually use.
2. In Authentication → Providers, enable Email, signup and email confirmations. Keep email verification enabled.
3. For Google, create a web OAuth client in Google Cloud. Register the exact redirect URI shown in Supabase's Google provider panel. For this project it is `https://stizhuhtwmlimicizxwl.supabase.co/auth/v1/callback`. Configure the Google consent screen, audience and test users if in testing. Save the client ID and secret inside the Supabase Google provider panel and enable the provider. The app checks provider availability before launching sign-in.
4. For public signup, configure a custom SMTP sender with a verified domain. Review Supabase Auth logs and sender delivery events, including rejected recipients, bounces, suppression and rate limits. The default mail service restricts recipients to the project team. A successful resend HTTP response does not guarantee that the address is eligible or mail was delivered.
5. In Authentication → Email templates, configure Confirm signup and Reset password. Include the code and link from the examples below. Disable link tracking that rewrites confirmation URLs. Do not add a hard-coded Site URL or localhost link to these templates.

## Redirect allowlist

- `com.sysfit.app://auth/auth/callback`
- `com.sysfit.app://auth/auth/reset-password`
- `https://YOUR_DOMAIN/auth/callback`
- `https://YOUR_DOMAIN/auth/reset-password`
- For local development, `http://localhost:5173/auth/callback` and `http://localhost:5173/auth/reset-password` if the app runs at that origin.

The first `auth` in the native URLs is the host. The second begins the React route. Web builds return to the initiating browser origin. Serve the single-page application on direct requests to both web routes. Android opens its registered scheme directly. The older `/auth/mobile-callback` route still handles outstanding PKCE links. The old email redirect variable is no longer used.

Set `VITE_SUPABASE_URL` and the public `VITE_SUPABASE_ANON_KEY` for the correct project. Keep Google client secrets, server credentials and SMTP passwords out of the client. Use the default Android origin `com.sysfit.app://auth` in the manifest and app. Never put login codes, verification links or tokens in logs.

## Confirm signup template

```html
<h2>Verify your SYSFIT email</h2>
<p>Enter this one-time code in SYSFIT</p>
<p style="font-size:26px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
<p>Or <a href="{{ .ConfirmationURL }}">verify your email</a> on the device where you signed up.</p>
<p>Use one method only. If you didn’t request this, ignore this email.</p>
```

## Reset password template

```html
<h2>Reset your SYSFIT password</h2>
<p>Enter this one-time code on the SYSFIT recovery screen</p>
<p style="font-size:26px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
<p>Or <a href="{{ .ConfirmationURL }}">choose a new password</a> on the device where you started.</p>
<p>Use one method only. If you didn’t request this, ignore this email.</p>
```

## Acceptance checks

- Use an approved test inbox outside the organization. Confirm receipt, verify one fresh signup with a code, and another with a link. Check onboarding, closing and reopening the app, logout and login. For an existing unconfirmed account use Login → Verify email or resend. Avoid repeated signup requests.
- Check expired and reused links, social login cancellation and retry. Test the link with the Android app running and with it closed. Start and finish PKCE in the same installation or browser. Opening a link elsewhere can lose access to the stored verifier. Request a fresh code instead.
- Request a recovery email, set a new password and log in again. Check that an unrelated signed-in account cannot submit the recovery form.
- Confirm Google returns to SYSFIT for a new and returning hunter. Verify the browser never lands on localhost in the Android build.

See Supabase's [Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [mail delivery guide](https://supabase.com/docs/guides/auth/auth-smtp), [email templates](https://supabase.com/docs/guides/auth/auth-email-templates) and [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow).
