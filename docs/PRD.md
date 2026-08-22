# Product Requirements Document — Hybrid Trainer Platform

**Version 2.0 — 2026-07-03**
Supersedes the original prototype scope. Sources: client meeting 2026-07-03 (transcript), [market-research.md](market-research.md), existing prototype audit. Companion roadmap: [build-phases.md](build-phases.md).

---

## 1. Vision

**The hybrid trainer's own platform.** One branded app where a personal trainer runs both sides of his business — in-person session scheduling with package credits, and online coaching with workouts and check-ins — delivered as an installable PWA on his own domain, owned outright rather than rented.

Market research confirms this intersection is unserved: coaching platforms (Trainerize, TrueCoach, Everfit, My PT Hub, PT Distinction) have weak-to-no appointment booking; schedulers (Acuity, Square) have zero coaching features. Replicating our feature list via SaaS costs $90–216/mo across 2–3 tools (the closest stack rides on Square Appointments for booking) — three separate logins for clients, no shared brand, and still no automated credit forfeiture.

### Positioning wedges (a combination nobody in the market offers)
1. **Approval-gated client booking** — absent from all six researched platforms (only Square Appointments and manual Acuity hacks offer it, with zero coaching features attached)
2. **Fully automated session-credit lifecycle** — buy → deduct on booking → refund on timely cancel → forfeit on late cancel/no-show; every competitor leaves at least one step manual
3. **Multi-location booking links inside a coaching app** — scheduler-only territory today
4. **Real mass email to grouped lists** — the sub-$100 coaching tier otherwise does in-app push only; PT Distinction's group blasts are the lone partial exception
5. **PWA delivery** — nonexistent in this market; true white-label native apps rent for $99–275/mo (semi-branded options run $59.90/mo bundled, or $95–169 one-time)

## 2. Users

| Persona | Description | Portal |
|---|---|---|
| **Trainer (owner)** | Solo PT operating in Frederick, MD and Vienna/N. VA; in-person now, expanding to online/hybrid coaching sold as $500–2,000/mo packages | Trainer portal (existing layout) |
| **In-person client** | Books sessions from a package; needs visibility: upcoming appointments + sessions remaining (the feature Acuity's app shutdown took away) | Client portal / PWA |
| **Online/hybrid client** | Receives programmed workouts, logs actuals, submits check-ins between sessions | Client portal / PWA |
| **Tenant trainer (future)** | Other trainers using the platform under their own branding (~$39–49/mo benchmark; branded PWA tier $79–99/mo) | Same portals, own tenant scope |

## 3. Requirements

Priority key: **P0** = MVP core · **P1** = fast-follow, shipped right after the MVP core (build Phase 3) · **P2** = post-MVP phase · ✋ = explicit non-goal

The client's ranked wants, referenced as #1–#6 across these docs: **#1** check-ins · **#2** workout delivery with actuals logging · **#3** scheduling with approval · **#4** session package credits · **#5** mass email to groups · **#6** one-off program sales.

### 3.1 Foundation (P0)

- **Multi-tenancy from the jump.** Every domain collection carries a tenant (trainer org) scope; Firestore security rules enforce isolation. v1 has one active tenant (our client); no self-serve tenant onboarding yet.
- **Per-tenant branding.** Logo, color accents, app name. Default theme: **dark**, matching the client's existing website. Client will supply brand assets.
- **PWA.** Installable (manifest + service worker), mobile-first client portal, offline-tolerant workout logging (queued Firestore writes — "never lose a set"; the category's worst reviews are reliability complaints). Hosted on a subdomain of the client's existing domain (e.g. `train.<domain>.com`).
- **Payments on Stripe.** Client has a dormant Stripe account; Square is explicitly dropped (it was only there because of Acuity). Existing Coinbase/crypto path in prototype is out of scope.

### 3.2 Scheduling & booking (P0)

*User story: a client opens the app, sees her upcoming and past appointments and that she has 8 sessions left, and requests Tuesday 6am at the Frederick location; the trainer gets a notification and approves it.*

- Multiple **location calendars** (Frederick / Virginia), each with its **own shareable booking link**; a client invited via one link books only within that calendar's availability.
- Trainer defines availability windows and **block-out times**; availability shown in real time.
- Clients **request** bookings; **trainer has final approval** (approve/decline with optional note). Direct trainer-created bookings skip approval.
- Client portal shows: upcoming appointments, past appointments, **sessions remaining** on their package.
- Scheduling policies: minimum notice, cancellation cutoff window (configurable hours), late-cancel and no-show flags (borrowed from Acuity's model, which the client knows and likes).
- **Google Calendar connection** (written follow-up, 2026-07-06): confirmed bookings appear on the trainer's Google Calendar. v1 = per-trainer read-only iCal feed URL he subscribes to in Google Calendar (no OAuth; mirrors how Acuity feeds his calendar today). True two-way Google Calendar API sync is P2.
- Calendar views for the trainer (existing React Big Calendar dependency); iCal export exists in prototype — keep.

### 3.3 Session packages & credits (P0)

*User story: client buys "12 sessions — $1,800" via Stripe; booking a session auto-deducts a credit; cancelling 25h ahead restores it; no-showing forfeits it. The trainer never touches a spreadsheet.*

- Package products: N sessions for $X, purchasable via Stripe Checkout; also **recurring subscriptions** (auto-billing on a schedule, like his current $1,800 Square subscriptions).
- **Credit ledger** (design cribbed from Everfit's ledger + Trainerize's cancellation window): every movement audited (purchase, deduct, restore, forfeit, expire, manual adjust). *Revised 2026-08-22:* this line used to specify "batches with optional expiry, deduct-soonest-expiring-first". That was never built and is now deliberately not the design — `credit_balances.balance` is a scalar, so there is no batch identity to sort. Expiry is **one deadline per client** (`credit_balances.expires_at`), which is how the trainer states the rule: while you are paying monthly nothing expires; when you are not, your whole balance has 90 days.
- State machine: `book → deduct` · `timely cancel → restore` · `late cancel/no-show → forfeit (trainer can override)` — window length configurable per tenant.
- Balance always visible to the client (home screen) and trainer (client profile).
- Manual adjustments allowed (comp sessions, legacy credits imported from Acuity).

### 3.4 Check-ins & accountability (P0 — client's #1 want)

*User story: between sessions, a client gets a push/email reminder, opens a check-in, answers the trainer's questions (food, activity, sleep), attaches a photo, adds notes; the trainer replies in the same thread.*

- Trainer-defined **check-in forms** (question types: text, number, scale, yes/no, photo) with **recurring schedules** (e.g. every Mon/Thu). Beat Trainerize's caps: no 10-question limit, photos allowed in-form.
- A check-in is a first-class object with a **timeline**: submission + trainer reply + follow-up notes both directions (not buried in a chat).
- Reminders via push (PWA) and email; missed check-ins visibly flagged to both parties.
- **Automated weigh-in and task reminders** (written follow-up, 2026-07-06): scheduled reminders for client weigh-ins and assigned tasks, riding the same reminder engine as check-in windows.
- Trainer dashboard: who's checked in, who's overdue, streak/compliance indicators.
- Submitted metrics (weight, photos) accumulate on the client profile as progress history.

### 3.5 Workout delivery & logging (P0)

*User story: the trainer builds "Week 3 — Lower A" from his own exercise list, pairing A1/A2 supersets; the client sees today's workout, watches the video for an unfamiliar movement, and logs 2×6@80 + 1×6@70 against the prescribed 3×6@80.*

- **Curated exercise library**, seeded from the client's provided list — [exercise-library-seed.json](exercise-library-seed.json): 127 exercises in 6 categories (Upper Body, Lower Body, Core, Cardio, Mobility, Stability), extracted from his 2026-07-06 strategy PDF. No 8,000-row stock database (his core My PT Hub complaint — structurally unfixable there because their library can't be hidden). Each exercise: name, category, **one video link** (YouTube), optional cues.
- Video links: auto-suggest top YouTube results for the exercise name, trainer picks or pastes his own URL. (We link/embed; we do **not** scrape or rehost a competitor's video library.)
- Workout builder: exercises with prescribed sets × reps × weight, **supersets/pairings as reorderable first-class groups** (A1/A2/A3 style — TrueCoach's one-click linking is the UX benchmark; note My PT Hub *does* support supersets, so parity is required, but theirs can't reorder within a group — ours must).
- Client logging: prescribed values pre-filled, client edits into **actuals** per set; last-session performance shown inline (a years-requested gap in PT Distinction).
- Notes per workout, both directions.
- Trainer-side simplicity is acceptable: the client is happy keeping his Google Sheet for *planning*; the product must nail client-side *delivery and logging*. Builder can start minimal.

### 3.6 Communications (P1)

- **Mass email to grouped lists**: tag/group clients (e.g. "Maryland", "Virginia", "Online"), compose once, send to group ("cancelling all sessions this week because of the heat"). SendGrid — already integrated in the prototype; the template manager UI already exists. Genuine market differentiator at any price point.
- SMS via existing Twilio integration stays for transactional messages (booking approved/declined reminders) but email is the default mass channel (free).
- In-app notifications for booking requests, approvals, check-in reminders (prototype's notifications collection covers this).

### 3.7 Program sales (P1)

- One-off "cookie-cutter" programs at $10–50 behind a Stripe paywall: public product page → Stripe Checkout → buyer account auto-provisioned with the program (Trainerize/Everfit auto-assign pattern).
- Programs built from the same workout-builder objects as 1:1 programming.

### 3.8 Client onboarding (P0, small)

- Invite-driven (prototype's invitation flow already works) or self-signup from a booking/program link.
- Profile fields (meeting + written follow-up, merged): **name, phone, email, gender, age, height, weight, goals, limitations/injury history, training frequency, client type (in-person / virtual / hybrid)**. Explicitly *not* collected: address, location, preferred days/times. Height/weight/frequency came from the meeting; gender/age/injury-history/client-type from the follow-up PDF — confirm the combined list at next sync.
- Prototype's `clients` schema needs pruning (drop address/emergency-contact requirements) and extending (height/weight/frequency/limitations).

### 3.9 Later (P2)

- **Nutrition**: meal plans with food-database macro auto-lookup (USDA FoodData Central or Nutritionix API), targets on the client profile, food logging folded into check-ins. Client deprioritized this explicitly in the meeting — but his written follow-up lists "virtual training and nutrition with videos and check-in capability" among top desires, so revisit priority at the next sync.
- **Multi-tenant GA**: self-serve trainer onboarding, per-tenant Stripe Connect, tenant billing (~$39–49/mo flat, unlimited clients, anti-add-on; branded-PWA tier $79–99/mo — see market research §7).
- Reporting/analytics beyond the basic dashboard.

### 3.10 Non-goals ✋

- **No built-in video calls** — Zoom links pasted into sessions/messages suffice (client's explicit call)
- **No native App Store/Play Store apps** — PWA only (also our cost/speed advantage; true app-store white label rents at $99–275/mo across competitors)
- **No Square integration**
- **No stock exercise-video production or library licensing**
- **No payment skim** when multi-tenant arrives — "your own Stripe, standard rates" is a stated selling point (TrueCoach's 5% fee is loudly resented)

## 4. Data model impact

New collections (details to be added to [data-model.md](data-model.md) during Phase 0): `tenants` (branding, policies, locations/calendars), `packages` (product definitions), `creditLedger`, `bookingRequests`, `checkInForms`, `checkIns`, `exercises`, `programs`, `workouts` (assigned instances), `workoutLogs`, `products` (one-off programs), client `tags`/groups. Existing collections gain a `tenantId`; `sessions` gains `creditLedgerRef`, `lateCancel`/`noShow` handling (status enum already has `no-show`); `clients` gains onboarding fields. Firestore rules rewritten around tenant scoping.

## 5. Success criteria (v1)

1. Client can see sessions remaining + upcoming appointments on her phone (the Acuity regression, fixed) — zero "how many do I have left?" texts
2. Trainer stops manually tallying package credits in spreadsheets/Square codes
3. Booking flows through request → approval without double-booking or unwanted self-bookings
4. An online client completes a full loop — assigned workout → logged actuals → check-in → trainer reply — without trainer hand-holding
5. Trainer cancels Acuity ($27–34/mo) and My PT Hub ($59/mo) subscriptions
6. A logged set is never lost, including mid-workout in a gym basement with no signal

## 6. Open questions for the client (next sync)

*(Updated 2026-07-06 after his follow-up drop: strategy PDF + My PT Hub/Vagaro screenshots — see [competitor-ux-notes.md](competitor-ux-notes.md).)*

1. Cancellation window: 24 hours? Same for both locations?
2. ~~Package expiry: do credits expire? After how long?~~ ✅ **Answered 2026-08-22 (voice memo):** one-off packages expire **90 days** after purchase; subscription credits don't expire while the membership is active, and a cancellation starts a fresh 90 days. Built and enforced — see `docs/build-phases.md`.
3. Exercise library ✅ received (127 exercises, seeded) — confirm whether clients should see the shorthand names as-is (SA/SB/SL/KB) or expanded
4. Onboarding fields: meeting said height/weight; the PDF adds gender/age/injury history/client type — confirm the merged list in §3.8
5. Screenshots: My PT Hub ✅ received (client + trainer views); still wanted — **a screen recording of the My PT Hub client workout player** (the screen he praised wasn't captured — see [competitor-ux-notes.md](competitor-ux-notes.md) §6), the other trainer's app, and Acuity packages/subscriptions screens
6. Vagaro: captures show his own trial merchant account ("Warfield Training Fitness") — confirm he's trialing it for the booking/packages/POS side, and whether Vagaro's consumer marketplace matters to him as a client-acquisition channel (changes our public-page scope)
7. Google Calendar: is a subscribe-able calendar feed (like Acuity gives him today) sufficient for v1, or does he need two-way sync?
8. Brand assets: logo files, exact colors from the website, preferred app name
9. Domain: confirm subdomain (e.g. `train.<domain>.com`) and DNS access
10. Stripe: activate the dormant account; confirm packages/prices to seed ($1,500/10, $1,800/12, $600/4…?)
11. Legacy balances: current outstanding session credits per client in Acuity, for import
12. Phase-order preference: scheduling+credits first (recommended — fixes live pain for existing clients) or coaching first? See [build-phases.md](build-phases.md)
13. Nutrition: meeting said "later," but it appears in his written top desires — confirm it stays post-MVP
