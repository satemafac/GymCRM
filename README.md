# Untapped Potential — Hybrid Trainer Platform

A multi-tenant platform for personal trainers: in-person scheduling with session-package
credits, plus online coaching with programmed workouts and accountability check-ins.
Delivered as an installable PWA.

> **As of 2026-07-07**, the app was re-platformed off the original Firebase/Vite/Express
> prototype onto a Vercel-native stack. The active application lives in **[`web/`](web/)**.

## Stack

- **Next.js** (App Router, TypeScript) — UI + serverless API, deployed on **Vercel**
- **Supabase** — Postgres + Auth + Storage + Row-Level Security + Realtime
- **Drizzle** — typed queries · **Stripe** — payments · **Serwist** — PWA · **Resend** — email

## Getting started

```bash
cd web
pnpm install
supabase start          # local Postgres/Auth (needs Docker)
cp .env.example .env.local   # then paste the keys `supabase start` printed
pnpm db:reset           # apply migrations
pnpm seed               # first tenant + dev users
pnpm dev                # http://localhost:3000
pnpm verify             # RLS multi-tenant isolation check
```

## Documentation

- [docs/PRD.md](docs/PRD.md) — requirements (source of truth for scope)
- [docs/roadmap.md](docs/roadmap.md) — product roadmap (features, phases, UX, technical, business)
- [docs/build-phases.md](docs/build-phases.md) — engineering plan with exit criteria
- [docs/data-model.md](docs/data-model.md) — Postgres schema
- [docs/market-research.md](docs/market-research.md) · [docs/competitor-ux-notes.md](docs/competitor-ux-notes.md) — competitive analysis + UX teardown
- [CLAUDE.md](CLAUDE.md) — guidance for AI-assisted development
