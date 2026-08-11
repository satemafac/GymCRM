# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Documentation (read first for product decisions)

- `docs/PRD.md` — requirements v2.0 (2026-07-03), prioritized P0–P2 with non-goals; the source of truth for scope
- `docs/roadmap.md` — the north-star product roadmap: features, phases, UX, technical priorities, business/retention/scale capabilities
- `docs/build-phases.md` — tactical engineering companion to the roadmap: phases mapped onto the codebase with exit criteria
- `docs/market-research.md` — verified competitive analysis (My PT Hub, Acuity, Trainerize, TrueCoach, Everfit, PT Distinction + landscape)
- `docs/competitor-ux-notes.md` — UX teardown of client-provided My PT Hub/Vagaro screenshots with design directives for our PWA
- `docs/exercise-library-seed.json` — the trainer's curated 127-exercise library (6 categories), seed data for Phase 2
- `docs/data-model.md` — Postgres/Supabase data model (v2.1, 2026-07-07)

Raw client-provided competitor captures (screenshots + strategy PDF) live outside the repo at `/Volumes/Developing/GymCRM Competitor Captures/`.

## Architecture

The app is a **multi-tenant hybrid personal-trainer platform**, delivered as an installable PWA. It was re-platformed off a Firebase/Vite/Express prototype onto a Vercel-native stack on 2026-07-07 (Phase 0; the prototype is in git history before commit `cffdd1b`). The whole application lives in **`web/`**.

- **Next.js** (App Router, TypeScript) — UI + serverless API/route handlers, deployed on **Vercel**. Pinned to webpack (`next dev/build --webpack`) because the Serwist PWA plugin needs it.
- **Supabase** — Postgres + Auth + Storage + Row-Level Security + Realtime. Supabase owns migrations (`web/supabase/migrations/`); **RLS is the security boundary** (the analog of the old Firestore rules).
- **Drizzle** (`web/src/db/`) — typed query layer that mirrors the SQL schema. **Stripe** — payments. **Serwist** — PWA/service worker. **Resend** — transactional email.

Current status: **Phases 0–2 are complete, verified, and migrated to production** — see `docs/build-phases.md`. Phase 0 (foundation), Phase 1 (scheduling, package credits, Stripe, family sub-accounts) and Phase 2 (exercise library, workout builder + offline actuals logging, check-in forms/timeline/compliance) all have their schema live on hosted Supabase; 13 migrations, none pending. **App code for Phase 2 is not deployed to Vercel yet** — the schema leads, as it must. Phase 3 (growth: tags/groups, mass email, program sales) is next.

## Working in `web/`

```bash
cd web
pnpm install
pnpm db:start           # local Postgres/Auth (needs Docker); paste printed keys into .env.local
pnpm db:reset           # apply migrations
pnpm seed               # first tenant + dev trainer/client (trainer@untapped.dev / devpassword123)
pnpm dev                # http://localhost:3000
pnpm verify             # RLS multi-tenant isolation check
pnpm verify:family      # family sub-accounts: guardian/dependent isolation + add_dependent RPC
pnpm verify:grants      # least-privilege table grants (anon/authenticated)
pnpm verify:notifications  # in-app notification boundary
pnpm verify:workouts    # workout templates/assignments + offline-log idempotency
pnpm verify:check-ins   # check-in forms, cadence, answers, thread, progress-photo storage
pnpm verify:exercises   # exercise anatomy: muscle vocabulary, tenant isolation, staff-only seeding
pnpm verify:stats       # per-exercise metric math (1RM, volumes, PR detection) — pure unit tests
pnpm typecheck && pnpm lint && pnpm build
```

The Supabase CLI is a local devDependency, not a global binary — bare `supabase …` gives
`command not found`. Use the `pnpm db:*` scripts (or `pnpm exec supabase …`).

Shipping schema to hosted Supabase (`tgpubwahclxstfrivnux`):

```bash
pnpm db:login           # browser OAuth (one time per machine)
pnpm db:link            # prompts for the database password
pnpm db:status          # which migrations are applied vs pending
pnpm db:push            # apply pending migrations
```

**Migrate before deploying.** App code reads columns the hosted schema may not have yet
(e.g. `profiles.managed_by`), and a failed select degrades to empty data — an unmigrated
prod deploy shows a trainer an empty client roster rather than an error.

Env: copy `web/.env.example` to `web/.env.local`. Root-level `pnpm dev` / `pnpm build` / `pnpm seed` delegate into `web/`.

## Project structure (`web/src`)

- `app/` — routes. `(auth)/` login/signup/reset; `dashboard/`; `invite/[token]/`; `auth/callback/`; `api/webhooks/stripe/`, `api/cron/expire-invitations/`; `actions/` server actions; `manifest.ts`, `sw.ts`.
- `db/` — Drizzle `schema.ts` (typed mirror), `index.ts` (postgres.js client), `seed.ts`.
- `lib/` — `supabase/` (browser/server/admin/middleware clients), `auth-context.ts`, `validators.ts` (Zod), `email.ts`, `stripe.ts`, `offline-queue.ts` (IndexedDB foundation for Phase 2 logging), `utils.ts`.
- `components/` — `ui/` primitives + feature components.
- `proxy.ts` — Next 16 route guard (refreshes the Supabase session, redirects unauthed users).
- `supabase/migrations/` — authoritative SQL (tables, enums, RLS, RPCs).

## Key conventions

- **Multi-tenancy:** every domain table carries `tenant_id`; access is granted via `tenant_members` (role lives on the membership). Chicken-and-egg writes go through SECURITY DEFINER RPCs (`create_tenant`, `accept_invitation`, `expire_invitations`, `invitation_details`) rather than raw inserts.
- **Units:** store canonical metric (`height_cm`, `weight_kg`); convert to imperial in the UI.
- **Theme:** dark-first brand tokens in `app/globals.css` (Tailwind v4 `@theme`) — near-black canvas, neon-green `--color-brand`, cyan accent. Use token classes (`bg-card`, `text-brand`, …); never hardcode hex.
- **Design system (apply every phase):** `design-system/untapped-potential/MASTER.md` is the UI source of truth (tokens, spacing, component patterns, motion, a11y). Generated via the `ui-ux-pro-max` skill and tailored to our brand. Before building a screen, read MASTER (and any `pages/<page>.md` override); reuse `components/ui/` primitives; run its Pre-Delivery Checklist (tabular-nums on data, visible focus rings, `cursor-pointer` + `transition` + `active:scale` on controls, one primary CTA, SVG icons not emoji, responsive at 375/768/1024, `prefers-reduced-motion`). Re-run the skill (`search.py … --design-system`) when starting a materially new surface.
- **Auth:** Supabase Auth. Local dev auto-confirms email; production uses the confirm/`check-email` path. New signups get a `profiles` row via a DB trigger; app code sets up tenant membership.
- **Validation:** Zod schemas in `lib/validators.ts`, shared by forms and server actions.
- **Never commit** `.env.local` (gitignored) or the generated `public/sw.js`.
