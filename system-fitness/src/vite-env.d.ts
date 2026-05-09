/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_AUTH_REDIRECT_ORIGIN?: string;
  readonly VITE_AUTH_WEB_REDIRECT_ORIGIN?: string;
  readonly VITE_AUTH_NATIVE_REDIRECT_ORIGIN?: string;
  readonly VITE_AUTH_EMAIL_REDIRECT_ORIGIN?: string;
  readonly VITE_AUTH_APP_REDIRECT_ORIGIN?: string;
  readonly VITE_SYSFIT_DEMO_FEED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
