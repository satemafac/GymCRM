# Build Phases — Hybrid Trainer Platform

**2026-07-03** · Tactical engineering companion to [roadmap.md](roadmap.md) (the strategic layer) and [PRD.md](PRD.md) (scope authority). Same phase numbering across all three. Timeline assumes part-time build cadence (~$300/mo engagement), MVP target 2–3 months, production rollout during the client's slow season (mid-August 2026 onward). Client sync every ~2 weeks.

## Where the codebase stands today

**2026-07-07 re-platform:** the app is being rebuilt in `web/` on Next.js + Supabase + Vercel (decision recorded in [roadmap.md §7](roadmap.md)). The legacy Firebase prototype (`frontend/`, `backend/`, `functions/`, Firebase config) is superseded and pending removal once the new stack is runtime-verified. Reusable ideas ported: auth + invite flow, Twilio/SendGrid→Resend messaging, phone validation, Tailwind design system, product docs.
Dropped: Firebase/Firestore/Cloud Functions, Coinbase/crypto payments, PDF invoicing as the payment centerpiece (Stripe-first now), address/emergency-contact onboarding fields, the stubbed Express routes.

---

## Phase 0 — Foundation & re-platform (~2 weeks) — **built 2026-07-07**

Re-platform to Vercel/Supabase/Next.js and do the multi-tenant surgery once, before wiring any feature. Delivered in `web/`:

- Next.js (App Router, TS) scaffold; Tailwind v4 dark-brand theme; pnpm.
- Supabase Postgres schema (`tenants`, `profiles` with onboarding fields, `tenant_members`, `invitations`) + enums, `tenant_id` scoping, **RLS policies**, and transactional RPCs (`create_tenant`, `accept_invitation`, `invitation_details`, `expire_invitations`); Drizzle typed mirror; seed script.
- Supabase Auth (SSR clients, `proxy.ts` route guard, login/signup/reset); invite flow (Resend email + Vercel Cron expiry).
- PWA: Serwist manifest + service worker + generated icons + install prompt; IndexedDB offline write-queue foundation.
- Stripe test-mode client + verified webhook route.
- Docs realigned (`data-model.md` → Postgres; CLAUDE.md dev commands).

**Exit criteria:** trainer signup + client invite/accept work under RLS tenant isolation; PWA installs; Stripe test event verifies; Vercel preview deploys. *(Static checks pass: typecheck, lint, production build. Runtime DB verification pending Docker/hosted Supabase.)*

## Phase 1 — Scheduling + credits engine (~3–4 weeks) → *the Acuity/Square replacement* — **built 2026-07-08 (local, verified)**

Recommended first feature phase: it fixes the live pain (Acuity's dead client app) for the in-person clients he has **today**, and builds the Stripe plumbing every later phase reuses. (Swappable with Phase 2 if the client prefers coaching first — confirm at next sync, PRD open question #9. Note: market-research §6's "lead with check-ins" is positioning advice — what to market — not a build-order constraint.)

**Build status (2026-07-08):** delivered in `web/` and verified against local Postgres, not yet on production. Migration `20260708000001` adds `locations`, `availability_rules`, `availability_blocks`, `packages`, `orders`, `subscriptions`, `bookings`, and an append-only `credit_ledger` + locked `credit_balances` counter, with the booking state machine + credit engine as SECURITY DEFINER RPCs (money tables have no write RLS policies). UI: client portal (balance, availability-driven slot picker with a free-form fallback, upcoming/history, buy-packages), trainer inbox + schedule + client-credit adjust, and a `/dashboard/scheduling` setup page (locations, weekly availability, packages, iCal feed URL). Stripe purchase → idempotent webhook credit grants. Per-trainer iCal feed. Verified: credit engine 23/23 (incl. a real 2-connection double-spend race), RLS/data 15/15 + 8/8, slot engine 10/10 + availability e2e 6/6, iCal 11/11 + 8/8 live, Stripe fulfillment 11/11. **Two gates before ship:** apply the migration to hosted Supabase + deploy (needs user authorization), and real Stripe test keys for the live purchase path (UI degrades to "Payments coming soon" until then).

- Location calendars (Frederick / Virginia) with independent availability, block-outs, shareable booking links
- Booking request → trainer approval/decline flow, with SMS/email/in-app notifications
- Session credit ledger + state machine (deduct on booking, restore on timely cancel, forfeit on late cancel/no-show, manual adjustments)
- Package products + Stripe Checkout; recurring subscriptions with auto-billing
- Client portal: upcoming/past appointments, sessions-remaining balance, request-a-session UI
- Trainer calendar page (replaces "Coming Soon"), booking-request inbox
- Google Calendar visibility: per-trainer iCal feed URL to subscribe in Google Calendar (Acuity-style; two-way API sync deferred to Phase 4)
- Import: legacy credit balances from Acuity per client

**Exit criteria:** a real client buys a package, books, cancels timely (credit restored), no-shows (credit forfeited) — all reflected in her app without the trainer touching a spreadsheet. Trainer can cancel Acuity + Square.

## Phase 2 — Coaching core (~3–4 weeks) → *the My PT Hub replacement, his #1 & #2 wants*

- Exercise library: import [docs/exercise-library-seed.json](exercise-library-seed.json) (127 exercises, 6 categories — already extracted from his strategy PDF); YouTube auto-suggest + manual link per exercise
- Workout builder: prescribed sets×reps×weight, reorderable superset/pairing groups (A1/A2 style)
- Client workout view + actuals logging: pre-filled prescribed values, per-set edits, last-session inline, offline-queued writes
- Check-in forms builder (text/number/scale/yes-no/photo, no question cap) with recurring schedules
- Check-in timeline: submission, photos, trainer reply, notes both directions; push/email reminders; overdue flags
- Trainer dashboard: check-in compliance, recent logs, overdue clients
- Progress history on client profile (weight, photos from check-ins)

**Exit criteria:** full online-coaching loop — assign program → client logs actuals (incl. offline) → client checks in with photo → trainer replies — end-to-end on the PWA.

**Post-demo addition (2026-08-10) — exercise detail page.** Demo feedback: he uses **Hevy** and wants its exercise screen, where the tutorial "won't be a full like YouTube video, it'll just be like a muscle diagram showing how the exercise looks." Shipped: `/dashboard/exercises/[id]` with **Summary / History / How to** tabs — a muscle-map diagram (primary muscles lit in brand green, secondary dimmed), a per-exercise progress chart with the five metric toggles he recognised (Heaviest Weight, One Rep Max, Best Set Volume, Session Volume, Total Reps), a range picker, and **PR badges**. Every chart is computed from `logged_sets` we were already collecting; the only new data is `exercises.primary_muscles[]` / `secondary_muscles[]` (all 127 seeded exercises mapped, migration `20260810000001`). Reachable by tapping any exercise in the workout player (charts that client's own history) or in the trainer's library. Deliberately **one reusable SVG body map** driven by data rather than 127 licensed anatomical renders, so new exercises are covered for free. Verified by `pnpm verify:exercises` (13) + `pnpm verify:stats` (20).

**Post-demo additions, round 2 (2026-08-11).** Three more ideas taken from Hevy, filtered to what earns its place in a *trainer* platform rather than a solo tracker:

- **Training balance** — sets per muscle group over the last 30 days, on both the trainer's client page and the client's own Workouts tab. Crossing the new muscle data with `logged_sets` turns "42 sets of quads, 6 of hamstrings" into something visible; workout-by-workout that imbalance is invisible. A set counts 1.0 toward each primary muscle and 0.5 toward each assisting one (the fractional-volume convention coaches audit with). No new data required.
- **Rest timer** — auto-starts when a set is checked off (the one moment a lifter won't tap an extra button), with skip/+15s and a vibration when time is up. Driven by a wall-clock deadline rather than a decrementing counter, so a locked or backgrounded phone can't drift it; sticky rather than fixed, since a fixed child gets captured by the pull-to-refresh transform. **`rest_seconds` had existed since Phase 2 and the player read it, but nothing could ever write it** — no field in the builder, absent from `templateItemSchema` and `addTemplateItem`, so every production row was NULL and the timer could not fire for anyone. Now wired end to end: a **Rest (sec)** input (0–600) in the builder, persisted through the action, and shown both in the client's prescription line and the trainer's own item list.
- **Consistency + duration** — a 12-week training heatmap with current/longest streak, and session duration derived from the spread of `performed_at` on the logged sets. Both from data already stored; the heatmap exists because a fortnight that quietly disappears is invisible in a list and obvious on a calendar.

**Post-demo additions, round 3 (2026-08-14) — set types + RPE.** Closes the caveat round 2 shipped with. `logged_sets.set_type` (`working`/`warmup`/`drop`/`failure`, default `working`, migration `20260814000001`) lets the data tell a 45lb ramp-up set apart from a top set, and **every metric now filters to working sets** — volume, total reps, PR detection and training balance. The balance card's "warm-ups included" disclaimer is gone because it is no longer true. `logged_sets.rpe` had existed since Phase 2 with nothing ever writing to it (the same gap as `rest_seconds`); it is now captured as 6–10 chips that appear once a set is ticked, on the reasoning that you cannot rate an effort you have not made yet. The set number doubles as the type control — tap to cycle — because a 375px row has no space for a permanent selector. Verified: `verify:workouts` grew to 21 (default is `working`, warm-ups stored but excluded, unknown types rejected by the enum, RPE round-trips).

**Verified on production, both roles, at 375px** (2026-08-11): balance math correct and updating live, rest timer firing/ticking/extending/skipping, duration, exercise detail across all three tabs and all range chips, and zero horizontal overflow on every screen. Full suite green — **11 suites, 177 assertions**. Still unproven live: **PR badges** (need two sessions on different days with an improvement; covered by 5 unit assertions), **web push on a device**, and **offline logging combined with the rest timer**.

**What the test suites did not catch.** Five bugs this round were found only by driving the deployed app: the unreachable rest timer above; rest invisible in the trainer's own list; duplicate axis labels on a flat series; a `Renegade row` mapping that diverged between its two categories; and a verify script that seeded via the service-role client (whose `auth.uid()` is null), so it silently asserted against leftover data and reported green. The suites prove units and security boundaries — they do not prove a capability is reachable end to end.

**≈ MVP: Phases 0–2, ~8–10 weeks, landing September–early October 2026** — inside the 2–3-month expectation, launched in slow season.

**Retention gap closed (2026-08-14) — the renewal radar.** A Phase 1 roadmap item (§4.8, §8.2) that had never been built: "clients at ≤2 credits or packages expiring in 7/14 days → one-tap renewal nudge". Until now churn-prevention was back to being the trainer's memory, which is the thing the roadmap says the product should take off him. Shipped on the Today screen beneath Requests, from data the credit engine already keeps — no new tables. Ranks a failed payment above a low balance (the balance is about to stop refilling anyway) and de-prioritises anyone whose active subscription tops itself up. Remind sends in-app + email + push through `notifyTarget`, so a dependent's reminder reaches the guardian who can actually buy; the `credits_low` notification doubles as the record, read back as "reminded Xd ago" to stop double-chasing. **Deliberately not automated** — a nudge is only welcome when a human decided it was warranted. Migration `20260814000002` adds the enum value; without it the write is rejected and the helpers' swallow-on-error would have made Remind look like it worked while writing nothing. Verified by `pnpm verify:renewal` (8).

## Phase 3 — Growth features (~2–3 weeks)

- ✅ **Client tags/groups — shipped and verified on production 2026-08-15.** Staff-only `tags`
  + `client_tags` (15 RLS assertions), a Tags panel showing each segment's size, and per-client
  chips on the roster. Verified live: create, tag, persist across reload, and a case-insensitive
  duplicate refused with a readable message.
- Mass email composer over **Resend** — next
  - *Corrected 2026-08-15:* this line used to say "over SendGrid (template manager UI already
    exists — wire it up)". Neither was true. There is no SendGrid in this codebase — email has
    been Resend since Phase 0 — and the only template manager is the **workout** template
    builder. The email composer is build-from-scratch, not a wiring job. Tags do not exist in
    any migration either, so this whole track is greenfield.
- ✅ **One-off program sales — shipped 2026-08-16.** Public storefront at
  `/p/<tenant>/<program>` (the app's first anon-readable surface), Stripe Checkout with no
  login required, and webhook auto-provisioning that creates the account and emails a sign-in
  link. Idempotent on `stripe_session_id` so a Stripe retry cannot provision twice.
  **Proven end to end on production 2026-08-16** with a real Stripe payment and a real inbox:
  storefront → Checkout → webhook → auto-created account → welcome email → sign-in link →
  programme visible → workouts playable. A programme carries workout templates that become
  ordinary `workout_assignments`, so the entire Phase 2 player works on a purchase for free.
- Transactional notification polish (reminders for tomorrow's sessions, check-in nudges) —
  **not built; carried to Phase 4.** The only Phase 3 line item not delivered.
- ✅ **Basic revenue/session reporting — shipped and verified on production 2026-08-15.** On
  the Business profile screen: collected, sessions delivered, credits owed, by month.

## Phase 4 — Later / post-launch

- Nutrition: meal plans + macro auto-lookup (USDA/Nutritionix), food logging in check-ins
- Multi-tenant GA: self-serve trainer onboarding, per-tenant Stripe Connect, tenant subscription billing ($39–49/mo flat benchmark; branded-PWA tier $79–99/mo), tenant admin
- Whatever the first month of real usage demands

## Phase 5 — AI assistant ("Coach Copilot") · post-launch → *the future-proofing bet* — **planned 2026-07-20, deferred to post-MVP**

Reviewed (CEO/eng/design) and approved as a blueprint on 2026-07-20; **implementation deferred until after MVP launch** — it's a differentiator, not an MVP blocker, and sits after Phases 0–2 independent of the Phase 3/4 ordering. Full design: [designs/ai-assistant.md](designs/ai-assistant.md).

A natural-language assistant for **both** audiences on one shared tool registry: a **client assistant** ("book me Thursday at 6", "log 3×10 at 135", "did I check in?") and a **trainer copilot** ("draft a reply to Atem's check-in", "who's slipping on compliance", "assign my Upper Body to the 3 I saw today"). The architecture is the point: it re-implements zero business logic — it wraps the ~40 existing RLS-guarded server actions + RPCs as typed tools, so every capability the app already has (and every one it gains) becomes an assistant capability for free.

- **Tools = existing actions.** Zod schemas reused from `validators.ts`; each tool calls an existing action/data-loader. Runs under the user's own RLS-scoped Supabase client (never the service-role admin client), so a prompt injection can't cross tenant/client boundaries — the DB rejects it.
- **Confirmation-gated writes.** The model can only *propose* a write (`propose_*` tool → `ConfirmDialog` showing the exact effect + credit cost); the human taps Confirm, which invokes the real audited action. Reads run inline.
- **Zero-data-retention** via Vercel AI Gateway (latest capable Claude) — health-adjacent client data processed transiently, with a one-line client-privacy disclosure.
- **Placement (hybrid, sequenced):** client 5th bottom tab + trainer header button → `/dashboard/assistant`; plus a "Draft reply" contextual entry on the check-in thread. (Trainer nav is at its hard 6-tab ceiling.)
- **New schema:** `assistant_threads`, `assistant_messages`, `assistant_tool_calls` (audit) with RLS own-access + explicit grants.
- **Prereq:** the user sets `AI_GATEWAY_API_KEY` (server-only). Streaming route needs `runtime='nodejs'` + explicit `maxDuration`, excluded from the Serwist service worker (it buffers SSE).
- **Later within the initiative:** proactive nudges, voice input, multimodal (photo→log), and exposing the tool registry as an **MCP server** so external agents can drive the app.

**Exit criteria:** a client books a session and logs a workout by natural language (each gated by an explicit confirm), and the trainer drafts a check-in reply from the thread — all under RLS, with `verify:assistant` proving no tool crosses tenant/client boundaries and an adversarial prompt-injection test proving injected text can't trigger an unconfirmed write.

---

## Standing risks & mitigations

| Risk | Mitigation |
|---|---|
| Multi-tenant complexity delays visible progress | Phase 0 is strictly time-boxed to 2 weeks; single-tenant assumptions allowed anywhere they're cheap to lift later, as long as data is scoped |
| Offline logging is genuinely hard | Scope = queued writes + optimistic UI for workout logs only, not full offline app |
| Stripe subscriptions + credit interplay | Subscriptions grant credit batches on each billing cycle — same ledger, one code path |
| Client's busy season (through ~mid-Aug) limits feedback | Phases 0–1 need little client input; batch questions for biweekly syncs; demo Phase 1 when slow season starts |
| YouTube suggest API quotas/keys | Fallback is paste-a-link, which he's happy with |
