# Product Roadmap — Hybrid Trainer Platform

**Version 1.0 — 2026-07-06** · Working title: *Untapped Potential* (app name TBD — see [PRD §6](PRD.md))

This is the north-star roadmap: what we're building, in what order, and why each piece wins. It ties together the [client meeting](../CLAUDE.md), the [market research](market-research.md), the [UX teardown](competitor-ux-notes.md) of My PT Hub/Vagaro, and the live account walkthroughs. It is the strategic layer; [build-phases.md](build-phases.md) is the tactical engineering companion (same phase numbering, with per-phase exit criteria). Scope authority remains [PRD.md](PRD.md).

---

## 1. North star

**Build the hybrid personal trainer's own platform** — one branded, installable app that runs both sides of a modern training business: in-person session scheduling with package credits, and online coaching with programmed workouts and accountability check-ins. Owned outright, not rented from a SaaS vendor.

The market research proved this intersection is unserved. Coaching platforms (Trainerize, TrueCoach, Everfit, My PT Hub, PT Distinction) have weak-to-no appointment booking; schedulers (Acuity, Square, Vagaro) have zero coaching features. A trainer running both sides today pays for 2–3 tools ($90–216/mo), gives clients 2–3 logins, and *still* can't get approval-gated booking, per-location links, or automated credit forfeiture. We deliver that combination in a single owned PWA.

**Who we're building for first:** Terrence — trains in Frederick, MD and Vienna, VA; in-person now, scaling into $500–2,000/mo online/hybrid packages. Everything below is validated against his real workflow. The architecture is multi-tenant from day one so the same platform can later serve other trainers under their own branding.

### The five wedges (a combination no competitor offers)

1. **Approval-gated client booking** — clients request, the trainer approves. Absent from all six researched platforms.
2. **Fully automated session-credit lifecycle** — buy → deduct on booking → refund on timely cancel → forfeit on late-cancel/no-show. Every competitor leaves at least one step manual.
3. **Multi-location booking links inside a coaching app** — a Maryland calendar and a Virginia calendar, each with its own shareable link. Scheduler-only territory today.
4. **Real mass email to grouped client lists** — the sub-$100 coaching tier only does in-app push.
5. **PWA delivery** — installable, offline-tolerant, owned. Branded native apps rent for $99–275/mo across competitors; ours has no per-month platform rent and no app-store gatekeeping.

---

## 2. What trainers actually need (jobs-to-be-done → our answer)

The roadmap is organized around the real jobs a trainer does, each grounded in the meeting and the research. This is the demand we're building against.

| The trainer's job | The pain today | What we deliver | Phase |
|---|---|---|---|
| **Manage clients** | Client data scattered across Acuity, spreadsheets, texts | One client record: profile, goals, injuries, packages, programs, check-ins, history | 0–1 |
| **Schedule sessions** | Acuity killed its client app (Feb 2026) — clients can't see appointments or sessions left; no approval control | Client-visible calendar, request→approve flow, per-location links, block-outs, Google Calendar feed | 1 |
| **Get paid & track packages** | Manual spreadsheet credit tallies; Square bolted to Acuity; loses one, loses both | Stripe packages + subscriptions, automated credit ledger, sessions-remaining always visible | 1 |
| **Deliver workouts** | My PT Hub's 8,000-exercise library can't be hidden; supersets can't reorder | Curated 127-exercise library, superset pairings that reorder, one video link each | 2 |
| **Track progress** | No structured way to see actuals vs prescribed, or trend weight/photos | Actuals logging per set, progress history, check-in metrics feeding one timeline | 2 |
| **Drive accountability** *(his #1)* | Between sessions, clients drift; it's all on him | Recurring check-ins (food/activity/photos/notes both ways), reminders, overdue triage | 2 |
| **Communicate** | No way to email "all Maryland clients" at once | Tag/group clients, one-click mass email (free), transactional SMS/push | 3 |
| **Sell & acquire** | No place to sell $10–50 programs; growth is all DMs | Paywalled program sales, public booking pages, TikTok-funnel-ready links | 3 |
| **Retain clients** | Retention is manual effort and memory | Accountability engine, streaks, renewal radar, progress a client can see | 2–3 |
| **Scale the business** | In-person hours cap income; online is where the money is | Async online coaching leverage, automation, later multi-tenant SaaS | 2–4 |

---

## 3. Product principles

These are the tenets that make us better, not just cheaper. Every design and build decision defers to them.

1. **Client-facing visibility is first-class.** The thing Acuity's shutdown broke — a client seeing her appointments and sessions-remaining on her phone — is our home screen. We optimize the client experience first; the trainer side can stay lean.
2. **Reliability is a feature.** The category's worst reviews are lost workout logs and mid-session crashes. Our workout logging is offline-tolerant and **never loses a set**.
3. **One credit currency.** My PT Hub confusingly runs parallel "Sessions" and "Credits" balances. We have exactly one ledger with typed transactions — no ambiguity about what pays for what.
4. **Curated, not bloated.** Seed only his 127 exercises. No unhideable stock library, ever. Less is the feature.
5. **Owned and branded.** Dark theme matching his site, zero vendor chrome, no "Upgrade Now" upsells, never label a client "Customer." His business, his brand, his data.
6. **No busywork, no lock-in.** Automate the credit lifecycle so he never touches a spreadsheet. When multi-tenant arrives: flat pricing, no add-on sprawl, no payment skim, own-Stripe.
7. **Design for the phone in the gym.** PWA, mobile-first, big tap targets, one-exercise-at-a-time logging, installable to the home screen.

---

## 4. Core feature set

The full capability map, by domain. Priority tiers: **P0** = MVP core, **P1** = fast-follow after MVP, **P2** = post-launch. Each notes how we beat the competition.

### 4.1 Client management & onboarding (P0)
- Invite-driven or self-signup from a booking/program link (invitation flow already built).
- Profile: name, phone, email, gender, age, height, weight, goals, limitations/injury history, training frequency, client type (in-person / virtual / hybrid). No address or preferred-times (his explicit call).
- One unified client record surfacing packages, credits, programs, check-ins, and progress in one place.
- **Edge over competitors:** a single record spanning scheduling *and* coaching — neither the schedulers nor the coaching apps have both.

### 4.2 Scheduling & booking (P0)
- Multiple **location calendars** (Frederick / Virginia), each with its own shareable booking link and independent availability.
- **Request → trainer approval** flow (approve/decline with note); trainer-created bookings skip approval. Block-out times; real-time availability; min-notice and cancellation-cutoff policies.
- Client sees upcoming + past appointments and **sessions remaining**.
- **Google Calendar** visibility via a per-trainer iCal feed (Acuity-style); two-way API sync is P2.
- **Edge:** approval-gated booking + multi-location links exist in no competitor coaching app.

### 4.3 Packages, credits & payments (P0)
- Package products (N sessions for $X) via Stripe Checkout; recurring **subscriptions** with auto-billing.
- **Credit ledger** with a full state machine: purchase → deduct on booking → restore on timely cancel → forfeit on late-cancel/no-show (trainer override), with configurable policy window and manual adjustments (comps, legacy imports).
- Balance always visible: a **sessions-remaining ring** on the client home and inside the booking flow.
- Legacy Acuity balances importable at launch.
- **Edge:** the industry's first fully-automated credit lifecycle; Everfit's ledger design + Trainerize's cancellation logic, wired to client-initiated booking that neither supports.

### 4.4 Workout programming & delivery (P0)
- **Curated exercise library** seeded from his 127-exercise list (6 categories); each exercise carries name, category/muscle group, equipment, one **YouTube video link** (auto-suggest + manual paste), and cues. "Create/Custom" for additions; recently/frequently-used accelerators.
- **Workout builder**: prescribed sets × reps × weight, with **rep ranges** (min/max) and a **per-exercise metric template** (strength = weight/reps/rest; cardio = time/incline/speed; isometric = work-time; bodyweight = reps). **Supersets as reorderable A1/A2 groups** — beating My PT Hub, which groups by checkbox but can't reorder.
- **Client workout player** (designed better than any competitor's): one-exercise-at-a-time, prescribed values pre-filled to edit into **actuals** per set, last-session performance inline, inline video, rest timer, superset navigation, and **offline-queued logging** that never loses a set.
- **Exercise detail** (added 2026-08-10 from demo feedback, modelled on Hevy): tapping any exercise opens Summary / History / How to — a **muscle-map diagram** instead of a mandatory video (his explicit ask), a progress chart with five metric toggles (heaviest weight, one-rep max, best-set/session volume, total reps), and **PR badges**. Drawn from muscle data on each exercise, so one SVG covers the whole library.
- **Rest timer** (2026-08-11): the rest the trainer prescribes now counts itself down on the client's phone when a set is checked off, with skip and +15s.
- **Edge:** TrueCoach's loved builder ergonomics + a curated library + reorderable supersets + reliable offline logging — no single competitor has all four.

### 4.5 Progress tracking & check-ins — the accountability engine (P0, his #1)
- Trainer-defined **check-in forms** (text, number, scale, yes/no, photo), recurring schedules, no question cap.
- A check-in is a first-class object with a **two-way timeline**: submission + photos + trainer reply + notes.
- **Reminders** (push + email) for check-ins, weigh-ins, and tasks; missed ones flagged.
- Trainer **Inbox / Overdue** triage queues; compliance/streak indicators.
- Progress history (weight, photos, measurements) accumulates on the client profile — charts open straight to data, never a "pick a report type" gate.
- **Training load** (added 2026-08-11): a **training-balance** view of sets per muscle group over 30 days, and a **12-week consistency heatmap** with streaks, on both the trainer's client page and the client's own Workouts tab; plus session duration. Computed from logged sets crossed with each exercise's muscles — no extra input from anyone.
- **Edge:** beats Trainerize's 10-question/no-photo cap; surfaces the accountability triage My PT Hub buried. The muscle-balance view is the sharpest of these — it turns "42 sets of quads, 6 of hamstrings" into a programming decision, and **no competitor in the sub-$100 tier surfaces it to the coach at all**.

### 4.6 Communication (P1) — ✅ **shipped 2026-08-15/16**
- **Mass email** to tag/group-segmented lists ("all Maryland clients") over **Resend** — a genuine differentiator in the sub-$100 tier.
  - *Corrected 2026-08-16:* this said "over SendGrid. Template manager already built." Neither was true — email has been Resend since Phase 0, and the only template manager is the **workout** builder. The composer was built from scratch.
  - Shipped: staff-only `tags` + per-client chips; a composer that states the audience in numbers above an irreversible send; one message per recipient (never a shared To/BCC — a coaching list is people who know each other); batched through Resend's batch endpoint to survive the rate limit; opt-outs and inbox-less dependents skipped and reported separately.
  - **Unsubscribe works without a login**, which is what makes bulk email lawful to send: a 64-char per-tenant token in the link is the only credential. No trainer can undo an opt-out — the tables have no write policy for anyone.
- Transactional SMS (Twilio) for booking approvals/reminders; in-app + push notifications for requests, approvals, check-in nudges.
- **Edge:** real segmented email where competitors only do in-app broadcast.

### 4.7 Program & content sales (P1) — ✅ **shipped 2026-08-16, proven with a real payment**
- One-off "cookie-cutter" programs behind a Stripe paywall: public product page → Checkout → auto-provisioned account + program. Draft by default; publishing is its own deliberate act.
  - `/p/<tenant>/<program>` is the app's **first anon-readable surface**. Drafts, wrong slugs and unknown tenants all 404 identically, so the URL space can't be probed.
  - The buyer's email comes from Stripe, which collects but does not verify it — so possession is never assumed. The sign-in link goes to that inbox and is never returned to the payer's screen. Provisioning is idempotent on the Stripe session id, so a retry cannot create a second account.
  - **Repairs for a mistyped checkout email** (built after the first real purchase went to the wrong address): remove access — which deletes the login, killing any link already sent, plus the membership and empty profile — and re-send to a corrected address.
- **Edge:** self-serve public checkout for digital products, feeding the same payment history — a gap in TrueCoach and PT Distinction.

### 4.8 Trainer dashboard & business ops (P0→P1)
- Today's schedule, booking-request inbox, check-in compliance, and a **"running low" radar** (clients at ≤2 credits or packages expiring in 7/14 days → one-tap renewal nudge).
- Basic revenue/session reporting (P1) — ✅ **shipped 2026-08-15.** Collected, sessions delivered and credits owed by month, on the Business screen. Paid orders only, and sessions count *completed* bookings only — anything confirmed-but-past-and-unmarked is surfaced separately rather than inflating delivered work.
- **Edge:** the renewal radar turns retention from memory into a worklist.

### 4.9 Nutrition (P2)
- Meal plans with food-database macro auto-lookup (USDA FoodData Central or Nutritionix), targets on the profile, food logging folded into check-ins. Deprioritized in the meeting but present in his written top desires — revisit at each sync.

### 4.10 Multi-tenant / white-label platform (P2)
- Self-serve trainer onboarding, per-tenant Stripe Connect, tenant subscription billing, tenant admin. The SaaS play (see §8.4).

### 4.11 AI assistant — "Coach Copilot" (P2, planned/deferred)
- Natural-language assistant over the app for **both** audiences on one shared tool registry: a client assistant (book / log / check-in by text or voice) and a trainer copilot (draft check-in replies, compliance summaries, assign/schedule). Reuses the existing RLS-guarded server actions as typed tools — zero new business logic — with **confirmation-gated writes** (model proposes, human confirms) and **zero-data-retention** model access. Reviewed + approved 2026-07-20, deferred to post-MVP. Full design: [designs/ai-assistant.md](designs/ai-assistant.md).
- **Edge:** no sub-$100 coaching tool has a natural-language agent that actually *does* the booking/logging/replying; and the tool-registry design is **MCP-ready**, so external agents can drive the business.

---

## 5. Phased development plan

Timeline assumes the part-time build cadence (~$300/mo engagement, ~$4–5K total incl. maintenance). MVP target 2–3 months; production rollout during his slow season (mid-August 2026 onward). Client sync every ~2 weeks. Each phase names the **business capability** it unlocks, not just the features.

### Phase 0 — Foundation & re-platform · ~2 weeks
**Goal:** re-platform to Vercel/Supabase/Next.js and do the multi-tenant surgery once, before wiring any feature.
- Next.js (App Router, TS) app in `web/`; Supabase Postgres schema (`tenants`, `profiles`, `tenant_members`, `invitations`) with `tenant_id` + RLS policies; Supabase Auth + the invite flow (Resend + Vercel Cron); branding (dark theme).
- PWA shell (Serwist manifest, service worker, install, IndexedDB offline write-queue foundation).
- Stripe wiring (test mode) + verified webhook route; onboarding profile fields.
**Business capability unlocked:** none client-facing yet — but every later phase is cheaper and the multi-tenant future is free. **Exit:** trainer signup + client invite/accept work under RLS tenant isolation; PWA installs; Stripe test event verifies; Vercel preview deploys.

### Phase 1 — Scheduling + credits engine · ~3–4 weeks → *replaces Acuity + Square*
**Goal:** fix the live pain for the in-person clients he has today, and build the Stripe plumbing every later phase reuses.
- Location calendars + shareable links; request→approve booking; credit ledger + state machine; packages + subscriptions via Stripe; client portal (appointments, sessions-remaining, request UI); trainer calendar + request inbox; Google Calendar feed; legacy credit import.
**Business capability unlocked:** automated recurring revenue; end of spreadsheet credit-tracking; clients can self-serve their schedule and balance. **Retention lever:** sessions-remaining visibility + renewal radar. **Exit:** a real client buys a package, books, cancels (credit restored), no-shows (forfeited) — all without the trainer touching a spreadsheet; he cancels Acuity + Square.

### Phase 2 — Coaching core · ~3–4 weeks → *replaces My PT Hub; his #1 & #2 wants* → **≈ MVP**
**Goal:** the online-coaching engine that unlocks $500–2,000/mo packages.
- Exercise library (127-seed import + YouTube linking); workout builder (metric templates, rep ranges, reorderable supersets); client **workout player** (offline actuals logging, pre-filled prescriptions, inline video, rest timer); check-in forms + two-way timeline + reminders + Inbox/Overdue; progress history.
**Business capability unlocked:** he can sell and deliver full online/hybrid coaching. **Retention lever:** the accountability engine — the core reason clients stay and get results. **Exit:** a full online loop — assign program → client logs actuals (incl. offline) → checks in with photo → trainer replies — end-to-end on the PWA.

**MVP = Phases 0–2, ~8–10 weeks, landing September–early October 2026** — inside the 2–3-month expectation, launched in slow season.

### Phase 3 — Growth features · ~2–3 weeks — ✅ **shipped 2026-08-15/16**
**Goal:** acquisition and communication leverage.
- Client tags/groups + mass email composer; one-off program sales (public page → Checkout → auto-provision); basic revenue/session reporting. **Delivered in two days rather than 2–3 weeks**, on top of the Phase 0–2 foundation.
- Also delivered, because building the above surfaced them as real gaps: fixing a sale sent to the wrong inbox, and **removing a client from the roster** — which the app previously could not do at all.
- **Not** delivered: transactional notification polish (session reminders, check-in nudges) — carried to Phase 4.
**Business capability unlocked:** a public acquisition funnel (program sales + booking links for his TikTok audience) and one-to-many client communication.
**Exit criterion met and then some.** A group email sends to a tag in one action, and a
programme sold to a stranger provisions an account, emails a working sign-in link, and hands
over playable workouts — all without the trainer touching anything. Verified on production with
a real Stripe payment and a real inbox, end to end.

Driving that real purchase found three faults no suite could have caught, each only reachable
by actually buying something and opening the email:
1. the welcome link pointed past `/auth/callback`, so a valid account reported "that email
   doesn't have an account";
2. `program_purchases` was staff-only in RLS, so a buyer could not see what they had bought;
3. a programme had no contents, so £49 bought a paragraph.
All three are fixed and re-verified. The lesson is the one this project keeps relearning: the
suites prove boundaries, not reachability.

**Still open:** the welcome email sends from the shared `onboarding@resend.dev`, which
rate-limits and is spam-prone — go-live §2.3 (Resend custom sending domain) is what makes it
dependable for real customers.

### Phase 4 — Scale · post-launch
**Goal:** deepen the product and open the SaaS opportunity.
- Nutrition + macro lookup; **multi-tenant GA** (self-serve onboarding, Stripe Connect, tenant billing, admin); two-way Google Calendar sync; advanced analytics.
**Business capability unlocked:** recurring revenue from *other* trainers — the platform becomes an asset, not just a tool (see §8.4).

### Phase 5 — AI assistant ("Coach Copilot") · post-launch → *future-proofing*
**Goal:** a natural-language assistant that acts on the app, for both clients and the trainer, without re-implementing any business logic.
- Reviewed + approved 2026-07-20; **deferred to post-MVP** (a differentiator, not an MVP blocker; sequenced after Phases 0–2, independent of Phase 3/4). Wraps the existing RLS-guarded server actions as typed tools; **confirmation-gated writes** (the model proposes, the human confirms the exact effect + credit cost); **zero-data-retention** model access via Vercel AI Gateway. Client assistant (book / log / check-in by text or voice) + trainer copilot (draft check-in replies, compliance summaries, assign/schedule). Full design: [designs/ai-assistant.md](designs/ai-assistant.md).
**Business capability unlocked:** the operational load of a solo trainer drops (draft replies, progress synthesis, at-risk triage) so one person serves more clients at the same quality; and the app becomes AI-native, defensible, and MCP-ready (external agents can drive the business).

---

## 6. User experience blueprint

The UX is drawn directly from the [18 design directives](competitor-ux-notes.md) — copy what My PT Hub does well, fix what it does badly, avoid vendor bloat.

### Client PWA — five destinations, today-first
- **Home:** never empty. Today's Workout, due Check-In, Next Session, and the **sessions-remaining ring**. When nothing's due, a next-action prompt ("Request your next session — 4 credits left"), never a bare empty state.
- **Workouts:** clean list with real completion state and a "New" badge; opening one launches the **player** — one exercise at a time, prescribed values pre-filled as editable actuals, deviation shown green/red, inline video, rest timer, bracketed A1/A2 superset navigation, offline-safe.
- **Check-Ins:** Pending vs History; pill-toggle and photo inputs; charts open straight to data.
- **Book:** agenda list + "Request a session" + credit ring; location picker filters availability; requests go to the approval queue.
- **Account:** profile, packages/credits, messages, settings, installable-app prompt.
- **Style:** one coherent **dark theme** matching his brand; single high-contrast primary CTA per screen; US date + imperial units; zero vendor chrome.

### Trainer portal — six-item nav, lean by design
- **Dashboard:** today's schedule, booking-request inbox, check-in compliance, and the running-low renewal radar.
- **Clients / Workouts / Calendar / Check-Ins / Packages** — the six that matter. Exercises live inside the workout builder, not as separate nav. No Programs module in v1 (his own usage proved it unnecessary).
- Builders show a **live phone-frame preview** of what the client will see.
- Trainer-side can stay simple: he's happy keeping his Google Sheet for *planning*; the product must nail client-side *delivery and logging*.

### Signature flows to get right
1. **Book → approve → credit deducts** (the wedge): request notification → one-tap approve/decline → ledger updates → client sees it.
2. **Assign → log → check-in → reply** (the retention loop): the full online-coaching cycle, offline-tolerant.
3. **Buy package → credits appear → book against them** (the money loop): Stripe Checkout → ledger batch → visible balance.

---

## 7. Technical priorities

**Stack (chosen 2026-07-07, Phase 0):** Next.js (App Router, TypeScript) PWA + serverless API, Supabase (Postgres + Auth + Storage + Row-Level Security + Realtime), Drizzle (typed queries), Stripe, Resend (email), all deployed on **Vercel**. This replaces the original Firebase/Vite/Express prototype — the relational, transactional domain (credit ledger, bookings, packages) fits Postgres far better than Firestore, and Vercel is the client's chosen platform. Priorities in order:

1. **Multi-tenancy from day one.** Every domain table carries `tenant_id`; **RLS policies** enforce isolation (the Postgres analog of Firestore rules); v1 runs one active tenant. Established in Phase 0 so the SaaS future is free.
2. **Offline-tolerant workout logging.** The "never lose a set" principle: optimistic UI + a local IndexedDB write-queue that drains to Postgres on reconnect. Foundation shipped in Phase 0 (`web/src/lib/offline-queue.ts`); wired to logging in Phase 2.
3. **Flexible exercise/prescription schema.** Per-exercise **metric templates** (not a fixed sets×reps×weight everywhere) and prescriptions supporting fixed reps *or* rep ranges — a direct finding from the live walkthrough.
4. **One credit ledger.** Typed transactions `{purchased, gifted, deducted, restored, forfeited, expired, adjusted}`, full audit trail. (*Revised 2026-08-22:* "batch expiry, deduct-soonest-first" was never built and is now deliberately not the design — expiry is one deadline per client. See `docs/data-model.md`.) A Postgres transaction makes credit-deduct atomic with booking — the core reason for the relational move. Subscriptions grant a batch each cycle through the same code path.
5. **Payments.** Stripe Checkout + subscriptions now; Stripe **Connect** at multi-tenant. A verified webhook route (`web/src/app/api/webhooks/stripe/`) is the source of truth for payment/credit state.
6. **Notifications.** Push (PWA) + email (Resend) + transactional SMS (Twilio, rebuilt stateless), on one reminder engine shared by check-ins, weigh-ins, tasks, and bookings.
7. **Data-sensitive by design.** Health data (weight, photos, injury history) drives strict per-tenant, per-role **RLS** and considered retention/consent — flag privacy early.
8. **Performance.** Server Components + React Query where needed, route-level code splitting, indexed queries, edge caching. The PWA must feel instant on a phone.

Data model (detailed in [data-model.md](data-model.md)): Phase 0 ships `tenants`, `profiles`, `tenant_members`, `invitations` with RLS. Later phases add `packages`, `credit_ledger`, `bookings`/`booking_requests`, `exercises`, `programs`, `workouts`, `workout_logs`, `check_in_forms`, `check_ins`, `products` — each applying the same `tenant_id` + RLS pattern.

---

## 8. Business capabilities & growth

### 8.1 Revenue & payments
Packages, recurring subscriptions, and one-off program sales through Stripe, with the automated credit ledger removing the manual reconciliation that eats his time today. When multi-tenant: **own-Stripe, no payment skim** — TrueCoach's 5% and Everfit's markup are loudly resented and a stated selling point to undercut.

### 8.2 Retention (the product's job, not the trainer's)
Retention is engineered into the product so it doesn't depend on his memory or effort:
- **Accountability engine** — recurring check-ins keep clients engaged between sessions (his #1, and the reason online clients get results and stay).
- **Sessions-remaining visibility** — the feature Acuity's shutdown removed; keeps clients aware and re-purchasing.
- **Streaks & compliance** — visible progress motivates continuation.
- **Renewal radar** — the trainer gets a worklist of clients running low, turning churn-prevention into one tap.
- **Progress history** — a client who can *see* her weight trend and PRs is a client who renews.
- **Milestone auto-messages** (pre-enabled, humane send windows) — celebrate 1st/5th/10th/25th logged workout.

### 8.3 Acquisition & scale
- **Online-coaching leverage** — async delivery + check-ins let him serve many more clients than in-person hours allow; this is where the $10K/mo online-coach economics live.
- **Public funnel** — paywalled program sales and shareable per-location booking links, ready for the TikTok audience he plans to build (his stated first-client channel).
- **Automation** — the credit lifecycle, reminders, and milestone messages run without him.

### 8.4 The multi-tenant SaaS opportunity
Architected in from day one, switched on in Phase 4. The platform he owns becomes an asset he can rent to other trainers under their own branding. Market-validated pricing (see [market research §7](market-research.md)):
- **$39–49/mo flat, unlimited clients**, deliberately anti-add-on (add-on sprawl and per-client tier jumps are the top documented churn drivers across competitors).
- A **branded-PWA tier at $79–99/mo** undercuts the cheapest true white-label (Kahunas $99) while shipping in days, not the 4–6 weeks an app-store white-label needs.
- **No payment skim** as a headline differentiator.

---

## 9. Success metrics

| Phase | What "working" looks like |
|---|---|
| 0 | PWA installs on a phone; test charge succeeds; existing features work tenant-scoped |
| 1 | Zero "how many sessions do I have left?" texts; he cancels Acuity + Square; no double-bookings; credit lifecycle fully automated |
| 2 | A client completes assign→log→check-in→reply unassisted; a set is never lost, even offline in a gym basement; he cancels My PT Hub |
| 3 | He emails a location group in one action; a program sells and auto-provisions without him |
| 4 | A second trainer onboards under their own branding and pays a subscription |

North-star outcome: he runs his entire business — in-person *and* online — on one owned app, and cancels every third-party subscription.

---

## 10. Risks & open decisions

| Risk / open item | Handling |
|---|---|
| Multi-tenant complexity delays visible progress | Phase 0 strictly time-boxed to 2 weeks; single-tenant shortcuts allowed where cheap to lift later, as long as data is scoped |
| Offline logging is genuinely hard | Scope = queued writes + optimistic UI for workout logs only, not a full offline app |
| Busy season limits his feedback (through ~mid-Aug) | Phases 0–1 need little client input; batch questions for biweekly syncs; demo Phase 1 when slow season starts |
| The mobile workout player he praised was never captured | We design our own, better one (§4.4, §6); a 30-sec phone screen-record from him would still help — sole open UX item |
| Naming / branding pending | Working title "Untapped Potential"; need logo, colors, app name, subdomain, DNS (PRD §6) |
| Nutrition priority ambiguous | Meeting said "later," written notes list it among top desires — confirm at next sync |
| Stripe activation & seed data | Activate his dormant Stripe; confirm package prices ($1,500/10, $1,800/12, $600/4…) and cancellation window |

Full open-question list lives in [PRD §6](PRD.md); design questions in [UX notes §7](competitor-ux-notes.md).

---

## 11. Timeline at a glance

| Phase | Focus | Duration | Lands | Replaces | Business unlock |
|---|---|---|---|---|---|
| 0 | Foundation | ~2 wk | Jul–Aug 2026 | — | Multi-tenant base, PWA, Stripe |
| 1 | Scheduling + credits | ~3–4 wk | Aug–Sep 2026 | Acuity + Square | Automated recurring revenue |
| 2 | Coaching core | ~3–4 wk | Sep–early Oct 2026 | My PT Hub | Online/hybrid coaching (**MVP**) |
| 3 | Growth | ~2–3 wk | Oct 2026 | — | Acquisition funnel + mass comms |
| 4 | Scale | post-launch | late 2026+ | — | Nutrition + multi-tenant SaaS |
| 5 | AI assistant (Coach Copilot) | post-launch | 2026+ (deferred) | — | Natural-language actions; AI-native, MCP-ready |

**MVP (Phases 0–2): ~8–10 weeks, live in his slow season.** Everything the meeting asked for ships by Phase 3; the SaaS upside is Phase 4; the AI assistant (Phase 5) is a reviewed-and-approved post-MVP bet.
