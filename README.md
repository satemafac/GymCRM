<div align="center">

# Untapped Potential

**One app for personal trainers who coach people in the studio _and_ online.**

Bookings and session credits, programmed workouts with set-by-set logging, weekly check-ins,
messaging, and a storefront for selling programmes. It installs on a phone like a native app.

<img src="docs/screenshots/desktop-today.png" alt="The trainer's Today screen on desktop: three booking requests to approve, four unread messages, and clients running low on sessions" width="880">

</div>

## What it does

| | |
|---|---|
| **Scheduling & credits** | Clients request sessions from your availability and you approve them. Session packs and subscriptions are paid through Stripe. Credits come off on booking, go back on a timely cancel, and expire on your schedule. |
| **Workout programming** | Build workouts from a 128-exercise library with muscle maps. Add supersets and prescribe sets, reps, load and rest, then assign them to clients by date. |
| **Logging that works offline** | Clients log reps, weight and RPE set by set, even with no signal in the gym. Each exercise shows last session's numbers, and the app tracks a rest timer and personal bests. |
| **Progress you can see** | A consistency heatmap, sets per muscle over 30 days, and per-exercise history: heaviest weight, estimated 1RM and volume. |
| **Check-ins** | Weekly forms you design (scales, numbers, yes/no, text, progress photos), with compliance tracking and a reply thread on each one. |
| **Messages & alerts** | A private thread with each client, an in-app activity feed, and push notifications. |
| **Grow the business** | Client tags, group email with one-click unsubscribe, revenue reports, and a public storefront that sells a programme end to end: checkout, account, workouts. |
| **Built for many trainers** | Every business is isolated by Postgres row-level security. It also supports family sub-accounts, versioned waivers, and your own logo and accent colour. |

## Screenshots

<table>
  <tr>
    <th colspan="3">Trainer</th>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%"><img src="docs/screenshots/coach-today.png" width="240" alt="Today screen with booking requests to approve or decline"><br><b>Today</b><br><sub>Approve requests and nudge clients who are low on sessions</sub></td>
    <td align="center" valign="top" width="33%"><img src="docs/screenshots/coach-workout-builder.png" width="240" alt="A workout template expanded to show supersets, sets, reps, load and rest"><br><b>Workout builder</b><br><sub>Supersets, prescriptions and rest, all on a phone</sub></td>
    <td align="center" valign="top" width="33%"><img src="docs/screenshots/coach-client-progress.png" width="240" alt="Client profile showing a consistency heatmap and training balance by muscle"><br><b>Client progress</b><br><sub>Consistency and training balance per muscle</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/coach-exercise-detail.png" width="240" alt="Barbell squat detail with a front and back muscle map and a rising heaviest-weight chart"><br><b>Exercise detail</b><br><sub>Muscle map plus a client's history on the lift</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/coach-check-ins.png" width="240" alt="Check-ins waiting for a reply and one overdue client"><br><b>Check-ins</b><br><sub>See who's waiting on a reply and who has gone quiet</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/storefront.png" width="240" alt="Public sales page for an 8-week strength programme with a buy button"><br><b>Programme storefront</b><br><sub>A public page that sells a programme to anyone</sub></td>
  </tr>
  <tr>
    <th colspan="3">Client</th>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/client-workout.png" width="240" alt="Workout in progress with four squat sets logged and RPE selected"><br><b>Logging a workout</b><br><sub>Last session's numbers on every exercise</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/client-booking.png" width="240" alt="Calendar with open time slots and a request session button"><br><b>Booking a session</b><br><sub>Pick an open slot, spend a credit</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/client-messages.png" width="240" alt="Message thread between a client and their trainer"><br><b>Messages</b><br><sub>Talk to the trainer in the app, not by text</sub></td>
  </tr>
</table>

<sub>Every name and number above is a fictional demo studio. No real client data.</sub>

## How it's built

- **[Next.js 16](https://nextjs.org)** (App Router, React 19, TypeScript, Tailwind CSS 4) on **[Vercel](https://vercel.com)**: pages, server actions, the Stripe webhook and scheduled crons.
- **[Supabase](https://supabase.com)**: Postgres, Auth and Storage. Row-level security is the security boundary, and every table is scoped to a business.
- **[Stripe](https://stripe.com)** for payments, **[Resend](https://resend.com)** for email, and **Web Push** for notifications.
- **[Serwist](https://serwist.pages.dev)** for the installable PWA and offline support. Workout sets queue in IndexedDB and sync when the phone is back online.

```mermaid
flowchart LR
  phone["Phone or desktop<br/>(installable PWA)"] -->|pages + server actions| next["Next.js on Vercel<br/>proxy · pages · crons"]
  next -->|queries scoped by RLS| db[("Supabase<br/>Postgres · Auth · Storage")]
  stripe[Stripe] -->|webhook: grant credits,<br/>deliver programmes| next
  next --> mail["Resend (email)"]
  next --> push["Web Push"]
```

## Run it locally

You need **Node.js 20.9+**, **[pnpm](https://pnpm.io)** and **[Docker](https://www.docker.com)** (for the local Supabase stack).

```bash
cd web
pnpm install
pnpm db:start                  # local Postgres + Auth + Storage in Docker
cp .env.example .env.local     # then paste in the keys db:start printed
pnpm db:reset                  # apply every migration
pnpm seed                      # a first studio with a dev trainer and client
pnpm dev                       # http://localhost:3000
```

The dev logins `pnpm seed` creates are listed in [`web/src/db/seed.ts`](web/src/db/seed.ts). Stripe, Resend and push keys are
optional locally. Without them, checkout shows "Payments coming soon", email is skipped, and push stays off.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm build
pnpm verify:all                # 719 assertions across 36 script runs
```

`verify:*` covers the security boundaries (tenant isolation, row-level security, grants) and the
money paths (credits, Stripe fulfilment, expiry). It also has pure unit tests for the maths
(1RM, volume, PRs) and the timing rules. The database-backed suites need `pnpm db:start`. The
full list is in [CLAUDE.md](CLAUDE.md#working-in-web).

## Deploying

Vercel builds from the **`web/`** directory. **Pushing to `main` deploys to production**, and any
other branch gets a preview URL. Apply database migrations first: `pnpm db:push` against the
linked Supabase project. Cron schedules and the region pin live in [`web/vercel.json`](web/vercel.json).
The launch to-do list is [`docs/go-live-checklist.md`](docs/go-live-checklist.md).

## Project layout

```
web/                    the app (this is the Vercel root directory)
  src/app/              routes: dashboard, auth, public storefront, API (webhooks, crons)
  src/components/       UI, grouped by feature
  src/lib/              data access, validation, business rules
  supabase/migrations/  the schema, RLS policies and RPCs (source of truth)
  scripts/              verify:* suites
docs/                   product requirements, roadmap, data model, research
design-system/          design tokens and UI rules
```

## Documentation

- [docs/PRD.md](docs/PRD.md): requirements and scope (the source of truth)
- [docs/roadmap.md](docs/roadmap.md) and [docs/build-phases.md](docs/build-phases.md): what's built, what's next, and exit criteria
- [docs/data-model.md](docs/data-model.md): the Postgres schema and security model
- [docs/market-research.md](docs/market-research.md) and [docs/competitor-ux-notes.md](docs/competitor-ux-notes.md): the competitive landscape
- [CLAUDE.md](CLAUDE.md): working notes and hard-won lessons for development (human or AI)
