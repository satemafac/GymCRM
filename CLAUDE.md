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

Current status: **Phase 0 (foundation) is complete and verified** — see `docs/build-phases.md`. Phase 1 (scheduling + credits) is next.

## Working in `web/`

```bash
cd web
pnpm install
supabase start          # local Postgres/Auth (needs Docker); paste printed keys into .env.local
pnpm db:reset           # apply migrations
pnpm seed               # first tenant + dev trainer/client (trainer@untapped.dev / devpassword123)
pnpm dev                # http://localhost:3000
pnpm verify             # RLS multi-tenant isolation check
pnpm typecheck && pnpm lint && pnpm build
```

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
- **Theme:** dark-first brand tokens in `app/globals.css` (Tailwind v4 `@theme`). Placeholder brand colors/icons until real assets land.
- **Auth:** Supabase Auth. Local dev auto-confirms email; production uses the confirm/`check-email` path. New signups get a `profiles` row via a DB trigger; app code sets up tenant membership.
- **Validation:** Zod schemas in `lib/validators.ts`, shared by forms and server actions.
- **Never commit** `.env.local` (gitignored) or the generated `public/sw.js`.
