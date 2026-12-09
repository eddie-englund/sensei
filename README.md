# Sensei

A mobile-first workout tracker. You build a mesocycle (a block of training weeks), log your sets each session, and the app adjusts the plan for later weeks from your feedback.

Vue 3 + Vite frontend, Supabase (Postgres + Auth) backend. This repo holds the frontend and the database schema; there is no custom server.

## Stack

- **Vue 3**, TypeScript, Pinia, file-based routing (`vue-router/auto-routes`)
- **Tailwind CSS v4** for all styling
- **Supabase** for Postgres, row level security, and sign-in with an email code or a passkey
- **Vitest** for unit tests, **Playwright** for end-to-end tests
- Deployed as static assets on Cloudflare (`wrangler.jsonc`)

## Getting started

Requirements: Node `^22.18` or `>=24.12`, pnpm, and Docker or Podman for the local Supabase stack.

```sh
pnpm install
pnpm supabase:start   # start local Postgres, Auth, Studio
pnpm supabase:env     # write .env.local so the app uses the local stack
pnpm dev
```

`.env` points at the production Supabase project. `.env.local` is gitignored and wins over `.env`, so day-to-day work stays on the local stack. Do not edit `.env.local` by hand; `pnpm supabase:env` writes it.

Sign-in is by a code that the app sends in an email, or by a passkey. On the local stack the email goes to Mailpit at http://127.0.0.1:54324. The email also has a link, but the code is the primary method: a link opens in the default browser, and an app on the home screen of a phone does not share its session with that browser.

Passkeys work on `http://localhost:5173` only, not on `http://127.0.0.1:5173`, because a browser does not accept an IP address as the passkey domain. A user adds a passkey in the Account sheet after the first sign-in.

The hosted project needs three settings in the Supabase dashboard:

- **Authentication → Passkeys**: enable passkeys. Set the Relying Party ID to the domain of the app. Do not change it later, because a change makes all registered passkeys unusable.
- **Authentication → Emails → Magic Link** and **Confirm signup**: use the content of `supabase/templates/sign_in.html`, so that the email shows `{{ .Token }}`.
- **Authentication → Sign In / Providers → Email → Email OTP Length**: the login page accepts 6 to 10 digits.

## Link previews

`index.html` has the description, Open Graph, and X card tags. The image is `public/og-image.png` (1200 × 630).

- Set `VITE_SITE_URL` to the public address of the app (for example `https://sensei.example.com`) in the build environment. Most preview services ignore a relative image URL. Without the variable, the URLs are relative.
- To change the image, edit `scripts/og/og-image.html` and run `pnpm og:render`. The command also makes `public/apple-touch-icon.png` from `public/favicon.svg`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Start the dev server |
| `pnpm build` | Type-check and build for production |
| `pnpm test:unit` | Run Vitest (add a name to filter) |
| `pnpm test:e2e` | Run Playwright on all browser projects |
| `pnpm lint` | oxlint, then eslint, both with `--fix` |
| `pnpm format` | Format `src/` with oxfmt |
| `pnpm supabase:start` / `:stop` | Start or stop the local Supabase stack |
| `pnpm supabase:reset` | Rebuild the local database from the migrations |
| `pnpm supabase:env` | Point `.env.local` at the local stack |

Run lint, format, unit tests, and e2e tests before you open a pull request. For the first e2e run, install the browsers with `npx playwright install`.

The e2e tests mock every Supabase request (`e2e/support/`), so they do not need the local stack.

## Project layout

```
src/
  pages/              one file per route
  components/         shared UI (App* components are the building blocks)
  stores/             Pinia stores; all Supabase access goes through these
  composables/        page logic shared across components
  utils/progression/  the feedback loop rules (pure functions, no Supabase)
supabase/migrations/  the database schema, as numbered SQL files
e2e/                  Playwright specs and Supabase mocks
```

`CLAUDE.md` has the architecture notes: routing, the auth guard, and the single Supabase client.

## Database migrations

The schema is plain SQL in `supabase/migrations/`, one numbered file per change (`028_add_something.sql`). The Supabase CLI applies the files and records each one in a history table, so a migration runs exactly once per database.

**Always change the schema with a migration file.** Do not run schema SQL in the Supabase dashboard: the history table will not know about it, and the next push will try to run it again.

### Local

```sh
pnpm supabase migration up      # apply new migration files, keep your data
pnpm supabase:reset             # drop everything and replay all migrations
```

### Production

The CLI talks to the **local** database unless you pass `--remote`.

One-time setup per machine:

```sh
pnpm supabase login
pnpm supabase link --project-ref <project-id>   # id is in the dashboard URL
```

To ship new migrations, after the pull request is merged:

```sh
pnpm supabase migration list --remote    # compare local files with production
pnpm supabase db push --remote --dry-run # show what would run
pnpm supabase db push --remote           # run it
```

### If production and the history disagree

`migration list --remote` shows a file as not applied, but the change is already in production (for example, it was run by hand). Mark it as applied instead of running it again:

```sh
pnpm supabase migration repair --remote --status applied 028
```

This only edits the history table. To check that the schemas really match first, dump both and diff them:

```sh
pnpm supabase db dump --linked --schema public -f remote.sql
pnpm supabase db dump --local  --schema public -f local.sql
```

### Rules of thumb

- A migration that has reached production is frozen. Fix mistakes with a new migration.
- Data migrations (seeds, backfills) are not safe to run twice unless written for it. `023_backfill_target_sets_cascade.sql` in particular must not be re-run: it would undo sets that users removed for one week only.
- Every new table needs row level security and a policy. Follow the ownership pattern in the existing migrations, and index foreign key columns.

## Supabase MCP server

`.mcp.json` connects coding agents (Claude Code and others) to the production project through Supabase's hosted MCP server, for reading the schema, logs, and advisors. Authorize it once with `/mcp` in an interactive session.

It can also write to production. Keep schema changes in migration files and ship them with `db push`; use the MCP server to inspect, not to migrate. Add `&read_only=true` to the URL in `.mcp.json` to enforce that.

## The feedback loop

After each muscle group in a workout, the app asks about recovery, pump, workload, and joint pain, and each set can record reps in reserve (RIR). From the answers and the performance trend it may add or remove one set in later weeks, recommend an exercise swap, or recommend a deload. Every automatic change is logged with its reason, and the user can undo or change it from the badge on the exercise.

The rules live in `src/utils/progression/` as pure functions with their own tests. All thresholds (RIR targets, volume limits, what counts as "stagnant") are in `src/utils/progression/config.ts`. They are starting defaults, not validated limits.
