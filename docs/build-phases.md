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
- Transactional notification polish (session reminders, check-in nudges) — check-in nudges
  shipped 2026-07-20; ✅ **session reminders shipped 2026-10-27** (`ea0d488`, PR #4; migration
  `20261026000001` applied and checked in the live schema first). An hourly cron reminds a client — or a family member's guardian —
  of a confirmed session **while it can still be cancelled for free**, by in-app/push and email:
  when (studio time), where, and "Can't make it? Cancel by 6:00 PM today to keep your credit."
  Built in a cloud session to remind 24 hours ahead; changed on 2026-10-26 because the default
  free-cancellation window is also 24 hours, so that reminder would have arrived the hour the
  window closed and sent anyone who took it up into a late cancel. The rule is one SQL claim,
  `claim_due_session_reminders`: confirmed, not yet reminded, its reminder time come — three
  hours before the studio's own window closes (`policies.cancellation_window_hours`, as
  `cancel_booking` reads it), moved back to 8 PM the evening before when that falls between 9 PM
  and 8 AM — still free to cancel (a missed run catches up until the window closes), more than 2
  hours away, and confirmed at least 12 hours before its reminder time (a later booking or
  approval message already was the reminder). Claimed and marked in one statement,
  service-role only. Sent under the studio's name with Reply-To its owner (Phase 3.7 §6).
  `verify:reminders` (46, pure, `TZ=UTC`) and `verify:reminders:db` (46, run locally twice in a
  row; four broken rules each turned it red).
- ✅ **Basic revenue/session reporting — shipped and verified on production 2026-08-15.** On
  the Business profile screen: collected, sessions delivered, credits owed, by month.

## Phase 3.5 — The 2026-08-21 voice memo (four asks from the trainer)

Four things he raised in one message, three of which turned out to be already half-built in
the schema and dead in the app. Prompted by a live incident: a client who paid for four
sessions in **October 2025** resurfaced ten months later asking him to honour the two she
never used. He honoured them once and told her the policy had changed — but the policy was
not written down anywhere, and the app had no way to enforce it or to make the exception.

- ✅ **Client waiver + 90-day credit expiry — shipped 2026-08-22.** There was **no waiver
  anywhere in the app** — no text, no acceptance, no signature. Now: per-tenant text edited
  on the Business screen, versioned by a **trigger** so an edit re-prompts every client and
  cannot be made not to, and acceptances recorded in an **append-only, server-authored**
  `waiver_acceptances` (no write policies at all; `accept_waiver()` is the only door, taking
  the version and the clock from the database). Deliberately **not backfilled** — the
  opposite call from `onboarded_at`, because recording a signature nobody gave is the one
  thing a waiver must not do. The gate sits beside the onboarding redirect in the dashboard
  layout, and the editor offers a draft rather than a blank box.

  The expiry rails had existed since Phase 1 and had **never been driven**:
  `packages.credit_validity_days` was written by the package action but no form rendered it
  and nothing read it, `grant_credits` took an `_expires_at` that both fulfilment paths
  hardcoded to `null`, and `renewal-data.ts` said so in a comment while reading a column
  nothing ever set. Now wired end to end: purchases stamp a deadline, an active subscription
  clears it, cancellation starts a **fresh 90 days from that date** (not back-dated to each
  grant — a two-year member shouldn't lose everything the day they stop paying), and a
  nightly `/api/cron/expire-credits` sweep forfeits through `_apply_credit` so every expiry
  is an audited `expire` ledger row rather than a silent decrement. The client sees "Use them
  by Aug 31 — 9 days left"; the trainer sees it on the roster and can extend or waive it in
  one tap, which is the honour-it-once case the incident actually needed.

  **One deadline per client, not per batch** — a deliberate departure from PRD §60, which
  specified expiring batches with deduct-soonest-first. That was never implemented and could
  not be: `credit_balances.balance` is a scalar, so there is no batch identity to sort. One
  deadline is also how the trainer states the rule, in one sentence. PRD updated rather than
  left claiming batches.

  **Two grant bugs the suites caught that review would not have.** This project revokes
  default privileges, so a new table *and every new function* is unreachable until granted —
  including for `service_role`. Revoking `expire_credits` and `set_credit_deadline` from
  `public` silently removed the server identity's implicit grant, which would have made
  **subscription cancellation quietly fail to start the credit clock** in production while
  every other path looked fine. Verified by `pnpm verify:waiver` (18), `pnpm verify:expiry`
  (27 DB + 18 pure date/policy units, including the DST cases — end of "Nov 19" in
  America/New_York is 04:59:59Z on the 20th, and parsing the bare date would have swept a
  client's sessions a day early).

- ✅ **Client type is real, and it gates programming — shipped 2026-08-22.**
  `client_type ('in_person','virtual','hybrid')` had been on `profiles` since Phase 0 and was
  decorative the whole time: the CLIENT picked it in onboarding ("How do you train with your
  coach?"), the trainer could only read it back as a chip, and nothing branched on it. It is
  now trainer-owned — the control moved to the roster, and a `profiles` trigger refuses the
  column to anyone who isn't staff, because `profiles_update_self` lets a client write any
  column on their own row and moving a form field is not an access control.

  **Hiding the tab would not have been a gate.** `workout_templates_select` and
  `workout_template_items_select` were `is_tenant_member(tenant_id)`, so every client of the
  tenant could read **every template the trainer had ever written** — other clients'
  prescriptions, drafts, and the programmes he sells. A pre-existing leak this ask happened to
  expose, and the thing that had to close for the upgrade to be sellable at all. Both are now
  narrowed to staff, or "something assigned to you points at this template". `verify:workouts`
  had an assertion pinning the leak in place ("client CAN read the template") and is corrected
  with both halves of the real rule.

  In-person clients keep Sessions, Check-ins and Activity; the Workouts tab disappears, the
  list redirects and a direct assignment URL 404s because RLS returns no row. Two deliberate
  exceptions: a **null** type keeps access (every existing client has one, and storefront
  buyers are provisioned with none — failing closed would strip access from people who already
  had it), and an assignment with a `program_id` is always visible, because buying a programme
  is a permanent claim on reading it. `exercises` is deliberately NOT narrowed: a name, a
  category and a muscle map are a catalogue, not the trainer's work.

  The upgrade is sellable **both ways**, as he asked: the trainer flips the type by hand on
  the roster, and a package flagged `grants_programming` promotes `in_person → hybrid` when
  Stripe confirms payment. It promotes only — a lapsed card should not silently take away
  someone's workouts. The promotion runs before the session-count early return, because an
  access-only product can legitimately sell zero sessions. Verified by `pnpm verify:gating`
  (21), including that a client cannot escalate themselves and that an intake save naming
  `client_type` is rejected whole rather than partially applied.

- ✅ **Form-check videos — shipped 2026-08-22.** His third ask: *"a way to where it gives
  people that do virtual training an option to send videos of their exercises so I can
  critique and send feedback back to them."* Attached to the **exercise inside a workout**,
  not to a chat thread — "your knee caves on rep 3" is about a movement, and a video hung off
  a whole session makes the trainer guess which lift it was. The client films a set from the
  player, the trainer gets a **Form checks waiting** queue on the Workouts screen (no seventh
  tab — six is the ceiling) and replies in text; both directions notify through the existing
  `pushInApp` chokepoint, so web push, the bell icon and guardian re-addressing came free.

  **The app's first browser-direct upload, and it had to be.** Both existing uploaders post a
  `File` through a server action, capped at 3 MB by `next.config.ts` under Vercel's 4.5 MB
  request ceiling — a couple of seconds of phone video clears that. The server now mints a
  signed upload token deciding *where* the object goes (path built from the session, never
  from the browser) and the browser PUTs the bytes at storage itself, through
  `lib/supabase/client.ts`, which had existed since Phase 0 and was imported by nothing.

  **Deliberately not built:** voice notes (no `MediaRecorder` anywhere yet, and My PT Hub's
  voice notes recording as 0 seconds is the category's cautionary tale — prove the video path
  first); offline video (the outbox stores JSON and replays through server actions, so it
  cannot carry a 100 MB blob — with no signal the button says so rather than lying "saved,
  syncing…", which is exactly the failure mode this codebase already shipped once); and an
  auto-purge, because silently deleting a client's coaching history is a decision for
  Terrence, not a default. Retention is on the go-live list instead.

  A hole the suite found and closed: a row-level policy can say *who* may update, not *which
  columns*, so the client's own update policy let them set `status = 'reviewed'` and write a
  `trainer_note` — clearing their video out of the queue unread with fabricated coaching on
  it. Guarded by a trigger, the same shape as `profiles_guard_client_type`. Verified by
  `pnpm verify:form-videos` (23), including same-tenant cross-client leakage, the
  foreign-tenant namespace case, and that a trainer can delete neither the row nor the object.

  **Walked end to end locally**, which is the only thing that proves a browser-direct upload
  works: real file → signed token → object in the bucket at the right path → row confirmed →
  trainer notified → signed playback serving the exact bytes → feedback → client notified →
  queue cleared.

- ✅ **Credit history — shipped 2026-08-29.** Not one of the four asks; it surfaced while
  driving the expiry feature on production. Every credit movement has been written to
  `credit_ledger` since Phase 1 — purchase, deduct, restore, forfeit, expire, adjust, each
  with a `balance_after` snapshot — and **nothing had ever read it**. Verifying the sweep
  meant dumping the database, because no screen in the app could show what happened to a
  balance.

  That is precisely the gap behind the incident that prompted the expiry work: a client
  saying "I paid for four in October", and no way to answer her except memory. Now on the
  trainer's client page (under the intake, where a queried balance gets answered) and on the
  client's own Sessions screen ("Where my sessions went"), so the dispute is prevented as
  well as settled. Collapsed by default — a reference, not something either side needs in
  their face every visit.

  Engine vocabulary is translated: `booking_deduct` reads "Session booked", `expire` reads
  "Expired". Forfeits are **zero-amount markers** — the credit went at booking time and the
  forfeit is the decision not to return it — so those rows say "forfeited" rather than "+0".
  `verify:expiry` grew to 33 with the boundary the reader creates: a client reads their own
  history and not another's, and cannot write themselves credits.

## Muscle map — round 2 (2026-09-07)

Terrence returned the 15-question review sheet. All fifteen answered: four of our guesses
confirmed as-is, six exercises re-mapped on his word, "Rockies" identified as **Rocky sit-ups**
(he sent a clip, the video is titled that) and renamed, both his demo links stored, and Mobility
drills relabelled **"Target area"** rather than "Primary" — on a stretch the highlighted muscle
is the one being lengthened, so "Primary" read as a training claim it isn't.

The one that needed judgement: he said "KB stability series" is four movements and could be
split. Three were already in his library under other headings — *KB around the world* and
*SA farmers march* under Core, *KB windmills* under Mobility. Adding them under Stability would
have produced the same movement twice with two different maps, the exact defect round 1 fixed.
Only **Bottoms up carry** was genuinely missing. Library is 128; `verify:exercises` pins that.

*Filename note:* the migration is `20260830000001_muscle_map_round2.sql`. The 0830 is a
misdated stamp — the work landed 2026-09-07. It is left as-is because the migration is already
applied to production and renaming an applied migration breaks its recorded history; ordering
is unaffected, since it still sorts after `20260822000004`.

## Phase 3.6 — Post-demo corrections (2026-09-07 client check-in) — **P0s built 2026-09-09**

> **Status:** all six P0s are closed. #1 (his login) he did himself on 2026-09-09; #2, #5 and
> #6 shipped in `b366599` and the commit that follows this note; #3 (the agreement) shipped
> with them; #4 (the Resend sending domain) is DNS and Vercel env, so it is Stalanic's to do
> and is tracked in [go-live 2.3](go-live-checklist.md). The P1 polish below is still open.
>
> New coverage: `verify:trainer-booking` (18) and `verify:agreement` (19); `verify:gating`
> grew the write side 21 → 24 and `verify:waiver` 21 → 24. Suite total 470 → **513**.

Second full demo with Terrence. Requirements, quotes and paragraph citations:
[meeting-2026-09-07.md](meeting-2026-09-07.md). Strategy side: [roadmap.md §5](roadmap.md).

Six of these are P0 because each one blocks him running the app on real clients. None is a new
idea of ours — every one traces to something he said while watching the screen.

### P0

- **Terrence's trainer login on production.** Config, not code, and the highest-leverage item
  on the list: today every scrap of feedback has to come through a screen-share with us
  driving. He asked twice and now has multi-hour free blocks most days (¶385–390, 530).

- **Trainer-side scheduling.** `actions/booking.ts` exposes `requestBooking`,
  `requestBookings`, `approveBooking`, `declineBooking`, `cancelBooking`, `markNoShow`,
  `completeBooking` — **every one of them acts on a booking a client created**. There is no
  path for the trainer to book a client in. He found it by asking what happens to a balance of
  10 if he schedules three (¶289–299).

  Design: a `create_booking` RPC alongside `request_booking`, staff-gated by
  `has_tenant_role`, inserting at `status = 'confirmed'` and calling the same
  `_apply_credit(… -1, 'booking_deduct')` in the same transaction. Reuse the double-book guard
  and the insufficient-credit rollback verbatim — a trainer booking a client with no credits
  should fail the same way a client booking themselves does, not quietly go negative. Notify
  the client. `verify:` coverage must include: a client cannot call it, it deducts, and a
  cancel restores.

  **Correct the record with him:** we told him the balance shows sessions "locked up" and only
  subtracts once the session happens. It does not — the credit comes off at request time,
  atomically with the insert (`20260708000001…:432`). The outcome he wanted is what happens;
  the mechanism we described isn't. See [meeting notes §4](meeting-2026-09-07.md).

- **Credit-expiry disclosure in the waiver.** `tenants.waiver_text` + `waiver_version` with a
  trigger that bumps the version on any text change and re-prompts everyone who accepted an
  older one — so appending the expiry clause to the document is a content change, not a schema
  change, and it re-asks the four clients who have already agreed. His call was explicitly
  ours to make: "I don't care if it's in one or in two, as long as they accept all the
  information" (¶227–229). Only split into a second accept screen if the studio's facility
  agreement needs its own recorded signature.

- **Resend custom sending domain** (go-live 2.3, now urgent rather than deferred). The invite
  email landed in his spam **during the demo** (¶140–151), and the free plan's invite cap came
  up in the same breath (¶124–125). Same change also protects the program-sale welcome email,
  which carries a buyer's only sign-in link.

- **Refuse to assign programming to an in-person client.** `20260822000003_client_type_gate`
  put `has_programming_access` into the *select* policies on `workout_assignments`,
  `workout_templates` and `workout_template_items` — an in-person client cannot read an
  assignment. Nothing stops the trainer **creating** one, so it lands in a table nobody can
  read and he thinks the client has a workout. He spotted this himself: "I think if the
  in-person can't see the workout, you can't assign them workouts. I think currently you can.
  Something I might have to fix" (¶444). Needs both halves: the assign control disabled with a
  reason in the UI, and the write rejected server-side, since the UI is not a boundary.

- **Form-check discoverability.** The loop is built and walked end to end locally — client
  uploads, `form_video_submitted` notification fires, the video appears under "Form checks
  waiting" on `/dashboard/workouts`, the trainer reviews, `form_video_reviewed` goes back. He
  has never seen any of it and asked whether it emails him; the honest answer given was "I
  haven't really tested this one" (¶375–386). Two things follow: **show him** (it is a demo
  item, not a build item), and fix the discoverability — the section renders only when the
  queue is non-empty, so before the first submission there is nothing on screen to find, and
  it lives on Workouts rather than the Dashboard where he starts.

### P1 — the polish he asked for — ✅ **all four built 2026-09-17**

- ✅ **Trainer-editable muscle maps** (¶086, 100–101). No migration needed: the columns, the
  vocabulary check constraint and the staff-only `exercises_manage` policy have all existed
  since 20260810000001 — the gap was only ever a UI and an action. Each muscle is a
  three-state chip (off → primary → secondary → off) rather than two checkbox lists, because
  two lists invite the one state the diagram cannot draw. The map redraws as he taps, which
  is the whole reason to do this in the app rather than on a sheet. `verify:exercises` 13 → 18.
- ✅ **In-app video playback** (¶098). `lib/video.ts` + `verify:video` (27). YouTube stays the
  host; the player is embedded via `youtube-nocookie.com`. **Allowlist, not passthrough** —
  only a host we recognise goes in an iframe, since `isSafeExternalUrl` would happily pass
  `https://anything.example` and an iframe on our own origin is a far larger surface than an
  anchor. The frame is not rendered until the client taps play: it keeps a third-party player
  off every exercise view, and it stops Google learning which exercises each of his clients
  looked at. **Shorts are portrait** — half his library's links are Shorts, and a 9:16 clip in
  a 16:9 box is a sliver of video in a sea of black.

  **Fixed 2026-10-04: no video had ever played.** The iframe was sandboxed without
  `allow-same-origin`, so YouTube's player ran with an opaque origin and the frame stayed
  black. Reported by Stalanic preparing the October demo and reproduced side by side: the
  same two videos (his Rocky sit-ups Short and the cable delt fly) played the moment the
  token was added. Safe because the frame is always youtube-nocookie.com: it keeps YouTube's
  origin and gets nothing of ours, and `allow-top-navigation` stays off. `EMBED_SANDBOX`
  in `lib/video.ts`; `verify:video` 27 → 32.
- ✅ **A better body render** (¶103, "it looks like a stick figure"). He was right: the
  silhouette was six rounded rectangles and two ellipses. Rewritten as tapered paths — wide at
  the delts, narrow at the waist, out at the hips, a pinch at each joint. Every muscle path is
  untouched and the coordinate envelope is preserved, so the overlay still lands where it did.
  Verified by rendering all twelve front muscles over the new body: two defects found that
  way and fixed (a notch where the neck flare met the torso, and side delts overhanging a
  shoulder I had narrowed).
- ✅ **Persisted library search** (¶093). The filter now lives in the URL. `history.replaceState`
  rather than `router.replace`, or every keystroke would re-run the page's server component.
  **The real mechanism of his complaint was elsewhere**: the library linked to
  `?from=library` and the detail page's Back went to a *bare* `/dashboard/library`, so URL
  persistence alone would not have fixed it. The filter now rides the link and is rebuilt from
  known keys on the way back — not from a `back` URL, which would be an open redirect.

<details><summary>Original scoping</summary>

- **Trainer-editable muscle maps** (¶086, 100–101). `actions/exercises.ts` can create an
  exercise and set its video or archive it; nothing writes `exercise_muscles`. Two rounds of
  mapping review have now gone through a spreadsheet — this replaces the third.
- **In-app video playback** (¶095–098). `exercise-detail.tsx` renders "Watch the demo" as a
  target-blank anchor. Embed the player instead; YouTube stays the host, which he accepted on
  the storage-cost argument.
- **A better body render** (¶102–103). His verdict on the current SVG: "it looks like a stick
  figure."
- **Persist the library search** (¶093). `exercise-library.tsx` holds `query` and `category`
  in `useState`, so opening an exercise and coming back drops you into an unfiltered list of
  128. Put them in the URL so back/forward restores them.

</details>

### Decisions that *removed* scope

- **No Acuity migration tooling.** He talked himself out of the bulk import mid-sentence
  (¶531–548): he will let existing credits run down, have clients register normally, and set
  balances by hand with the credit adjustment we already ship. "I'm not really concerned with
  them doing work to re-register… that's on them." Go-live 1.8 stands, but as the plan rather
  than a fallback.
- **Video stays on YouTube.** Self-hosting was raised and dropped on cost.

## Phase 3.7 — Self-serve launch — **opened 2026-09-09**

Two halves: the four features Terrence asked for in his 2026-09-09 email, and the four places
the platform still needs us in the loop. Strategy and reasoning: [roadmap.md §5](roadmap.md).
Requirements and citations: [meeting-2026-09-07.md §7](meeting-2026-09-07.md).

**The principle:** he owns his environment end to end — configures it, brands it, takes his own
money, sends from his own identity, brings his own people in. Support is an explicit, audited
role *inside* his tenant, never a back door around RLS.

### His four

1. ✅ **In-app messaging — built 2026-09-26.** Free-flowing trainer↔client conversation, not
   bound to a check-in or a workout.

   **One thread per client, shared by all staff** — `client_id` is the thread, there is no
   conversations table. Staff invites exist, so a tenant can have more than one trainer, and a
   client messaging "the studio" must not lose the conversation because the trainer who first
   replied has left. Matches how check-in threads work.

   **Which side a message came from is set by a trigger**, never trusted from the request —
   unread counts and read receipts key off it, and a client able to write `from_staff=true`
   could forge a message from their trainer. Mutation-tested: dropping the trigger turns
   exactly the three assertions that depend on it red. No UPDATE or DELETE policy — a row
   policy can say who may update but not which columns (the check-in thread's lesson), so
   `read_at` goes through `mark_thread_read`, and a coaching conversation is a record.

   Clients get a **Messages** tab. The trainer's nav is at its six-tab ceiling, so he gets an
   always-present card on Today (loud when something is waiting) and a **Message** button on
   every client's page. Staff → client emails **once per burst**: push does not reach an
   iPhone without the app installed, so without email a client might never learn their trainer
   replied, but five quick messages send one email, not five.

   **No Realtime, and no message text outside the app.** See CLAUDE.md for both.

   Verified in the browser at 375px: send, render, reply, both notification branches, the
   inbox, read receipts, and the unread card clearing on open. Two real bugs found that way:
   the inbox sort tied threads with different unread counts, and a send routed through the
   poll's visibility gate never showed its own message. `verify:messages` (37).

   *Still open:* voice notes ([go-live 1.11](go-live-checklist.md)) — a message type, not a
   separate feature — and Realtime as an upgrade once it has been reviewed on its own.
2. ⏸ **Nutrition — deferred to post-launch, 2026-09-26; scope cut 2026-10-04 to tracking + coach macro goals (Phase 4 #3).** Terrence asked for it before launch;
   launching without it is a conscious trade, recorded here so it is a decision and not a gap.
   Design below is unchanged and ready. Search or scan a food, see its macros, watch them come
   off a per-client daily target. On open data: USDA FoodData Central for the nutrient core, Open Food Facts for
   barcodes. MyFitnessPal researched 2026-09-09 and ruled out as a starting point (private
   partner API, closed to new applicants). **Decided 2026-09-09: we are not applying** — the
   programme is shut to new applicants, so an application is a letter into a drawer, and the
   open-data build is not a fallback we are settling for, it is the design. **Largest single
   feature left in the plan.**
3. **Better body render + in-app video playback** — he bundles these as one item. YouTube stays
   the host; the player gets embedded. Already carried as Phase 3.6 P1; listed here because it
   is one of his four.
4. **Client Membership Agreement** — one document carrying expiry *and* cancellation. Title
   **derives from the tenant**: `{tenant name} Client Membership Agreement`. Do not hardcode
   his facility — the product is multi-tenant and that assumption gets found on somebody else's
   screen. Two strings change (`business-form.tsx:51`, `waiver/page.tsx:25`); `/waiver` and the
   `waiver_text`/`waiver_version` columns stay. Wording and both policy numbers are **his**,
   interpolated the way `{{business}}` already is — nothing hardcoded in a template we author.

   ✅ **Corrected 2026-10-04: the numbers now follow Policies after the agreement is saved.**
   The 2026-09-09 build filled the draft's numbers in *once*, when it was offered, and saved
   them as literal text. So changing the cancellation window or session expiry afterwards left
   every agreement quoting the old number while the app enforced the new one, and re-asked
   nobody: a term clients agreed to that the app did not honour. Found preparing the October
   demo. It was first reported the other way round (as a silent change to what clients read)
   and corrected on reading `/waiver`. Now:
   - the agreement is stored **with** its placeholders and rendered on read, on `/waiver` and
     in a "See it as your clients do" preview under the editor;
   - the version trigger compares the agreement **as a client reads it**
     (`_agreement_as_read`, 20261004000001). Changing a quoted number or a quoted business
     name re-asks everyone. A number the wording doesn't quote, or an unrelated save (bio,
     branding), doesn't, and neither does spelling out a number that matches;
   - the migration linked existing drafts back to their placeholders **only where the literal
     equalled today's value**, so nothing anyone reads changed and nobody was re-asked;
   - the Policies form says under each number whether the agreement follows it, and a save
     that changed the agreement says every client will be asked again.

   `verify:waiver` 24 → 39 (mutation-tested: the old trigger fails 7) and `verify:agreement`
   19 → 38, including a check that reads the migration and holds the SQL renderer to
   `renderAgreement`.

### The four self-serve gaps (audited in code 2026-09-09)

5. **Stripe Connect.** `lib/stripe.ts` reads one platform `STRIPE_SECRET_KEY`; there is a
   single Stripe account for the whole deployment. `startCheckout` creates sessions on it and
   the webhook verifies against one `STRIPE_WEBHOOK_SECRET`. Connect stores a connected account
   id on `tenants`, creates sessions against it, and routes connected-account webhook events by
   their `account` field. Stripe's hosted onboarding does the KYC, which is what makes this
   self-serve rather than a form we fill in for him. **Second-largest item in the phase.**
   *Load the `stripe-best-practices` skill before designing this.*
6. ✅ **Per-tenant sending identity — shipped 2026-10-27** (`588535f`, PR #5; no migration). One
   `RESEND_API_KEY` / `RESEND_FROM_EMAIL` still, and **no trainer verifies DNS** — that is a
   support ticket wearing a self-serve costume. Every email a studio sends its clients is now
   `"<business name>" <RESEND_FROM_EMAIL>` with **Reply-To: the owner's address** (earliest
   active `owner` → `profiles.email`), so Reply reaches the trainer. True per-tenant domain
   verification stays a later option for tenants who want it; it still pairs with the 2.3
   sending-domain work, which this does not replace (a shared `resend.dev` sender still only
   delivers to the account owner).

   **Who gets which identity.** Studio identity: invites (single and bulk), booking
   confirmed/declined/created, the message notice, check-in due, low credits, the programme
   welcome and mass email. **Platform identity** (bare `RESEND_FROM_EMAIL`, as before): the two
   notices that go TO the studio's own staff — a client's booking request and a purchase —
   because that is the app talking to the trainer, and a Reply-To pointing him at his own
   address is noise. Supabase Auth's emails are Supabase's and untouched. No tenant name, no
   owner, an owner email that is not one plain mailbox, or a failed lookup each fall back to
   today's header for that part only.

   **The boundary is `lib/email-sender.ts`** (pure): the business name is trainer-typed text in
   a mail header, so control characters, line separators and bidi overrides are stripped, angle
   brackets dropped, the name quoted per RFC 5322 and capped at 64 code points, and a Reply-To
   must be a single plain address. `tenantSender()` (`lib/tenant-sender.ts`) is the one lookup;
   every send takes a required `sender` (null = platform), so the compiler finds a caller that
   forgets. Found on the way and fixed: every name and title in email HTML was interpolated
   raw — one `escapeHtml` now sits at each interpolation. `verify:email-sender` (53, pure), seen
   red with each guard removed. **Still to prove on prod:** what Gmail/Apple Mail show as From,
   that Reply goes to the owner, and that an emoji name survives Resend's header encoding.
7. ✅ **Branding screen — built 2026-09-23.** Logo and accent colour, on the Business
   profile, applied across the whole signed-in app: his mark replaces the business name in
   the header, and the accent overrides `--color-brand`.

   **Deliberately narrow.** Two custom properties, not a theme — the canvas, cards, borders
   and text tokens are tuned together and a tenant cannot reach them, so the worst a bad hex
   can do is make one colour ugly rather than make the app unreadable. The foreground on the
   accent is **derived** from its WCAG relative luminance, so a trainer who picks pale yellow
   gets black text rather than a button nobody can read.

   The write goes through `set_tenant_branding` rather than a column grant, for the same
   reason `set_tenant_policies` does: `branding` is a blob, and a grant on the column would
   let a crafted request rewrite `theme` — which decides how the whole product looks. The RPC
   writes two keys and validates both; the accent must be a 6-digit hex because it is
   interpolated into a CSS custom property, and the logo must be a storage key inside this
   workspace because accepting a URL would let a trainer point their *clients'* app at any
   host.

   The bucket is **public**, unlike `avatars` — a logo is meant to be seen, including by anon
   visitors on the storefront where there is no session to sign a URL with. That is also where
   the one real bug was: `public` governs the HTTP read path, not RLS on `storage.objects`, so
   without a SELECT policy the upsert failed for the bucket's own owner. Found by uploading a
   file.
8. ✅ **Bulk invite — built 2026-09-17.** Paste a list in any shape a roster actually arrives
   in: spreadsheet column, mail-client To: field, CSV with quotes, `Dean Smith <dean@x.com>`.
   Deduped case-insensitively, invalid addresses reported rather than swallowed, sent through
   the same batch endpoint as the mass-email composer. Anyone already on the roster or already
   invited is **skipped, not errored** — re-pasting the list after adding two names is exactly
   what a person does, and it has to be safe. Reports per-outcome ("18 sent · 2 already on your
   roster"), because "18 sent" would leave him comparing two lists by eye.
   `verify:parse-emails` (22) covers the parsing; `verify:invites` (10) the boundary.

### His builder feedback (email + voice note, 2026-09-26) — ✅ built 2026-09-26, deployed

> "there's no functions for me to just edit block one, I would have to delete block one and then
> redo block one instead of being able to edit the sets, the reps"

The builder could add, remove and reorder a row — nothing else. Clarified with Stalanic before
building: "editing exercises while adding them" means **editing an existing exercise inline**;
"expanding the library" means **making it easier to add his own**, not importing a catalogue;
his self-filmed demos live on **his own YouTube, as Unlisted**; and he has **not yet seen** the
body map and muscle editor that went live on the 17th — show him before building more there.

1. **Edit a row in place.** Tap the row (a pencil makes that visible — "I can't find a way to
   edit it" *was* the complaint) → sets, reps, weight, rest, group, note, and **swap the
   exercise**, from a picker grouped by category. The row keeps its id and position, so it
   stays where he put it and logged sets still point at it.
2. **Edit the exercise itself from inside the workout** — name, category, demo video, muscle
   map — behind a warning that it changes every workout using it, because on the row "edit"
   means *this* workout and here it means all of them.
3. **Add a new exercise from a failed search.** "No match" used to be a dead end back out to
   the library; now it offers "Add to library and workout" with a category, carrying the sets
   and reps he already typed.
4. **His videos:** the demo-video field says to set them **Unlisted, not Private** — private
   ones will not play for his clients, and that is the mistake he would otherwise make.

**A hole found by building the swap** (`20260926000002`): nothing tied a row's `exercise_id` to
its tenant — the policy checks the *caller* is staff of the row's workspace, and the action
wrote whatever id the form sent. A crafted POST could point a row at another workspace's
exercise. Not a leak (`exercises_select` hides it, so the row just renders broken) but an
integrity hole, and the swap would have been a second door into it. One trigger closes both at
the boundary; it ignores `position`, so reordering is not re-checked. Mutation-tested: dropping
it turns the three guard assertions red, plus a fourth that depended on the refused swap.

**Found by walking it at 375px, after typecheck, lint, a green suite and a clean build:** the
create panel read "“Landmine press”isn’t in your library yet" (the JSX-space trap — see
CLAUDE.md); a missing category was refused by the server *after* wiping the sets he had typed
(now `required`, so the phone stops him first); an **archived** exercise sent him to "search
for it instead" when search hides archived ones (now: "is archived — restore it from your
Exercise library"); and the exercise name got **71px** beside ↑ ↓ Remove, cutting even "Goblet
squat". On a phone, Remove now lives in the edit panel as "Remove from workout" — the name gets
129px and wraps to two lines, reordering stays one tap, and the destructive action sits one
level deeper. `verify:builder-edit` (17).

### Support access — nearly free, and already the right shape

`app_role` is already `('owner','trainer','client','admin')`, `inviteSchema` already accepts
`role: 'client' | 'trainer'`, and `accept_invitation` inserts `_inv.role` verbatim. The only
thing missing is UI: `invite-client-form.tsx` hardcodes
`<input type="hidden" name="role" value="client">`.

✅ **Built 2026-09-17.** The invite form now has a role selector, so supporting him is
**an invitation he issues and can revoke**, scoped by the same RLS as every other member —
not impersonation, not a platform back door, and visible to him on his own roster. Choosing
"Trainer" warns in plain words what it grants, because a dropdown does not convey that the
person will see every client, balance and payment. Keeping RLS as the single security boundary is worth more here than any convenience an
impersonation feature would buy. It also answers something he raised himself: he plans to hand
his Frederick clients to another trainer when he moves (¶038–039), and that needs staff invites
regardless.

**Exit:** he connects his own Stripe and takes a real payment through it; sends an invite that
arrives from his own name; uploads his logo and sees it on a client's screen; pastes a roster in
one action; messages a client and gets a reply; logs a banana by barcode against a macro target
— and none of it required us.

## Phase 3.8 — November soft launch — **planned 2026-10-04**

Third monthly check-in. Requirements and citations: [meeting-2026-10-04.md](meeting-2026-10-04.md);
his HubFit trial, which several asks are modelled on: [competitor-ux-notes.md §8](competitor-ux-notes.md)
(screen-by-screen for each ask in §8a, captured 2026-10-11; directives 8–15 come from it).

**The gate is ours, not his.** November is a beta soft launch, and what it waits on is
Stalanic's to do:

1. **Stripe live on his existing account** — the one we used for the sandbox ([go-live 1.9 /
   2.4](go-live-checklist.md)). Platform keys vs Stripe Connect is still the open call from
   Phase 3.7 §5.
2. **The sending domain** ([go-live 2.3](go-live-checklist.md)) — the launch blocker since
   2026-09-26.
3. **Booking a client in reaches the client (O13).** The notification fires in code
   (`notifyBookingCreated`) and an iCal feed exists (`/api/ical/[token]`), but nobody has walked
   either on a phone. Stalanic said so on the call.
4. **Clear the demo data** ([go-live §4](go-live-checklist.md)).

**Three small asks of his, before launch** — ✅ **all three built, deployed and verified on
production 2026-10-12** (`3e06f05`, with O11's sidebar and O12's tasks brought forward, below):
migrations confirmed in the live schema, then walked on prod — rename, duplicate, a task through
add/tick/delete with the due badge, the picker, the library merged into Core/Stability. Built foundations-first, so
each piece is reused by the next: the copy primitive is what Programs builds on, the category
list is what the 500-exercise import files into, the nav registry is where every later screen
plugs in, and the roster picker serves messages, tasks and programme assignment alike.

5. ✅ **Rename a workout (O1)** — and Duplicate. A rename carries the new name onto workouts nobody
   has started (a trigger, so a client switched to in-person cannot block it) and leaves started,
   finished and skipped ones alone; `copy_workout_template` copies a workout and every row in one
   transaction — the primitive Programs uses for its days (20261011000001, `verify:template-copy`).
   *Was:* There is no update action for a template — only create and delete.
   Assignments already copy the title "so the client's history still reads correctly after a
   template is renamed", so a rename leaves past workouts alone; decide whether upcoming,
   not-yet-started assignments follow it.
6. ✅ **Core/Stability and Performance (O2).** One list now (`lib/exercise-categories.ts`, in step
   with his v2 library), and `merge_exercise_categories` folds same-named duplicates into one row
   first — keeping the one with history, carrying over a video or muscle map only the other had,
   re-pointing workout rows and logged sets (20261011000002, `verify:categories`). New workspaces
   are seeded straight into Core/Stability; which exercises move to Performance is still his call.
   *Was:* The category list is hard-coded twice
   (`library/page.tsx` `DEFAULT_CATEGORIES`, `template-builder.tsx` `LIBRARY_CATEGORIES`) and lives
   on every exercise row. Merging is a data migration per workspace, and `exercises` is unique on
   (tenant, name, category): an exercise filed under both Core and Stability collides and needs
   its workout rows re-pointed before one copy goes. Only Mobility drives the "Target area"
   wording, so the muscle map is unaffected.
7. ✅ **Messages for the trainer (O10).** "New message" on the inbox opens a searchable roster
   picker (`components/clients/client-picker.tsx`); Messages has a sidebar entry on desktop and a
   header icon with the unread count on a phone. *Was:* `getInbox` lists only clients who already have a thread,
   so the inbox needs a compose step (pick a client → thread), and Messages needs a place in the
   trainer nav, which O11's sidebar provides on desktop.

**Exit:** a real card payment lands in his Stripe; an invite arrives from his domain, not spam;
a client booked in by him gets the notification and sees the session in their calendar; he
renames a workout, files exercises under Core/Stability and Performance, and starts a
conversation from the inbox.

## Phase 4 — After launch, in order (re-planned 2026-10-04)

### Suggested videos several at once, 2026-12-12 — "in case Terrence wants to get them all in quickly"

Each card has **Select**; ticking any brings up a bar above the tab bar, "N selected · Clear · Use N
selected". At the top, **Select all on this page** and **Use all N** (the category on screen, or every
category), behind a confirmation that says each exercise gets the clip its card shows, only if it
still has no video, and can be changed later on the exercise's page. Both are loops over
`accept_video_suggestion` (20261212000001), so the single accept's rules hold for every clip: staff
of that studio, a blank video only, each suggestion decided once. A clip already decided, in another
tab say, is passed over and the rest still go in. "Use all" takes each exercise's first clip in the
queue's own order (his channel first), so it adds exactly what he was looking at.
`verify:video-suggestions:db` +8, red with "Use all" ignoring his-channel-first, ignoring the
category, or with one bad tick aborting the batch. **The weak matches seen on 12/11** (Renaissance
Periodization's opinion titles: "BETTER Than The Concentration Curl!", "Is The Preacher Curl A Good
Bicep Exercise?") would go in with "Use all" too: the title tuning should land before he uses it.

### His email, 2026-12-11 — "YES SIR!", and his channel: O17 step 2

"I'm really excited for this to go live so I can start transitioning to the next phase of the
business." His channel: **@untappedpotentialperformance**. (A clip he meant to keep private went
public and drew 1,000 views.)

**Built 2026-12-11 (20261211000001):** Library › Suggested videos has **Your channel**. Paste the
link (share codes and all) and the app looks the channel up, saves it for that studio, reads it at
once and matches it. Its clips reach every exercise with no video — even one with shared clips
already waiting — and show first in the queue, under his channel's name. One channel per studio;
nobody else sees it; a channel already read (one of the six, or another studio's) is refused, since
clips are stored once per video. Only PUBLIC clips are found: an API key is not shown a channel's
unlisted or private uploads, and the matcher refuses non-public ones anyway. He adds it himself
(self-serve; we cannot sign in as him). `verify:video-match` +3, `verify:video-suggestions:db` +11,
red without own-first in the queue, without the own pass reaching exercises with clips waiting, with
a studio's clips in the shared catalogue, or without the one-channel index.

### O17 live with real data, 2026-12-11

The key is in: a project of its own in Google Cloud ("Untapped Potential", `untapped-potential-517501`),
the YouTube Data API v3 enabled, one API key restricted to that API alone (no application restriction:
Vercel's addresses change), added to Vercel as a sensitive Production variable and picked up by a
redeploy. Three runs (`vercel crons run`, each 200): ~15,600 clips in the catalogue and ~850 pending
suggestions across the three workspaces. The six-hourly schedule finishes the bigger channels' back
catalogues. **Next:** a look at the first real suggestions (the matcher was tuned on realistic
titles, not these), and his own channel first once he sends the link.

### His email, 2026-12-05 — when do the videos load, and his own channel has begun

"This is amazing work." Two things:
1. **When will the in-app videos load on his end?** Suggested videos (O17) wait only on the YouTube
   key (go-live 2.8). Told him **this weekend (12–13 Dec)**: the key goes in, the cron reads the six
   channels over a few runs, and suggestions appear on Library › Suggested videos for him to approve.
2. **He created his own YouTube channel** and uploaded a first clip of an athlete demonstrating an
   exercise. That is O17 step 2 (his own videos first); `video_sources` already takes a studio's own
   channel. **Asked him for the link.** Tip given: title each clip with the exercise's name as it is
   in his library, so it matches exactly.

### Maxes in the app, 2026-12-06 — his sheet's ask, for online clients

His 12/02 email asked the sheet to work loads out from the maxes on a client's Overview. The app
already turned a row's % of max into pounds, but only from the client's own logged sets, so a new
online client read "75% of max" with no weight until they had trained a while. Now each client's
page (Training, for anyone who gets programs in the app) has **Maxes**: find a lift, the max in
pounds, the date tested. Saving a lift again replaces it. `estimated_maxes` reads his number first
and the logged estimate only where he has none, so "75% of max ≈ 170 lb" on a 225 bench from the
first workout. His number wins even when the logged estimate is higher, as on the sheet: he updates
it when he retests (20261206000001, `client_maxes`, staff write, the client reads their own).
`verify:client-maxes:db` (25), red with the logged estimate first, without the lift/roster guard, or
with a client allowed to write.

### His email, 2026-12-02 — every question answered, one ask for the sheet

"Everything looks amazing." His answers to the 30 Nov questions, and what each became (built
2026-12-05, migration 20261205000001):

1. **8 weeks by default, the deload in week 4.** A new program starts at 8 weeks, and the block
   model at 8 is 3 accumulation, deload, 2 max strength, 2 peaking. Shorter block programs keep no
   deload (at 6 it would leave no max-strength week). periodization-spec.md §5.6.
2. **Max strength: 1–3 reps @ 88–95%.** The engine's max-strength phase is now 4 × 3 → 1 @ 88 → 95%,
   matching the sheet's Phases tab. `verify:periodization` holds both.
3. **Online clients don't request or book sessions.** Today drops the request form for them (and
   Upcoming, unless the trainer booked them one), and `request_booking` refuses an online client,
   a guardian asking for an online child included (`has_sessions`, the SQL mirror of
   `hasSessions`). The trainer can still book anyone in. Unclassified clients keep everything, as
   with every client-type rule.
4. **The shop by client type.** Online clients see online packages (no sessions), in-person and
   hybrid clients packages with sessions. Each package has **Who sees it in the shop**: "Matches its
   sessions" by default, or in-person only, hybrid only, online only, in-person and hybrid, or every
   client (`packages.shown_to`). One rule, `lib/package-audience.ts`, filters Today's shop and gates
   the checkout (`purchasablePackage`, as the buyer), so what a client can't see they can't buy. An
   offer to one client still reaches them, and an unclassified client sees every package.
   `verify:online-clients` (+19) runs both through the real `request_booking` and the real gate, and
   goes red without the SQL check or the gate.

**Sheet v3** (deliverable): Load fills itself for any lift with a max on Overview › Current maxes —
the week's phase % of that max, climbing week by week within a phase by the phase's "+% a week"
(new on the Phases tab), rounded to 5 lb. It looks only backwards, so programming later weeks never
changes a week already trained; anything without a max is typed as before. The phase length defaults
to 8 weeks. In `deliverables/terrence-2026-12-02/`.

### His reply, 2026-11-25 — the spreadsheet, and every open question answered

"The spreadsheet looks amazing." His answers to the 24 Nov questions:
- **One-off programs:** selling inside the app is what he wants. **No PDF feature.**
- **Load:** the **target** weight. In the app he sets it and the client logs what they lifted; in
  the sheet he enters the target and notes when they miss it.
- **Timing:** **6-week blocks** by default, occasionally 8.
- **Reminders and progress reports in the app:** yes, **for online clients**. In-person clients
  stay on the spreadsheet; their programs are not to move into the app.
- **Periodization (spec §5.2):** all six answered. See periodization-spec.md §5.5. **O9's engine
  is unblocked.**

New work from it:
1. **Sheet v2** (deliverable, not the app). Asks in his words:
   - **Rows:** "16 rows is plenty", then the next day: "I do like the extra space … maybe 18 or 19"
     if 21 is a problem. It isn't, so **21** again.
   - **Notes:** one text box instead of a row-per-line, with more room.
   - **Cardio:** a normal workout row like the others rather than its own box.
   - **Progress report:** show **strength increases** ("a 135 lb bench to 200 over 4 months").
     It already shows start, end and change per key lift. Make the climb visible: month by
     month, and in percent.
   - **Library:** match **his app workspace's** library (~658 exercises), not the original 128.
     Typing an exercise outside the list "didn't really register".
   - Load reads as the target everywhere in the sheet's wording.
   - **Delivered 2026-11-26 as v2** (`deliverables/terrence-2026-11-24/UP Programming Template v2*.xlsx`).
     21 rows a day with cardio as an ordinary row. One notes box the width of each day. His app
     workspace's library, read from production (exercises only, every other table excluded),
     **658 names** (665 active, 7 filed under two categories). The report shows each lift as start
     → end, the change in lb and %, and the climb month by month. 14,198 formulas, 0 errors, 48
     value checks (both new formats seen failing when broken).
2. **O31 · Progress reports in the app, for online clients.** He wants what the sheet's report does
   (body composition + strength increases over 3–4 months) for online clients, from what they
   log. The app has the history: logged sets give best and estimated maxes per lift, and
   check-ins carry weight and photos. Medium. Design it next to O26 (both are "time to review
   this client").
   - **Built 2026-11-26** (20261126000001). A client's page → **Progress report**: pick 3, 4, 6
     or 12 months (4 by default). It shows:
     - **consistency:** workouts completed of those scheduled;
     - **strength:** their six most-trained lifts as "135 → 200 lb", "+65 lb (+48%)", the climb
       month by month and the estimated max;
     - **measurements:** every check-in NUMBER, first against latest.

     The trainer adds a note and **sends** it: an in-app notice, push and an email from the
     studio linking to `/dashboard/progress/[id]`, which the client (or guardian) can reopen from
     their Today. The numbers are worked out live in SQL (`progress_report_data`, SECURITY INVOKER,
     one jsonb value, past the row cap), so a report is always the truth about its months. Today's
     **Progress reports due** lists app clients (not in person) who trained in the last 45 days
     with nothing sent in 90. `verify:progress-reports` (pure) and `verify:progress-reports:db`.
3. **O9 engine**, now specified (§5.5).
   - **Built 2026-11-26** (20261126000002). Program → **Progression**: write week 1, pick a model
     (linear, reverse linear, block, triphasic, weekly undulating, 3:1 step, daily undulating), read
     every week's phase, sets × reps @ %, RPE, rest and tempo, then **Apply**. Weeks 2–N become copies
     of week 1 at those numbers in one transaction (`apply_progression`). A replace box must be ticked
     when weeks 2–N already hold workouts. Rows gain a **tier**: an *Accessory* row runs 12.5% lighter
     with 3 more reps. Clients already on the program keep their copies. The engine is pure
     (`lib/periodization.ts`) and the plan is recomputed on the server, never taken from the browser.
     Choices his answers left open, all visible in the preview:
     - peaking halves the sets;
     - deloads start at 8 weeks, never inside the final peak;
     - weekly additions stop at 95% (an 18-week undulating program would otherwise reach 100.5%);
     - short block programs can't give every block 3 weeks (8 weeks gives max strength 2).

     Wave loading and conjugate stay out (§5.3). `verify:periodization` (pure; every one of
     540,176 possible prescriptions fits a row) and `verify:progression:db`.

     Live on production 2026-11-26 (PR #22). Walking it there found that every copy kept the library
     workout's typed weight beside its % of max ("2 × 1 · 205" over "96% of max" in week 8). Apply
     now clears a weight that is a number and keeps a word like "bodyweight" (20261126000003). The
     preview shows one row per week, or one per training day (named by its day) for daily undulating.

### His follow-up, 2026-11-26 — online clients and online packages (NEXT FIXES)

"Since online clients do not receive in-person sessions, the system currently prevents me from
creating a package without entering a session count." Two asks, both next, before anything else:

1. **O29 · No "sessions remaining" for online clients.** An online client's Today still leads with
   "Sessions remaining" (`app/dashboard/page.tsx`, the balance card), then "Where my sessions
   went" and "You're out of session credits. Buy a package below". Hide all three when the
   client type is **online** (`client_type`, O-gating). Hybrid, in-person and unclassified keep
   them, since unclassified reads as full access today. On the trainer's side, **Running low**
   (the renewal radar) would list an online client as "out of sessions" forever, so it must skip
   them too. Check the roster's balance column the same way. Small.
   - *To confirm with him:* do online clients still request or book sessions at all (virtual
     sessions?), or does the booking form go too?
   - **Built 2026-11-26** (no migration). One rule, `hasSessions` (`lib/client-type.ts`): only an
     online client has no sessions. Their Today drops the balance card, "Where my sessions
     went" and the out-of-credits prompt. The checkout message stops promising credits. Their
     first tab reads **Today** instead of "Sessions". Running low skips them for sessions but
     still lists a plan that stopped renewing. The roster says "Online" instead of a credit count.
     The family switcher carries each person's own type, so a parent on sessions with a child
     online sees each correctly. The credits and the ledger are untouched, so marking a client
     online and back loses nothing. The booking form stays until he answers the question above.
     `verify:online-clients`.
2. **O30 · An online package needs no session count.** The schema and the database already allow 0
   (`packageSchema.sessionCount` min 0, `check (session_count >= 0)`). What stops him is the form:
   "Sessions" is required and defaults to 10 (`components/scheduling/package-manager.tsx`, create
   and edit), and nothing says 0 is allowed. So the field becomes optional (blank = none, worded
   for online coaching). The shop and offers must then not read "0 sessions · $199"
   (`buy-packages.tsx`). And a purchase or a subscription renewal of a 0-session package must
   grant nothing without failing: check the Stripe fulfilment and `_apply_credit` with a 0 delta
   before shipping, and put it under `verify:purchase`/`verify:packages`. Credit validity means
   nothing without credits, so hide it then. Small–medium.
   - *To confirm with him:* should the shop show online packages only to online clients, and
     session packages only to in-person and hybrid ones?
   - **Built 2026-11-26** (no migration; the database always allowed 0). The session count is
     optional in both forms ("Leave blank for online coaching"), no longer defaults to 10, and
     "Expires after" hides when there is nothing to expire. One wording, `lib/package-text.ts`,
     for the shop, the trainer's list, an offer's notice and email, a subscription card and the
     roster: **"Online coaching · $199.00 a month"**, never "0 sessions". The trainer's purchase
     notice and email stop promising credits that don't exist. Fulfilment already handled it: the
     order is paid, programming is granted if the package includes it, and no credit or "+0"
     ledger line is written, now under test. `verify:online-packages`.

**Order from here (2026-11-26, after O29–O31 and O9 shipped):** O17 once the YouTube key is set →
O28 once he shares the website login → his answers on online clients booking sessions, and on
splitting the shop by client type.

### O17 built, 2026-11-28 — suggested demo videos, waiting only on the key

Built while the key is outstanding, so the key is the last step rather than the first
(20261128000001):
- **Reads his six channels, never searches.** A cron every six hours (`/api/cron/video-suggestions`)
  reads each channel's uploads 50 at a time into a catalogue (1 quota unit a page), resumes a first
  read across runs, then reads only what is new. Clip length, embeddable or not, age-restricted,
  live, and upright (a Short) are kept with each title.
- **Matches by name, locally** (`lib/video-match.ts`), against every exercise with no video. Built
  on his own 665 names: bracketed detail optional ("Lat Pulldown (Close Neutral Grip)"), a slash as
  either side ("Front/lat raise"), his shorthand (DB, SA, SL, RDL, "Leg ext", "Bulg"), and the
  channels' title habits ("How To:", "| Exercise Guide", "#shorts"). It refuses rather than guesses:
  another implement, a variation the name doesn't ask for (a Romanian deadlift is not "Deadlift"),
  workouts, comparisons, podcasts, anything over 15 minutes. His channel notes rank the channels:
  DAREBEE and Calisthenicmovement for bodyweight, Muscle & Strength for machines, T Nation and RP
  for barbell. Up to three clips per exercise.
- **He approves each one** on Library › Suggested videos: watch it (the app's own player, nothing
  loads until play), then *Use this video*, *Show another* (never offered again) or *Skip for now*
  (with *Offer again*). By category, 20 at a time. Accepting fills a blank only: his own video always
  wins, even one added while a clip waited.
- **Not yet:** his own channel first (step 2, when he sends the link; the table already takes a
  studio's own channel), and a search fallback for exercises the channels don't cover (100 units a
  search, worth it only once we see how many are left).
- **The matcher is tuned on titles written the way these channels title, not on their real
  catalogues**, which only the key can fetch. Expect a tuning pass on the first real read.

`verify:video-match` (pure) and `verify:video-suggestions:db`.

### The library past 1000 exercises, 2026-12-01 — before his v2 library is seeded

His workspace holds 665 exercises and his v2 library adds 500. The library page, the workout
builder's picker and the program builder all read the library with one select, which PostgREST
stops at 1000 rows without an error, so past 1000 the rest would simply not be there. The read now
pages (`getExercises`, 1000 at a time, in a total order, throwing on a failed page), and the
exercise page's category list comes back from the database as one value (`exercise_categories`,
20261128000002), so a category of his own filed only past row 1000 stays in the picker.
`verify:library` reads 1,100 back as the trainer and goes red on a single page or on the old
category read.

**Order from here (2026-12-05):** the YouTube key (go-live 2.8) and a look at the first real
suggestions → O28 once he shares the website login. His answers of 2026-12-02 are built (above).

**Order before that (2026-11-28):** the YouTube key (go-live 2.8), then a look at the first real
suggestions → O28 once he shares the website login → his answers on online clients booking
sessions, and on splitting the shop by client type.

### His email, 2026-11-24 — selling by link, and his programming spreadsheet

Two asks.

1. **"Is there a feature to sell one-off programs by sending a link directly to someone?"** Yes:
   Programs › a program › "Sell it" › Publish › Copy link (O8). He remembered "a space where I could
   upload a pdf". The app has never had one; programs have always been workouts in the app. Asked
   back whether he wants to sell a PDF (a small new feature if so). Card payments wait for his
   Stripe account (go-live 1.9, January).
2. **Clean up his Google Sheet** (the per-client programming workbook he uses for in-person clients):
   the app's colours and logo, a phase dropdown that fills sets and reps, a red alert when a 6-week
   phase ends ("update a program or conduct an InBody scan"), and a progress report every 3–4
   months from workout history. His own AI's attempt failed because every lookup formula had a
   syntax error (`XLOOKUP(=$D6…`).
   - **Delivered** (not in the repo: `deliverables/terrence-2026-11-24/`, excluded from git):
     his layout restyled; a per-week phase dropdown filling sets and reps from his spec's phase
     table (an editable Phases tab); exercise dropdowns named as the app names them; the 6-week
     banner on every tab; maxes → this phase's loads; a Progress Report tab (sessions, InBody
     first vs latest, best load per key lift), printable to PDF. 10,870 formulas, 0 errors in
     LibreOffice, 38 value checks, and walked in Google Sheets in Stalanic's Drive.
   - **Asked back:** is Load the weight lifted or the target; 6 weeks for everyone; InBody on its
     own cadence; 16 rows a day enough; what else a report should show; and whether he wants the
     app to remind and report for him (question 4).

**O26 — programs ending, built in the app (2026-11-24, 20261124000001).** The app side of ask 2,
and what he said on the 7 Nov call ("every 6–8 weeks I forget to write the next block").
- A client's **current block** is their latest-starting program enrolment not stopped early; it
  ends on the last day of its last week. Putting them on the next block ends the reminder.
  Workouts assigned one at a time are not tracked (a notice every time a single workout is the
  last one dated would be noise).
- **Today** lists blocks ending within 7 days, and ones that ran out in the last 14 with nothing
  next (`programs_ending`, staff-only, one row per client in SQL).
- **A heads-up** to the trainer once per block, from 7 days out through the end day, in-app and
  push, no email (`claim_programs_ending`, daily cron at 13:00 UTC; the claim marks
  `refresh_noticed_at` as it returns).
- **Not built yet:** a progress report in the app (waits for his answer on what it shows), and
  InBody data (the app has none).

### His email, 2026-11-12 — the YouTube channels, and the periodization spec

Two follow-ups to the call, on the "UPP App Updates 11/05" thread. He wrote them "to make it easier
for you to implement".

1. **Channels for suggested videos (O17).** Six, picked as libraries of single-movement clips
   rather than workouts or vlogs:

   | Channel | Clips | Strongest for |
   |---|---|---|
   | T Nation (@Tnation) | 10–30 s, silent or minimal cues | barbell, dumbbell and specialty lifts |
   | Muscle & Strength (@muscleandstrength) | 30–60 s tutorials | machines, cables, free weights |
   | Scott Herman Fitness (@scotthermanfitness) | 1–2 min breakdowns | nearly every standard gym exercise |
   | Renaissance Periodization (@RenaissancePeriodization) | 30–90 s technique | hypertrophy and strict form, by muscle group |
   | DAREBEE (@darebees) | 10–15 s silent loops | bodyweight and home exercises |
   | Calisthenicmovement (@calimove) | 1–3 min progressions | bodyweight progressions and mobility |

   **His two notes, and where we stand:**
   - **Embed only, never download or rehost.** That is how the app already plays video: YouTube's
     own player on `youtube-nocookie.com` (`lib/video.ts`).
   - **Match by standard names, store the video on each exercise.** We already do the storing
     (`exercises.video_url`).
   - He also points to licensed libraries (ExerciseDB API, Muscle & Motion, Central Athlete) for
     unbranded video. That's a paid alternative; not needed while embedding works.

   **What this changes in O17.**
   - **Read the channels, don't search them.** A YouTube search costs 100 of the 10,000 daily quota
     units, the "about 100 a day" from the call. Listing a channel's uploads costs about 1 unit per
     50 videos. Reading all six catalogues costs roughly one day's quota. His ~658 exercises are
     then matched against those titles locally, and only the leftovers fall back to search. So his
     whole library can be offered in days rather than a week of searches, with no renaming of his
     exercises.
   - **The preferred channel follows the exercise's category:** DAREBEE and Calisthenicmovement
     for bodyweight; Muscle & Strength for machines and cables; T Nation and Renaissance
     Periodization for barbell and hypertrophy work; Scott Herman as the catch-all.
   - His own videos still come first. **His own channel's link is still to come.**
   - Blocked only on the YouTube key (go-live 2.8).
2. **The periodization spec (O9).** Eleven phase prescriptions (sets, reps, % 1RM, RPE, rest, tempo
   and a weekly rule), nine models (linear, block, triphasic, daily and weekly undulating,
   conjugate, reverse linear, 3:1 step loading, wave loading), a JSON config and a primary /
   accessory rule. Compiled with Gemini. Transcribed with our review in
   **[periodization-spec.md](periodization-spec.md)**.
   - **What it means for the data:** workout rows need **tempo, intensity (% 1RM), target RPE and
     a primary/accessory tier**, none of which exist yet (today: sets, reps text, weight text,
     rest, notes).
   - **Loads:** a percentage becomes pounds from the client's estimated max, which the app already
     works out from logged sets.
   - **Recommended first version:** a deterministic engine for the models that change by week or
     by day (linear, reverse linear, block, triphasic, WUP, step loading, DUP), applied to a
     Program with a preview. Wave loading needs per-set prescriptions, and conjugate needs exercise
     rotation (an AI job), so both come later. Bar-speed rules aren't measurable.
   - **Before building, six inconsistencies need his answers** (spec §5.2): linear's prose vs its
     JSON, block's week allocation and deload rule, peaking sets, the two accessory rules, whether
     ranges climb across a block, and triphasic's taper.
3. **The calendar.** His reply of 5 Nov 1:01 PM asked us to hold the calendar until he could show
   us on Sunday. We had already built O19 on 6 Nov; he reviewed it on the 7 Nov call ("solid"), and
   what he meant to show became O24 (editing the past). Nothing is outstanding.

**Order unchanged:** O24 (b) and (c) → O17 once the YouTube key is set → O9 once he has answered
spec §5.2 → O28 → O26 and O27 if he asks.

**O9 step 1 — what a row can prescribe (2026-11-19, 20261119000001).** The part of O9 his answers
cannot change, built while O17 waits on the key and the engine waits on spec §5.2:
- **Rows hold tempo, % of max and target RPE**, stored one way ("3-1-X-0" — the builder also takes
  "31x0" — 72.5 percent, RPE in half points), held by check constraints. In the builder they sit
  behind "Intensity, RPE and tempo", open on any row that uses them. Useful by hand today.
- **Every copy carries them**: duplicating a workout, putting it on a program day, and copying a
  program into a client's calendar all go through `copy_workout_template`, whose column list is
  explicit and would have dropped them.
- **The client sees the load**: "72.5% of max ≈ 195 lb · RPE 8.5 · Tempo 3-1-X-0". The max is the
  best Epley estimate (the exercise chart's formula) from their last 90 days' working sets, worked
  out in SQL (`estimated_maxes`): the BEST, because a deload day would estimate a max 30% light;
  90 days, because a spring max is not a safe number after a layoff; never the workout on screen,
  so the target does not move while they log. No recent max: the percentage and the RPE alone, as
  his spec asks. Rounded to 5 lb.
- **Not yet:** the primary/accessory tier waits for the engine — nothing reads it before then, and
  its accessory rule is question 4 of §5.2.
- Suites: `verify:prescription` (pure), `verify:prescription:db`, and `verify:template-copy` now
  compares the three across a copy.

### His call, 2026-11-07 — everything from the email landed; five new items

Record: [meeting-2026-11-07.md](meeting-2026-11-07.md). He had already found and ticked off the
5 November fixes before the call. "All the features, solid. You've done everything" (11:35).
**Payments in the app from 2027-01-01** (Square until 2026-12-31); the app can go live before that.
What follows is new, each checked against the code the day of the call.

1. **O24 · Edit the past on the calendar.** He asked for this one first: "it doesn't let me do anything from
   the past, even like from 15 minutes ago"; a booked session that didn't happen has to come out
   so the credit isn't used (8:18–9:03).
   *Verified:*
   - Removing one is a screen gap only. `cancel_booking` already lets staff cancel a confirmed
     session after it starts, as a timely cancel, and the credit comes back; the calendar's panel
     hides **Cancel** once a session has started.
   - Booking into the past is refused for everyone, trainers included, by `create_booking`
     (20261027000002, deliberately, after a booking in the past turned up on 2026-10-27).
   - Moving a session to another time exists nowhere, past or future.

   **Plan:**
   - (a) on a session that has started, staff get **Cancel — give the credit back**, worded so it
     reads as "this didn't happen", beside Complete and No-show;
   - (b) a trainer may book a session that already happened, as completed, taking the credit as a
     booking does. A client's request stays future-only;
   - (c) reschedule (change a session's time) as its own small step, since it applies to future
     sessions too.

   **Ask:** tell the client when he logs one after the fact? Small for (a), medium for (b) and (c).
   🔨 **(a) built 2026-11-08, not yet deployed** (branch `claude/o24-past-sessions`; no
   migration). On the calendar, once a confirmed session has started, the trainer sees **Didn't
   happen** beside Complete and No-show. It cancels the session with the credit back, and the
   client is told ("Your trainer cancelled your session … credit returned"). The confirmation
   names the difference: a no-show keeps the credit. `verify:trainer-booking` (+2): a session
   moved into the past and taken out by the trainer returns the credit to where it was before
   booking; the client cancelling one after it started is late and gets nothing back. Both go
   red if `cancel_booking` refuses started sessions.
   🔨 **(b) and (c) built 2026-11-15, not yet deployed** (branch `claude/o24-past-and-move`;
   migration `20261115000001`).
   - **Log a past session.** A past slot on the calendar, or **Log a past session** on a phone's
     day, opens a form; `record_past_session` writes it as done and takes one credit as a booking
     does. Staff only, the last 90 days, refused on a clash (a session that happened counts) or an
     empty balance. The client gets a quiet in-app note ("Your trainer logged a session · 1 credit
     used", no email) — his open question, defaulted to telling them because a credit moved.
     `create_booking` stays future-only.
   - **Move.** Every confirmed session has **Move** (a new time, keeping its length);
     `move_booking` keeps the credit and the clash guards and re-arms the session reminder. The
     client is told (in-app, push, email: "Now … (was …)") only when the new time is still ahead.
     Moving it into the past is the record being corrected (held at 11 instead of 10), then
     Complete.
   - **`verify:trainer-booking` (+17),** through the real `lib/booking-change.ts` as the trainer,
     passes twice in a row. It goes red when each of five guards is removed: future logging,
     completed sessions as clashes, the reminder re-arm, the staff check on moving, and telling
     nobody about a move into the past.
2. **O25 · Bulk and cut targets beside maintenance.** "Suggestion for bulk, suggestion for weight loss,
   because right now there's only suggestion for maintenance" (14:19–14:49).
   *Verified:* `suggestTargets` (`lib/nutrition.ts`) returns maintenance only, by design ("whether
   this client should eat under or over it is his call").
   **Plan:** three suggestions on the client's Nutrition section (cut, maintain, bulk), each one
   tap to fill the form, still editable.
   **Ask** his numbers before choosing defaults; a common start is −20% for a cut with protein
   raised to 2.2 g/kg, and +10% for a bulk. Small.
   🔨 **Built 2026-11-08, not yet deployed** (branch `claude/o25-cut-bulk`; no migration). The
   targets form lists **Weight loss**, **Maintenance** and **Bulk** from the intake, each one tap to
   fill the fields, with the rule stated under them.
   - Maintenance is unchanged.
   - Weight loss is 20% under maintenance with protein at 2.2 g/kg; a bulk is 10% over.
   - All three use the same split: protein by bodyweight, fat a quarter of the calories, carbs the
     rest, to 5 g.
   - The percentages are named constants in `lib/nutrition.ts` (`CUT_DEFICIT`,
     `CUT_PROTEIN_G_PER_KG`, `BULK_SURPLUS`), so **his numbers, when he gives them, are a
     one-line change**.

   `verify:nutrition` (+5) holds each figure for a 68 kg client, and goes red on any one of the
   three rules changed.
3. **O21 follow-up · Say it in the notification setting.** He asked for workout-finished notices,
   shipped 2026-11-06, because the setting reads "This device will alert you to new check-ins,
   replies, and bookings" (`push-toggle.tsx`; 9:21–9:48).
   **Plan:** name everything that arrives: finished workouts, messages, form checks, bookings and
   check-ins. Then confirm a finished workout reaches his own account. Tiny.
   🔨 **Built 2026-11-08, not yet deployed** (same branch). The setting now has one sentence per
   side (`PUSH_COVERS` in `push-toggle.tsx`). The trainer's lists bookings, cancellations,
   requests, check-ins, finished workouts, form checks, messages and purchases. The client's lists
   session reminders, booking changes, check-ins and workouts due, messages and packages sent. A new
   notice type should be named there.
4. **O26 · Program refresh reminders (optional).** Every 6–8 weeks he forgets to write the next block
   (10:05–11:25). He'll use Tasks for now.
   *Verified:* a client's program has a start date and a fixed run of dated workouts
   (20261012000001), so when it runs out is known.
   **Plan, if he wants it:** a "programs ending" card on Today, or a task created automatically a
   week before a client's last scheduled workout. Small–medium.
5. **O27 · Packages per location (later).** His reason for hidden packages: Frederick and Virginia pay
   different prices (1:28–1:53). A package shown only to clients whose home location matches; the
   home location already exists (Clients → Save location). Moot for him once Frederick closes;
   worth it with a second trainer or location. Small–medium; not scheduled.
6. **O28 · The app on his website.** His marketing site, which he thinks is on Vercel; he'll share the
   login (38:04–38:47). A clear way in (sign in, and the program shop). **Also** replace "a trainer in
   Frederick and the DMV" with Northern Virginia, **not before about 2026-11-20**, when his clients
   will have been told (confidential until then). Small once we have access.

Updated by the call:
- **O17 (suggested videos)** is confirmed and unhurried: about 100 YouTube searches a day is fine.
  Order: his own videos, then channels he recommends (he's listing them this week), then the best
  general match. Still needs the YouTube key (go-live 2.8). Videos already play in the app; his
  exercises simply have none.
- **O9 (periodization)** is now specified. Pick a model on a program; he writes week 1 (3×12 at 65%
  of max); the weeks after fill themselves (3×10 at 70%, 3×8 at 80%, 3×6 at 85%). His examples are
  fixed tables, so **the first version needs no AI**: a progression per model applied to the
  program's sets, reps and percentage. Use a model only where a scheme needs judgement, through the
  AI Gateway on a pay-as-you-go key (his Gemini Workspace or ChatGPT chat plan is unlikely to
  include API access). Percentages need a max: the app already estimates one from logged sets
  (`verify:stats`). He'll explain the models out loud rather than write them up.
- **O3** carries a new rule: **libraries are per workspace and never overwritten** (7:00–7:23).
  His holds ~658 exercises of his own now, so the v2 library is for new workspaces, and his
  muscle-map review applies to his workspace's copies.

**Order from here (2026-11-07):** O24 (a) and the O21 sentence → O25 → O24 (b) and (c) → O17 once
the key and his channels arrive → O9 (fixed-table progression first) → O28 when the login arrives
(copy after 2026-11-20) → O26 and O27 if he asks. Stripe live on his account well before 2027-01-01.

### His email, 2026-11-05 — eight asks from his clients' first weeks

He has been collecting feedback from the people he has set up, and wants to go through it on the
call this Sunday (2026-11-08). Each ask checked against the code the day it arrived. Two are things
we already have or have begun; the other six are new: O18–O23.

1. **Exercise videos playing in the app** — the top request, from three of his clients. *Verified:*
   a YouTube link already plays inside the app, on the exercise's How to tab
   (`VideoPlayer`, `youtube-nocookie.com`, since 2026-09-17), and any other link opens outside it.
   What clients are missing is a video at all: most of his ~600 exercises have none. That is
   **O17** (suggested demo videos), now with three clients behind it. **Ask Sunday:** do any of his
   own links point somewhere other than YouTube (those open outside the app), and does he set
   them to Unlisted rather than Private (private ones will not play for anyone else)?
2. **O18 · A Nutrition tab for the trainer.** *Verified:* the tab is client-only (`lib/nav.ts`); a
   trainer who opens `/dashboard/nutrition` is sent to Clients, and sees nutrition one client at a
   time, on each client's page. **Plan:** a roster view of the same numbers the client sees —
   who logged today, calories and protein against target, their week's adherence, when they last
   logged — sorted with whoever needs a nudge first, each row opening that client's section. Read
   only, as the log is the client's own. A nav entry with a group and a `phone` flag (the phone
   bar is full at six, so it lives in the sidebar and on Today). Medium.
   ✅ **Shipped 2026-11-07** (`e8af927`, PR #10; migration `20261107000001` applied first). `/dashboard/nutrition` shows the trainer every client who tracks: a status
   ("Logged today", "Last logged yesterday", "Not logged in 5 days", "Never logged"), today
   against his targets when they have logged, the week as seven bars with days logged and days
   on target, and a "No targets" flag. The order: stopped logging for 3+ days (longest first),
   then never started, then fewest days logged this week. Each row opens that client's Nutrition
   section, where his targets are set. Nutrition sits in the sidebar's Main group; on a phone,
   Today carries a card for it that turns loud when someone has stopped logging (not for those
   who never started). In-person clients are left out and counted in a footnote. The days are
   added up in SQL (`nutrition_roster`, staff-only, SECURITY INVOKER): read as rows, a busy
   week of everyone's log passes PostgREST's 1000-row cap and is cut short without an error.
   Looking for the same pattern elsewhere found the Business report reading six months of
   bookings (and every future week of every series) as rows and counting them in the app. Fixed
   alongside, on a branch stacked on this one: `business_report` (20261107000002) counts months
   in SQL on the studio's calendar. It also fixes the report thinking next month had begun from
   8 PM Eastern on a month's last evening. A report that cannot load now says so in its own card
   instead of taking down the Business page, which holds his settings too. `verify:report`.
3. **O19 · A calendar of booked sessions, not just availability.** *Verified:* the only calendar
   is the client's slot picker (`month-calendar.tsx`); the trainer's Scheduling screen shows
   availability, and his sessions are a list — Today has the next two weeks, each client's page
   all of theirs. **Plan:** a week view (day view on a phone, month as an overview) of confirmed
   and requested sessions with the client's name, built on the same rows Today reads — weekly
   series are ordinary bookings, so nothing special. A tap opens the session; an empty slot
   offers "Book a client in" at that time. Studio time throughout. Medium; the biggest of the
   eight.
   ✅ **Shipped 2026-11-07** (`cac5349`, PR #9; no migration). Schedule
   now opens on the week (`/dashboard/schedule`); setup — locations, availability, packages — is
   one tap away at `/dashboard/scheduling`, under the same nav entry. Desktop: a Monday-to-Sunday
   grid of sessions (confirmed, requested, done, no-show) and time off, with overlaps side by side
   and a line at the current time; a session opens in a side panel with what can be done to it now
   (approve or decline a request; cancel before it starts; complete or no-show once it has), and
   an empty slot opens the booking form on that half hour. Phone: a day strip over that day's
   agenda, with the same actions inline. Every position is worked out on the server on the
   studio's clock (`lib/calendar.ts`) — a 7 PM session read on production's UTC clock would sit
   in tomorrow's column — and `verify:calendar` holds it under `TZ=UTC`, including the week the
   clocks go back (169 hours). **Not built:** the month overview; week-to-week links cover it
   until he asks.
4. **O20 · Reminder times he chooses.** *Verified:* there is no workout reminder at all. Check-in
   reminders go out from the daily cron at **08:00 UTC — 3 AM Eastern since the clocks went back, 4 AM
   in summer** — so
   "move them to the evening" is also a fix. **Plan:** (a) move the check-in reminder to the
   evening of its due day by default; (b) a per-studio time for each kind (check-ins, workouts),
   stored on `tenants.policies` and read on the studio's wall clock — an hourly sweep sending
   what is due that hour, the shape session reminders already use (`claim_due_session_reminders`);
   (c) a **workout reminder** for a workout scheduled today, at his time (5 AM by his ask). Note
   that session reminders deliberately never send between 9 PM and 8 AM; a 5 AM workout nudge is
   his call to make, but **ask Sunday** whether it should be per client (early risers only).
   Small for (a), medium for (b) and (c).
   ✅ **(a) shipped 2026-11-06** (`36c5162`, PR #8; migration `20261106000001` applied first): a pending check-in
   is reminded from **7 PM on its due day, on the studio's clock**, and the check-in cron runs
   hourly (creating check-ins is safe to repeat). Moving to the evening exposed a second bug: the
   cron worded the due day from the UTC server's calendar, and 7 PM Eastern in winter is midnight
   UTC, so today's check-in would have said "due yesterday" — now `dueDayText` reads the studio's
   calendar. The suite's reminder checks used the seed client and left a row per run (28 had piled
   up); they now run in two studios of their own whose zones put "now" at 8 PM and 10 AM.
   🔨 **(b) and (c) built 2026-11-07, not yet deployed** (branch `claude/o20-reminder-times`;
   migration `20261107000004`). Business → **Reminders**: the check-in reminder hour (7 PM until he
   changes it) and a **workout reminder** hour, off until he picks one. Both are whole hours on the
   studio's clock, stored on `tenants.policies` through a staff-only `set_reminder_times`. Saving
   them never re-asks the agreement, which doesn't quote them. The workout reminder goes on the
   day a workout is scheduled, to clients who haven't started it, once. It goes only within three
   hours of his hour: switching it on at 6 PM, or a cron outage, skips that day rather than
   sending a "morning" reminder in the evening. In-app and push, no email, a family member's to
   the guardian; a new hourly cron `/api/cron/workout-reminders`. **Studio-wide for now:**
   whether some clients should not get it is still his to answer (Sunday question 1), and a
   per-client switch is the follow-up if so. `verify:reminder-times` (27; five guards each broken
   once and seen to fail).
5. **O21 · Tell him when a client finishes a workout.** *Verified:* a finished workout is recorded
   (`workout_assignments.completed_at`) and shows on the client's page, but nothing notifies
   him — there is no notification type for it. **Plan:** `workout_completed` in-app and push,
   from the moment the client marks it done: who, which workout, how long. Never the weights or
   notes (lock screens). **Ask Sunday:** every workout, or a daily digest once the roster grows?
   Small.
   ✅ **Shipped 2026-11-06** (`36c5162`, PR #8; migration `20261106000002`, the `workout_completed`
   type): finishing a workout tells every active staff member once, in-app and by push, linking
   to the workout — "Sam finished Leg Day · 35 min · 3 sets", never a weight or the client's
   note. The finish is filtered on `status <> 'completed'`, so a second tap or a retry tells him
   nothing more and keeps the first note. The action's body is `lib/workout-finish.ts`, driven by
   `verify:workout-done` (19) as a real client with the trainer reading his own bell. No email;
   per workout until he answers the digest question.
6. **O22 · Edit, remove, and send a hidden package to one client.** *Verified:* a package can be
   created and archived/restored (`createPackage`, `setPackageActive`) and nothing else; a client
   can only buy what is visible to everyone. **Plan:** edit the name, description and credits;
   a new price becomes a new Stripe price (prices cannot be changed, and existing subscribers keep
   theirs); remove one that nobody has bought, archive the rest; and **"send to a client"** — a
   payment link to a Checkout for that package and that client only, so an archived or private
   package can be sold one-to-one without appearing in the shop. Load `stripe-best-practices`
   first. Medium.
   ✅ **Shipped 2026-11-07** (`a0d5356`, PR #12; migration `20261107000003` applied first). Each package on Scheduling setup now reads "In the shop" or "Hidden from
   the shop" and has **Edit** (name, description, sessions, price, interval, validity, unlocks
   programming), **Send to a client**, **Hide from shop / Show in shop**, and **Remove** —
   offered only while nobody has bought it; the database refuses otherwise. *What the plan got
   wrong:* there are no Stripe prices to replace — checkout builds the price from the package
   each time, an order snapshots its sessions and price, and a subscription renews from its own
   `sessions_per_cycle` at the price Stripe holds, so an edit reaches new purchases only and
   nothing in Stripe changes. *And "a payment link" became an offer inside the app:* the app's
   one Stripe call is `checkout.sessions.create`, on a key restricted to it, and a Payment Link
   could be paid by anyone holding it. Sending writes a `package_offers` row; the client (or a
   family member's guardian) is told in-app, by push and by email, and finds it first under Buy
   sessions, "Sent by your trainer", buyable even when hidden. The trainer sees it waiting under
   the package and can withdraw it; once bought it leaves both screens. `verify:packages` (37,
   as the real roles; six guards each broken once and seen to fail).
7. **O23 · Clear missed check-ins from the overdue screen.** *Verified:* missed check-ins stay on
   the trainer's Check-ins screen with no way to dismiss them. **Plan:** "Dismiss" on a missed
   check-in, and clear-all per client, kept as a status (`dismissed`) rather than a delete so the
   client's history stays true. **Ask Sunday:** should a dismissed one still count against
   compliance? Small.
   ✅ **Shipped 2026-11-06** (`36c5162`, PR #8; migration `20261106000003`): **Clear** on each
   Overdue row stamps that client's missed check-ins `dismissed_at`; they leave the Overdue tally
   and the client's to-do, and stay in Recent and the client's history, badged "Cleared". Nothing
   is deleted. A client cannot clear or un-clear their own — `check_ins_guard_client_update`
   pins the new column, and `verify:check-ins` goes red without that line. Today a cleared miss
   stops counting in Overdue, the only place misses are counted; if he wants them still counted,
   that is one filter. On the way: the suite had left 583 check-ins on the seed client, because
   deleting a form keeps its check-ins and the suite cleaned up by deleting forms.
8. **Editing an exercise's category after it is made** — **shipped 2026-10-25 as O16**
   (`af28706`): Library → Edit on the row, Edit on the exercise's own page, and the builder's
   exercise editor. Asked again, so either it is hard to find or his installed app is on an old
   version. **Sunday:** show him where it is, and have him close and reopen the installed app
   (the service worker updates on the next launch).

### His email, 2026-10-24 — two asks, queued at the front

He is using it day to day: "the people I have set up on it haven't had any issues and mentioned
that everything is very straightforward." Two asks came with it.

- **O16 · Edit every part of an exercise — the category above all.** *Verified in the code:* the
  library page can add an exercise and add or change its video, and nothing else; the exercise's own
  page shows its category without a way to change it. Name and category ARE editable — but only from
  inside a workout (the builder's "edit the exercise"), so an exercise that is in no workout can be
  re-filed only by deleting it and adding it again, exactly as he says. **Plan:** one edit form for
  every field — name, category, video, notes, muscles, archived — on the exercise's own page and on
  each library row, reusing the builder's. The duplicate check already in `updateExercise` (same name
  in the same category) stays; workouts and logged sets follow an exercise by id, so re-filing moves
  nothing else. Small.
  ✅ **Shipped 2026-10-25** (`af28706`, PR #2): one editor (`ExerciseEditForm` — name, category, video, notes with controlled fields, plus the muscle map) in the builder, on each library row ("Edit") and on the exercise's own page for staff; archiving stays its own button on the row; no migration. Walking it found two form bugs, fixed in the same merge: a refused save could leave a select (the category here, the mass-email audience, the invite role, ten forms in all) or the booking form's "Repeat weekly" showing a choice other than the one held, one Save from posting it (`Select`, `verify:form-reset`); and a client's session request on a phone outside Eastern time asked for the wrong end time (`addWallClockMinutes`).
- **O17 · Suggested demo videos for the exercises he has not filmed.** He will not film ~600 soon
  and asked for an AI integration to find and link relevant YouTube videos meanwhile. **Plan:**
  - Source: the YouTube Data API (`search.list`, embeddable videos only, strict safe search) — not a
    model's memory, which invents URLs. 100 quota units a search against a free 10,000 a day is
    about 100 exercises a day, so a week for 600, or a quota raise.
  - Choosing: short form demos first; channels he trusts if he names some. Optionally a small model
    (Haiku-class, through the AI Gateway) picks among the top five by title, channel and length —
    cents for the lot. That is O15's open question (which provider, who pays) in miniature.
  - **He approves each one** — accept, try another, skip, in bulk by category. Nothing is attached
    unseen: a wrong form demo teaches the wrong movement under his name.
  - His own video always wins: a suggestion fills a blank and gives way the moment he adds his.
  - Plays in the existing player (the youtube-nocookie allowlist and `EMBED_SANDBOX`, `lib/video.ts`).
  - Needs from Stalanic a YouTube Data API key in Vercel ([go-live 2.8](go-live-checklist.md)); from
    him, channels to prefer or avoid, and yes or no to the model.

**The order from here (2026-11-05):** the small fixes first — ✅ O20a (check-in reminders out of
3–4 AM), O21 (completion notices) and O23 (dismiss missed check-ins), all shipped 2026-11-06 → O19
the calendar (shipped 2026-11-07) → O18 the trainer's nutrition tab (shipped 2026-11-07) → O22 packages (shipped 2026-11-07) → O20b/c reminder times and workout
reminders, once he has answered Sunday's questions → O17 suggested videos, which also needs the
YouTube key (go-live 2.8) and his channel preferences → O9 periodization (waiting on his write-ups)
→ O3 the 500-exercise library (waiting on his review of the muscle-map proposal). O16 and nutrition
step 3 (the barcode scanner) shipped 2026-10-25/26.

*Was (2026-10-24):* O16 → O17 → nutrition step 3 (the barcode scanner, which needs a phone to
verify) → O9 periodization (waiting on his write-ups) → O3 the 500-exercise library (waiting on his
sign-off). The numbered list below is the plan of 2026-10-04 with its progress.

1. **Programs (O4), recurring workouts (O6) and selling them (O8) — one model.** A programme is
   weeks × days of existing workout templates (HubFit's "Calendar" programme). Assigning it with
   a start date writes ordinary dated `workout_assignments` — they already carry `scheduled_on`
   and `program_id` — so the player, offline logging, rest timer and PRs need nothing new, and a
   recurring workout is a programme that repeats. The same programme, published, is what he
   sells from a link ("challenges"), and its management moves from Business profile into the
   workouts area. *Today's `programs` table is the product (price, slug, Stripe price), and
   `program_templates` is an ordered list with no week or day, keyed on (programme, workout), so a workout can appear only once — and a calendar repeats the same workout every week. The schedule, and that key, are the new part.*
   **And decide copy vs reference first** ([competitor-ux-notes §8, directive 8](competitor-ux-notes.md)):
   an assignment reads its sets, reps and weight live from the template, so a programme cannot
   give week 3 different numbers from week 1 — the whole point of item 5. HubFit gives every
   programme day its own copy of the workout; the alternative is per-week overrides on a shared
   template.
   *2026-10-12:* the copy half of that decision is built — `copy_workout_template` makes a
   programme day its own workout in one transaction, callable by the service role for
   provisioning.
   ✅ **O4 and O6 built 2026-10-12, deployed 2026-10-14**: Workouts → Programs. A program is weeks
   × days of its own workout copies (repeat a week, add or remove weeks, edit any day with the
   ordinary builder); putting a client on it from a start date copies every day into their
   calendar as dated workouts, so the program and the library can never change a client's
   workouts afterwards, and one client's week can be adjusted alone ("Adjust for …" on any of
   their not-yet-started program workouts). In-person clients are
   refused, as for single workouts; stopping takes off only what was not started. The client's
   Workouts list became a calendar (today, the next two weeks, the rest folded away), because a
   date-sorted list put week 12 on top. 20261012000001, `verify:program-calendar` (85).
   ✅ **O8 built and deployed 2026-10-14**: "Sell this program" on the program page — price,
   link, description, a "what you get" checklist, then a deliberate on/off sale. "Put on sale"
   saves what is on screen and goes live in one step, so it can never sell an older price; and
   nothing empty is ever for sale — a program emptied while on sale shows "not available" and the
   buy action refuses it before Stripe (`program_buyable`). A purchase runs the same `assign_program` from the studio's today, marked
   bought, so an in-person buyer still sees it; a program that cannot be delivered stays "not
   delivered" in the sales list instead of looking fine. The storefront says how long it runs and
   lists the checklist; a buyer's My programs card shows the week they are in and their next
   workout. New programs are no longer created on the Business page, which keeps managing the
   older ones and points to Programs. 20261014000001, `verify:program-sale` (26, driving the real
   webhook code).
   *Walked on production 2026-10-14* (Anu LifeStyle): a program made, a library workout put on
   a day (the library list unchanged), sold at $5 in one tap and read signed out, emptied while
   on sale (the card warned; the page said "not available" and offered no Buy button), taken off
   sale (404) and deleted; the older 12 Week Shred still sells. Not yet seen on production: a
   client put on a program, and a real purchase of one — the webhook's `assign_program` as the
   service role, which `verify:program-sale` drives locally.
   Ask first: PDFs as well (meeting §5.1)?
2. **Recurring sessions (O5).** A weekly slot booked as a series through the trainer's
   `create_booking` path, one credit per session as now, stopping at an end date, a count, or
   when credits run out (his call, meeting §5.3) — and each occurrence still passes the
   double-book guard.
   ✅ **Built 2026-10-14, deployed 2026-10-15** (`fffb52d`): "Repeat weekly" on "+ Book a client in", on Today
   and on each client's page. §5.3 is answered by offering all three ends, "when their credits
   run out" first (his own words); and since a booking takes its credit when it is made, every
   series also stops where the credits do. Weeks stay at the same wall-clock time across the
   clock change; a week that clashes (their session, his, his time off) is skipped and named,
   and a number-of-sessions series carries on to get its number. The form previews the weeks;
   the client gets one notification and one email for the lot. A client's page now has a
   Sessions section: the series with Stop (cancels what is to come, returns those credits, tells
   the client), their sessions, and booking already set to them. Today shows the next two weeks
   and says how many are booked beyond. 20261014000002, `verify:booking-series` (34, as the real
   roles, crossing the November clock change; four mutations each turn it red).
   *Found on the way and shipped first (2026-10-14, `baa734a`):* every session the trainer
   booked had been stored four hours early on production since 2026-09-09 — the action read
   the typed time in Vercel's UTC. `studioTimeToIso`, `verify:studio-time`. Sessions booked
   before the fix need correcting in the database: [go-live-checklist 2.7](go-live-checklist.md).
   *Walked on production 2026-10-15* (Anu LifeStyle), without booking: the three endings and the
   preview (10 credits: "10 sessions, Tuesdays at 6:00 PM: Tue, Oct 27 – Tue, Dec 29"), and a
   client page's Sessions section. Not yet seen on production: a series booked and stopped —
   it spends a real client's credits and emails them — and the client's own view of a weekly
   session (the "Weekly" mark on their list).
3. **Nutrition, tracking only (O7).** The design is the [Nutrition Tracking Proposal's Phase 1](https://claude.ai/artifact/Le8W5SWvCPjGZcDfow1TVj)
   (USDA + Open Food Facts, barcode on the phone) **cut further on 2026-10-04**: no meal slots, no
   meal plans, no planner, no recipes. Coach sets per-client macro goals; the client's totals
   update as they log.
   ✅ **Step 1 built 2026-10-17** (not yet deployed): the backbone, with no outside data. The
   trainer sets each client's daily targets in grams on their page, starting from a suggestion
   worked out from their intake (Mifflin–St Jeor maintenance; protein 2 g/kg, fat 25%, the rest
   carbs), and sees their day, their week, adherence and when they last logged. The client gets a
   Nutrition tab: calories and macros left today, what they ate, a quick add off a label,
   one-tap recents, "copy yesterday", and the last seven days. Two defaults stand until he
   answers: it follows the workouts rule (not in-person clients), and there is one set of
   targets for every day (§5.4). 20261016000001, `verify:nutrition` (28, as the real roles; four
   mutations each turn it red).
   Walked locally as both roles: targets set from the suggestion and adjusted; food logged off a
   label, from macros alone, from Recent and by copying yesterday; an entry removed; a refused
   entry kept what was typed; going over said "over" in words. The walk fixed a suggestion
   quoting maintenance (2,175) beside its own grams' 2,180, a day's "Logged …" following the
   client to the next day, and calories without thousands separators.
   ✅ **Step 1 deployed 2026-10-17** (`bff9f2b`); not yet walked on production.
   ✅ **Step 2, food search, built and deployed 2026-10-17** (`cf6ac29`): the USDA's everyday foods —
   13,355 of them (5,431 survey foods named as eaten, 301 Foundation, 7,623 SR Legacy; identical
   names collapsed onto the friendliest), from FoodData Central's public-domain downloads, kept in
   the app so a search takes about 5 ms. A food is logged by its own portions ("1 banana, 126 g",
   "1 cup, mashed") or grams, and keeps which food it was. The ranking reads USDA's naming — the
   part before the first comma says what the food is — so "salmon" is "Fish, salmon", "white rice"
   is rice, "eggs" is egg rather than eggnog. 20261017000001 (the catalogue, search) and
   20261017000002 (the data, generated by `scripts/build-usda-foods.py`); `verify:nutrition` now 38.
   ✅ **Step 3, the barcode scanner — shipped 2026-10-26** (`79620a9`, PR #3; migration 20261025000003 applied first). "Scan
   barcode" beside search opens the rear camera with a viewfinder; Android Chrome reads with its
   own `BarcodeDetector`, the iPhone (which has none, installed or not) with ZXing's UPC/EAN reader,
   loaded only when the camera opens (~17 KB gzip). Typing the number is always offered. The
   number's check digit is tested before anything is asked; `GET /api/foods/barcode` reads a product
   scanned before from `foods` (`off:<code>`), or asks Open Food Facts and caches a usable answer
   with the service role — only through `mapOffProduct` (`lib/open-food-facts.ts`), the boundary:
   kJ converted, impossible calories or macros refused, names cleaned and cut to 200, a serving only
   when the label weighs it, a drink kept in ml. A found product opens the same portion chooser
   search uses (now `PortionChooser`) and logs with `source = 'off'`, credited "Product data: Open
   Food Facts" (ODbL). Scanned products also turn up in search, after the USDA's foods (rank 3).
   `verify:barcode` (67, pure, no network; five mutations each turn it red). Built in a cloud
   session with no camera and no route to Open Food Facts; verified locally before shipping —
   real lookups (Nutella, Coca-Cola, a UPC-A and a UPC-E code, an unknown one) and a client walk
   by typed barcode. The walk found three things, fixed in the same merge: the portion chooser's
   select needed `Select`; a company brand ("COCA-COLA SERVICES SA/NV") was put in front of a name
   that already said it; and a drink with no serving size read in grams (now `foods.unit`). The
   same migration (20261025000003) made search rank a word that ends a word before one that starts
   one before one buried inside, so "cola" no longer opens with "Chocolate dip". A real camera read
   on an iPhone and an Android phone is still unproven — go-live checklist §3.5.
4. ✅ **A grouped sidebar on desktop (O11) and a trainer to-do list (O12)** — *built and deployed
   2026-10-12, brought forward because O10 needed a place in the nav.* `lib/nav.ts` is one list per role,
   rendered as the phone bar (six, order unchanged) and as a Main/Manage sidebar under the business
   name (`verify:nav`). Tasks: a line of text, an optional due date and an optional client from the
   roster; staff-only in the database; late ones in red; the due count on the sidebar and on Today
   (20261011000003, `verify:tasks`).
5. **Periodization (O9).** Rules first — +5% load or +1 rep a week, double progression — applied
   across a programme's weeks and previewed before saving, so it is deterministic, free to run and
   checkable. His own write-ups of each model come first; free-form "do this as triphasic" is the
   AI part, in Phase 5. HubFit's "Periodise Planner" turned out to be a hand-typed grid of weeks ×
   exercises (2026-10-11), so a pre-filled version of that grid is the edge, not a catch-up.
6. **His 500-exercise library as the starter library for new workspaces (O3).** Received
   2026-10-07 as [exercise-library-v2.json](exercise-library-v2.json), with our first-pass
   categories (55 flagged for him). The real work is muscle maps for ~400 exercises we have never
   mapped: carry over his reviewed maps where an exercise already exists under a new name, propose
   the rest, and let him correct them in the app (he can since 2026-09-17). It replaces the seed
   only for NEW workspaces — his own is his, and he is filling it by hand. Decide first whether
   the old exercises his list leaves out stay (meeting §5.7).
   **Muscle-map proposal drafted 2026-10-26, awaiting his review, not seeded:**
   [exercise-library-v2-muscles.json](exercise-library-v2-muscles.json) maps all 499 — 89 carried
   unchanged from his reviewed maps (the round-2 end state of `_exercise_seed_muscles()`; his
   later in-app edits on production are not visible to us), 373 proposed with confidence, 37
   proposed for him to check, so 42 questions in all (5 ask whether a carried pair is the right
   match). His sheet is [exercise-library-v2-muscle-review.md](exercise-library-v2-muscle-review.md);
   `verify:library-v2` holds the JSON to `MUSCLES`, his maps and the sheet. 13 of his reviewed
   exercises have no counterpart in v2 (listed in the JSON and on his sheet) — the §5.7 question.
7. Multi-tenant GA: self-serve trainer onboarding, per-tenant Stripe Connect, tenant subscription billing ($39–49/mo flat benchmark; branded-PWA tier $79–99/mo), tenant admin
8. Whatever the first month of real usage demands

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
