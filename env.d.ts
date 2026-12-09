/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  /** Cloudflare Turnstile site key (public). The login form has no widget when this is empty. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** Public address of the app, for example https://sensei.example.com. Link previews use it. */
  readonly VITE_SITE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
