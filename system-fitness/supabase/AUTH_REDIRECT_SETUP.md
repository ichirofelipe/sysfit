# SysFit Auth Redirect Setup

Add these URLs in Supabase Dashboard -> Authentication -> URL Configuration.

Set **Site URL** to the production web app URL, not localhost:

```text
https://YOUR_DOMAIN
```

## Redirect URLs

- Web callback: `https://YOUR_DOMAIN/auth/callback`
- Web password reset: `https://YOUR_DOMAIN/auth/reset-password`
- Android app callback: `com.sysfit.app://auth/auth/callback`
- Android app password reset: `com.sysfit.app://auth/auth/reset-password`
- Local development callback, optional: `http://localhost:5173/auth/callback`
- Local development password reset, optional: `http://localhost:5173/auth/reset-password`

## Environment Variables

Use `.env.local` for local development:

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
VITE_AUTH_EMAIL_REDIRECT_ORIGIN=com.sysfit.app://auth
VITE_AUTH_WEB_REDIRECT_ORIGIN=https://YOUR_DOMAIN
VITE_AUTH_NATIVE_REDIRECT_ORIGIN=com.sysfit.app://auth
```

Email verification and password reset use `VITE_AUTH_EMAIL_REDIRECT_ORIGIN`, so they can open the installed app even when signup is tested from a local browser.
If `VITE_AUTH_EMAIL_REDIRECT_ORIGIN` is not set, email links default to the native app origin.
If `VITE_AUTH_WEB_REDIRECT_ORIGIN` is not set, web OAuth redirects fall back to the current browser origin.
If `VITE_AUTH_NATIVE_REDIRECT_ORIGIN` is not set, installed Android builds use `com.sysfit.app://auth`.

If verification links still point to localhost, the `com.sysfit.app://auth/auth/callback` redirect is probably missing from the Supabase allowlist, or Supabase Site URL/email template is still set to a localhost URL.

## Google Provider Checklist

- Enable Google in Supabase Dashboard -> Authentication -> Providers.
- Add the Google Client ID and Client Secret from Google Cloud Console.
- Add the Supabase callback URL shown in the Google provider panel to Google Cloud authorized redirect URIs.
- Add the web and Android redirect URLs above to Supabase redirect allowlist.

## Reusing A Deleted Test Email

Deleting a row from `profiles` does **not** delete the login account. Supabase Auth accounts live in `auth.users`.

To reuse the same email for a fresh signup:

1. Open Supabase Dashboard -> Authentication -> Users.
2. Search for the email.
3. Delete that Auth user.
4. Then sign up again in the app.

If the Auth user still exists but is unverified, use the app's "Resend verification email" button instead of creating a duplicate account.
