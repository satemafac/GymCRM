<!-- Sections 1-5: generated 2026-07-06 from a 10-agent vision workflow over 49 client-provided
screenshots (My PT Hub client + trainer views, Vagaro) plus quick Vagaro market research.
Section 6: added 2026-07-06 from a live logged-in walkthrough of the trainer's My PT Hub account.
Section 8: added 2026-10-07 from a read-only walkthrough of a HubFit trial (sample data) after his 2026-10-04 screen-share.
Raw captures: /Volumes/Developing/GymCRM Competitor Captures/ -->

# Competitor UX Notes

## 1. What was captured

Screenshots captured 2026-07-06 from Terrence's own live accounts: his My PT Hub white-label instance (client portal at `untappedpotential.mypthub.net` / `terrenceuntapped.mypthub.net` via a test client account "Big Daddy Client", plus the full trainer-side admin) and his Vagaro trial merchant account ("Warfield Training Fitness"). ~40 screens covering the client dashboard, workouts list, nutrition, results/progress, programs, check-ins, financials (packages/sessions/credits), chat, files, forms, settings, the trainer dashboard, content libraries, check-in/packages/calendar modules, automated messaging, theming, and Vagaro's calendar + POS. Notably absent from the captures: the client-side **workout player/logging screen** he praised, and any trainer-side workout prescription editor (sets/reps/superset config).

---

## 2. My PT Hub — client app teardown

**Shell:** cyan top bar (My PT Hub logo, "Support", bell, avatar labeled "Customer") over a white 14–15 item left sidebar (My Hub, Workouts, Nutrition, Results, Programs, Check-Ins, Communities, Calendar, Marketplace, Financials, Chat, Files, Forms, Settings). Trainer branding = subdomain only; everything else is vendor cyan-on-white. Web portal actively promotes downloading the native app.

### Home / dashboard (My Hub)
- **What it is:** 3-column layout — 2×2 quick-action tile grid (Update Metrics, Log Nutrition, Progress Photos, Start Chat), Today's Schedule card, Today's Habits card, Activity Feed (avatar + timestamp + event verb + deep link, e.g. "Workout logged: Delina: Lower Body," each likeable by the trainer), Active Programs card, app-download promo.
- **Verdict:** The today-first composition and the activity-feed-with-likes grammar are the best client-side ideas in the product. But with the program ended, the whole dashboard decays to empty states with no "what's next" CTA, and *nothing anywhere shows sessions remaining or a way to book* — the two things a PT client actually wants.

### Workouts
- **What it is:** Flat full-width card list of all assigned workouts — gradient auto-thumbnails, "New" black pill on unopened ones, columns = Workout Name + Date Updated (DD/MM), search + sort.
- **Verdict:** Big tap targets and the "New" badge are instantly legible. But zero grouping by program/day, no completion status, no "today's workout" emphasis, and the trainer manually prefixes client names into titles ("Delina: Upper Body (Push)") because the tool has no per-client scoping. Date Updated is trainer-centric metadata. (The praised in-workout player wasn't captured — see §6.)

### Workout logging
- **What we know indirectly:** Completing a workout emits a feed event ("Workout logged: <name>") that deep-links to the log and can be liked; the automation engine triggers on 1st/5th/10th/25th workout logged, so per-client logged-workout counts are first-class. No prescribed-vs-actual comparison visible at any list level. The Theming preview shows the mobile client home: quick-action grid + "You have 2 unread chats" banner + Today's Schedule with color-coded session types + 5-tab bottom nav (Hub / Workouts / Nutrition / Activity / Menu).
- **Verdict:** The mobile home layout in that preview is the concrete template behind Terrence's "looks good, makes things very simple" comment — copy its shape, drop the Nutrition tab.

### Nutrition
- **What it is:** Three sub-pages (Plans / Custom food / Meals), all empty for this client.
- **Verdict:** A whole unused module exposed to a client whose trainer doesn't do nutrition, with trainer-oriented empty copy ("create your first plan") referencing an action-bar button that doesn't exist on the screen. Pure IA tax.

### Check-ins / progress
- **What it is:** Check-Ins = trainer-assigned items with a Pending vs History sub-page split; empty copy is the one role-aware line in the app ("No Check-ins currently assigned"). Results = a report builder — client must pick a required "Report type" before ANY chart renders (date range sensibly defaults to last 2 months). Measurements taxonomy: Weight & Circumference / Body Fat / Vital Stats + Progress Photos. Reminder engine lives in Settings: 9 push toggles default-ON (measurements, progress photo, nutrition, AM/PM workout reminders) plus a client-set preferred AM/PM workout time on a *different* tab.
- **Verdict:** The assigned + pending/history model and the measurement taxonomy are worth stealing. Zero-data-by-default progress is exactly backwards for motivation, pending check-ins never surface on the dashboard, and the reminder time and its toggle live on separate tabs with no cross-link.

### Packages / payments (Financials)
- **What it is:** One Financials home with thin tabs: Invoices | Packages | Sessions | Credits. Sessions tab = the money screen: left white card with a big donut ring, "0 Sessions Remaining" in green, then Active Packages stats (Purchased / Gifted) and Lifetime stats as label/value rows; right side = itemized session ledger. Credits tab = a *second parallel* balance system with an identical ring + Added/Redeemed ledger toggle + "Unlimited: No" flag. Packages tab has Active/Inactive segmented pill. Invoices default to a 1-week date filter.
- **Verdict:** The ring-hero + side-by-side ledger is the single best pattern in the whole capture set — but it's buried two clicks deep, the ring shows no fill and stays green at zero, two duplicate balance systems confuse what pays for what, the 1w default makes history look empty, and empty states say "once you buy a package…" with no buy button (purchase lives in a disconnected Marketplace).

### Messaging
- **What it is:** Two-pane chat (searchable list left, thread right), empty state correctly embeds a "New Chat" pill CTA. Nav group "Chat" contains sub-item "Chat" plus Archive.
- **Verdict:** The one empty state done right in the app. List rows lack message previews and unread indicators.

### Profile / settings
- **What it is:** General (My Details / Medical / Password / Manage Payment / Measurement Units) + Features (Notifications / Calendar / Integrations / Chat Migration). Highlights: two-pill yes/no toggles on the 10-question PAR-Q medical form, chip multiselect for allergies, disabled-until-valid password submit, self-serve saved cards, five separate metric-defaulted unit dropdowns for a Maryland client, tokenized iCal feed (webcal + https variants, copy buttons, honest "up to 24 hours" banner, Force refresh, Reset link), and a permanent "Chat Migration" tab asking the client to run the vendor's data migration.
- **Verdict:** The iCal card and the pill-toggle questionnaire inputs are excellent. Save buttons float detached at viewport bottom (except where they don't — inconsistent), locale defaults are wrong, medical intake is buried where no client will find it, and vendor rewrite-debt leaks into the client's face.

---

## 3. My PT Hub — trainer side teardown

**Shell:** dark navy top bar carrying Terrence's own logo *plus* vendor chrome (Upgrade Now pill, Refer, Tutorials, Support, Intercom bubble with red badge) over an 18-item white accordion sidebar. Every module reuses one template: H1, full-width search, icon-only sort/filter (filter shows an active-count badge), and the primary CTA in a **detached bottom-center action bar** — so detached the empty-state copy has to give directions to it.

### Dashboard (My Hub)
- **What it is:** Quick-action grid (Add Contact, Create Workout, Create Package, Calendar Booking…), Today's Schedule, Activity Feed, Client Compliance widget (Low/Medium/High colored buckets), Programs Ending widget with 7/14-day toggle.
- **Verdict:** Compliance triage and the expiry radar are the two ideas worth keeping; at his 2-client scale everything renders zeros and the dashboard feels dead.

### Clients (Contacts)
- **What it is:** Card roster with lifecycle states rendered on the card (Pending grey + "Account Needs Activating", Inactive), assigned-trainer line, a row of 5 cryptic unlabeled feature icons, Frozen and Client Pool sections.
- **Verdict:** Status-first cards are right; the unlabeled icon row and the multi-trainer scaffolding are noise for a solo PT.

### Workouts / exercises / programs
- **What it is:** Three separate top-level modules. Workouts = clean table (Name + thumbnail, Assigned client avatar, Groups, Created By, Date Updated) *under a full-width carousel of stock template banners*. Exercises = A–Z stock mega-list ("Boat" vs "Boat (Beginner)" — difficulty baked into name strings) beside a dashed "Stack" drop zone with dual add affordance (drag OR checkbox + "Add to Stack (n)"); custom exercises exiled to a sub-section. Programs = empty after months of real use.
- **Verdict:** This is the structural cause of "bloated": his own content is second-class on his own screens, stock content is the default view, and the domain is fragmented across three nav items. His usage proves he works in one-off assigned workouts, not program containers. The assigned-avatar column and dual add affordance are the keepers.

### Check-ins
- **What it is:** First-class module with four sub-views: Check-Ins (definitions), **Inbox** (new submissions), **Overdue** (missed), AI Settings.
- **Verdict:** The Inbox/Overdue triage split is a near-direct blueprint for our accountability surface. His is empty — he never adopted it here.

### Packages / calendar
- **What it is:** Packages bundles Packages + Vouchers + Financials, gated by an inline "Payment processing not yet activated" banner with the activation CTA on the page. Calendar = Monday-first month grid, Today pill + arrows + View By + "Other Calendars" single-select, generic bottom "Book Activity" button; separate Events sub-module. Notifications reveal the event model: Sessions Booked / Edited / Cancelled / **Cancellation Requests** / Completed by Client, plus "schedule ends tomorrow / in 1 week" nudges.
- **Verdict:** The contextual Stripe-style activation banner and the session-lifecycle event taxonomy are worth copying. No booking-request approval flow, no per-location calendars, no trainer-side credits ledger visible anywhere — our P0 #3/#4 differentiators are genuinely unmatched here.

### Messaging / automations
- **What it is:** Chat / Broadcast / Archive / Automated. Automated Messages is the standout screen: one grouped table (Client Event | Timing | Message | Active) with categories (Log in, Birthdays, Workout milestones 1st/5th/10th/25th), per-row toggle, and *constrained* timing ("3–5 mins later" or "Between 9–10am"). Every toggle OFF in his account; Broadcast/Archive reuse the 1:1 chat empty state verbatim ("New Chat" on a Broadcast page).
- **Verdict:** Best-designed screen in the product, buried three levels deep and default-off — which is why he's never used it. Blank Message column forces a pencil-click per row.

### Settings / branding
- **What it is:** Fragmented across General / Customisation / Features, each with its own tab row; "Business Details" appears twice; a permanent "Reconnect Stripe" tab. Theming has a live phone-frame preview of the client app; default palette is indigo #5B67F0 on near-black #140A25.
- **Verdict:** The live client-preview is the best trainer-side pattern captured — reuse it in our workout and check-in builders. A permanent "Reconnect Stripe" tab normalizes a broken integration.

**Bottom line:** his real account after months = 2 contacts, 6 workouts, 0 programs, 0 check-ins, 0 broadcasts, 0 automations enabled. He authors workouts and ignores everything else. The bar for our trainer side is *fewer, denser, pre-configured screens*, not parity.

---

## 4. Vagaro notes

**What the screenshots show:** two screens from his live trial merchant account ("Warfield Training Fitness", us03.vagaro.com, one employee). (1) An empty July 2026 month calendar with a per-*employee* checkbox filter tree in the left rail, a red Add button, and a purple "Vera Fill My Books is now live" AI upsell banner pushing the grid down. (2) The retail POS checkout: customer picker, a permanent right-rail receipt ledger rendering ~20 $0.00 lines (Cash / Check / IOU / Change Due included), a barcode-scan input as the dominant element, green-highlighted "Amount Due" row, and bottom item-type tabs where **Package and Membership are first-class sellable items**.

**What Vagaro is:** a salon/spa-DNA booking + POS + marketplace platform (founded 2009, $1B valuation 2021, 83K+ businesses). Pricing: $30/mo for 1 bookable calendar, +$10/calendar (capped $90), with à-la-carte add-ons (forms ~$10, check-in app ~$10, website ~$10, text marketing ~$20, branded app $50–100/mo) — real-world spend routinely lands $200+/mo. Its credit mechanics are mature: package visits deduct when an appointment is marked show/no-show, cancellations auto-restore fully-package-paid visits, no-show forfeit is configurable, manual balance edits exist, and redemption priority is deterministic (expiring-soonest package first, membership credit only when it covers 100%). But it has **zero workout delivery, zero set/rep logging, zero accountability check-ins**, and booking is instant-only — no approval step.

**Why it's in his captures:** he's trialing Vagaro alongside My PT Hub for exactly the booking + packages + payments side where My PT Hub is weak. He'd need to run two systems. If our P0 #3 (request-then-approve booking, per-location calendars, sessions-remaining) and P0 #4 (credit auto-deduct/restore/forfeit) ship well, Vagaro's reason to exist for him disappears — its credit lifecycle is our validation spec, not our competitor.

---

## 5. Design directives for our PWA

**Navigation**

1. **[avoid — MPH 14-item client sidebar]** Client PWA ships exactly 5 bottom-tab destinations: **Home, Workouts, Check-Ins, Book, Account** (packages/credits live under Book + Home, chat under Account or a header icon). No module the trainer doesn't use ever renders.
2. **[avoid — MPH 18-item trainer sidebar]** Trainer web nav is 6 items max: **Dashboard, Clients, Workouts, Calendar, Check-Ins, Packages**. Exercises live *inside* the workout builder, not as a nav destination. No Programs module in v1 — his own usage (0 programs, 6 one-off workouts) proves it.
3. **[improve-on — MPH client My Hub]** Client Home is today-first and never empty: Today's Workout card, due Check-In card, Next Session card, and a **sessions-remaining ring** — the four things MPH's dashboard lacks. When there's nothing today, show a next-action prompt ("Request your next session — 4 credits left"), never a bare empty state.

**Workout card anatomy**

4. **[improve-on — MPH flat workout list]** Workout list rows: title (system-scoped per client — no "Delina:" prefixes), assigned-day/program-week label, completion state (Not started / In progress / Done with date), and MPH's **"New" pill** [copy] on unopened assignments. Sort by "today first," not Date Updated.
5. **[improve-on — MPH supersets]** Inside a workout, superset pairs render as one visually bracketed card group (shared left accent border + "A1/A2" labels) with **drag-to-reorder within the group** — the exact thing MPH supports supersets but can't do. Exercise rows: thumbnail, name, prescribed sets×reps×weight in muted text.
6. **[avoid — MPH stock library + Vagaro barcode POS]** Workout builder defaults to **his** exercises; keep MPH's dashed drop-zone + checkbox-bulk-add Stack interaction [copy], but muscle group/equipment/difficulty are filterable metadata fields, never name strings. No seeded stock content, ever.

**Logging interaction**

7. **[improve-on — MPH read-only field styling]** Per-set logging row: prescribed values shown as grayed read-only chips (MPH's locked-field treatment [copy]), actuals as adjacent editable inputs pre-filled with prescription for one-tap confirm; deviation renders green/red delta. Big pill "Complete set" per row; sticky bottom "Finish workout" bar [copy — MPH sticky action bar, done consistently].
8. **[copy — MPH activity feed + likes]** Completed workouts emit a feed event the trainer can react to with one tap; feed grammar = avatar + timestamp + verb + deep link. Add milestone auto-messages on 1st/5th/10th/25th logged workout [copy — MPH Automated Messages] with the humane send-window constraint ("between 9–10am"), pre-enabled by default, not buried default-off.

**Check-in UI**

9. **[copy — MPH Pending/History + Inbox/Overdue]** Client side: Pending vs History split. Trainer side: **Inbox** (new submissions) and **Overdue** (missed) queues, with Overdue driving reminders — this is the accountability triage MPH designed and Terrence never found.
10. **[copy — MPH PAR-Q pill toggles]** Check-in form inputs are two-pill yes/no toggles, chip multiselects, and MPH's measurement taxonomy (weight/circumference, body fat, photos). **[avoid — MPH report builder]** Progress opens straight to charts (weight trend, adherence streak) with a last-8-weeks default — never a required "report type" gate.
11. **[improve-on — MPH split reminder settings]** Reminder time picker and its toggle live on the same card; cadence is trainer-set per client with sane defaults on, client can adjust. Surface due check-ins on Home, not just in nav.

**Packages / credits display**

12. **[improve-on — MPH Sessions ring]** Copy the donut-ring "N Sessions Remaining" hero + side-by-side ledger, then fix it: fill the ring proportionally, color-ramp green→amber→red as credits drop, and put the same ring on **Home and inside the booking flow**, not two clicks deep in Financials.
13. **[avoid — MPH dual Sessions/Credits systems]** Exactly **one** credit currency, one ledger with typed transactions: {purchased, gifted, deducted, restored, forfeited} — Vagaro's lifecycle [copy: deduct on attendance, auto-restore on cancel, configurable no-show forfeit, manual trainer override] rendered in MPH's ledger UI with the Added/Redeemed direction filter [copy].
14. **[copy — MPH Programs Ending widget]** Trainer dashboard gets a "Running low" radar: clients at ≤2 credits or packages expiring in 7/14 days, one tap from a renewal nudge. **[avoid — 1w default filters]** Payment history defaults to all-time or 3 months, and every empty state embeds its CTA ("No packages yet — Buy a package" button), never "the button in the action bar."

**Booking**

15. **[improve-on — MPH/Vagaro calendars]** Client Book screen defaults to an **agenda list** (upcoming sessions + "Request a session" primary CTA + credit ring), month grid secondary. Location picker filters availability (adapting Vagaro's left-rail resource checkboxes [copy] to locations, not employees). **[avoid — Vagaro instant-book]** Requests go to a trainer **approval queue** with push/email events for requested/approved/declined — extending MPH's Booked/Edited/Cancelled/Cancellation-Request event taxonomy [copy]. Ship MPH's tokenized iCal feed with the 24h-lag disclaimer and Reset link [copy].

**Program sales (P1)**

16. **[copy — MPH MySite]** Sales pages use draft-by-default + publish toggle + preview link + prefilled recommended copy; Stripe checkout, $10–50 products, purchases feed the same payment history. **[avoid — Vagaro POS + MPH Marketplace disconnect]** No storefront module; "Buy" CTAs live where the need appears (empty package state, zero-credit moment).

**Dark theme / visual style**

17. **[improve-on — MPH's incoherent dark-bar-on-light]** One coherent dark theme end to end. His brand is already dark-native (neon green/blue on black; MPH's own default #5B67F0 on #140A25 is nearly there). Keep MPH's learnable primitives — single high-contrast pill primary CTA per screen, filled-pill segmented controls, filter icons with active-count badges [copy], search-first list headers [copy] — but use elevation for card hierarchy and reserve status color semantically (green = healthy credits, amber = low, red = overdue/forfeit). **Zero vendor chrome** [avoid — Upgrade Now/Refer/Intercom]: 100% his brand, no upsells, and never label a person "Customer." US date formats (Feb 1, 2026) and imperial unit defaults [avoid — MPH's DD/MM + metric-for-Maryland].
18. **[copy — MPH Theming preview]** Trainer-side builders (workout, check-in) show a live phone-frame preview of exactly what the client will see.

---

## 6. Trainer-side live deep dive (logged into his account, 2026-07-06)

Navigated his real My PT Hub trainer account (`terrenceuntapped.mypthub.net`) to capture the screens the screenshot set missed. New/confirmed findings, with build implications:

- **Superset mechanism = "Edit Group" checkbox modal.** Each exercise card has a group icon; clicking it opens an *Edit Group* modal listing every exercise in the workout with checkboxes — you tick the ones to combine, then Save. Confirms the meeting insight precisely: MPH *has* supersets, but grouping is checkbox-only with **no drag-to-reorder within the group**. → Our directive #5 (reorderable A1/A2 bracketed groups) is a real, concrete win over MPH, not a hypothetical.
- **Metric columns are templated per exercise type.** Strength (Barbell Bench Press): `Weight-kg | Reps | Rest Time`, prescribed per set (3 rows, 80kg × 10, rest 1:30). Cardio (Treadmill): `Work Time | Heart Rate | Distance`. → Our `workouts`/`workoutLogs` schema needs a per-exercise **metric template** (not a fixed sets×reps×weight everywhere), and prescribed values pre-filled per set row for the client to edit into actuals.
- **Exercises embed YouTube video, confirmed.** An exercise detail = name + Equipment field + muscle group + an embedded video with a **"Watch on YouTube"** button/logo + a numbered step-by-step description. → Validates our link/embed model (no video hosting). Our exercise object: `{name, category/muscleGroup, equipment, videoUrl (YouTube), cues/steps[]}`.
- **Add-Exercise panel tabs:** `Search | Recently Used | Frequently Used | Create New`, with search + filter and a "Custom exercises" section for the trainer's own. "Recently/Frequently Used" is a nice low-effort accelerator worth copying for a trainer with a small curated list.
- **The stock library really is unavoidable and generic** (the browse list is full of yoga poses — Boat, Bound Angle, Bridge...). Reinforces directive #6: seed *only* his 127 exercises, no stock rows.
- **Packages/payments were never set up** — the Packages page shows "Payment processing not yet activated" and an empty state. Confirms he runs payments through Square (via Acuity), not MPH, so there's no MPH package/credit config to mirror — our credit model reference stays **Acuity + Vagaro** (§4, market research).
- **Check-Ins:** creating one is `name → Create → question builder` (builder internals not captured — creating a persisted object in his live account wasn't worth it). The left nav exposes **Inbox** and **Overdue** sub-items, confirming the triage pattern behind directive #9.
- **Units default to metric (kg)** in his builder — the "metric-for-Maryland" locale bug from directive #17, seen live.

### Client side (logged in as his test client "Big Daddy Client", 2026-07-06)

Captured the client experience the trainer login can't show — including his real assigned program ("Delina: Upper Body (Push)" etc., 6 workouts):

- **The workout view uses a per-exercise *metric template*, and they vary a lot.** In one workout: Incline DB Chest Press = `Weight-lbs | Rep Range (Min/Max)`; Shoulder Press = `Weight-lbs | Reps` (fixed); Incline Press Ups = `Bodyweight | Reps | Rest Time`; Plank = `Bodyweight | Reps | Work Time | Rest Time`; Treadmill = `Work Time | Incline | Speed-mph`. → Our exercise object must carry a **metric template** (which fields to prescribe/log), not a single fixed sets×reps×weight layout. This is the biggest schema takeaway from the whole exercise.
- **Rep *ranges* are a first-class prescription** (Min 10 / Max 12), alongside fixed rep counts. → prescription model needs `reps` OR `repMin/repMax`.
- **Client side renders imperial (lbs, mph); the trainer builder rendered metric (kg).** MPH's units are inconsistent across contexts. → we default to imperial for US, applied consistently on both sides.
- **Logging appears inline:** the web client shows prescribed values in per-set editable fields (no separate "Start Workout" button in the web app). The polished one-exercise-at-a-time *player* he praised is the **mobile app** — still the one screen worth a 30-sec screen-record from his phone (see §7 q1). "New" pill on unopened workouts; it clears once opened/logged (matches directive #4).
- **Client Financials** has the same `Invoices | Packages | Sessions | Credits` tabs as the screenshot teardown — empty for this test client (no packages), but confirms the dual Sessions+Credits currencies we're deliberately collapsing to one (directive #13).
- **Client dashboard** = quick-action grid (Update Metrics / Log Nutrition / Progress Photos / Start Chat) + Today's Schedule + Today's Habits + Activity Feed (likeable) + Active Programs + an app-download promo — the cyan-on-white vendor theme, no dark mode. Reconfirms directives #1 (today-first home) and #17 (our dark theme + our four quick actions, per §7 q10).

## 7. Open UX questions for the trainer

1. **The mobile workout player is the last uncaptured screen.** We now have the trainer *builder* and the client *web* workout view (prescribed values in inline editable fields). But the polished, one-exercise-at-a-time *player* he praised is in the **mobile app**, which we can't reach from a browser session. A 30-sec screen-record from his phone (start a workout → log a set → move through a superset) would close it. What makes it "very simple": one-exercise-at-a-time flow? Big log buttons? Rest timer? Video always visible?
2. **How does he currently run check-ins** (text? in person?), and what does one contain — weight + photos + a few questions? Weekly for everyone or per-client cadence? Determines our check-in form defaults.
3. **Booking approval mechanics:** when he declines a request, does he want to propose alternate times in the same flow, or just decline + message? How far ahead can clients request? Same-day cutoff?
4. **Per-location calendars:** how many locations, and does availability differ per location per weekday? Do any clients float between locations?
5. **Credit policy edges:** cancellation window before a credit is forfeited vs restored? Do credits expire, and should expiry warnings go to the client, him, or both? Does he comp/gift sessions (MPH's "Gifted" counter suggests the pattern matters)?
6. **Was he trialing Vagaro for anything beyond booking/payments** — e.g., the consumer marketplace as a client-acquisition channel? If discovery matters to him, our public booking/sales page scope changes.
7. **Supersets in practice:** how deep do his groupings go (pairs only, or tri-sets/circuits)? Does he need per-side/per-set weight prescriptions, RPE, or tempo fields, or is sets×reps×weight enough for v1?
8. **Milestone/automated messages:** he never enabled MPH's — because he didn't find them, or because he doesn't want automated messages in his voice? Determines whether ours ship pre-enabled.
9. **What happens at zero credits:** should clients be blocked from requesting sessions, allowed with a warning, or auto-prompted to buy a package mid-booking?
10. **Which quick actions belong on his clients' home grid** — MPH shows Metrics/Nutrition/Photos/Chat; ours presumably Workout/Check-In/Book/Message. Confirm the four.
---

## 8. HubFit — live walkthrough (2026-10-07, deepened 2026-10-11)

**What was captured.** Terrence screen-shared his HubFit trial on the 2026-10-04 call and named
what he likes; he then invited Stalanic as an admin. The walkthrough below was done in our own
HubFit trial login, on HubFit's sample content and its fictional demo client — read-only, nothing
created or changed. His workspace invitation was accepted afterwards (2026-10-07); it holds his real
clients, so the walkthrough deliberately stays on the sample data. Eleven
screenshots: `/Volumes/Developing/GymCRM Competitor Captures/HubFit 2026-10-07/`. His
requirements from the same call: [meeting-2026-10-04.md](meeting-2026-10-04.md).

A second, deeper pass on **2026-10-11** went through every area he named and every screen that
bears on his asks — [§8a below](#8a-the-2026-10-11-pass-by-requirement), 61 screenshots in
`/Volumes/Developing/GymCRM Competitor Captures/HubFit 2026-10-11/`, cited as `#13`. Same rules:
our trial, its sample content and its demo client. One throwaway macros plan was created and
deleted again; every other form was opened and cancelled; nothing was sent, and Stripe was not
connected. It corrects two readings of the first pass (the Periodise Planner and the macro
targets, marked below).

**Navigation — the part he liked most.** A left sidebar grouped under the business name:

| Group | Items | His view |
|---|---|---|
| Main | Clients, Check Ins, Tasks, Messages | Likes all four |
| Manage | Packages, Community, Challenges, Teams | Packages yes; Challenges yes (his meaning, below); community and teams no |
| Library | Training, Nutrition, Forms, Habits, Metrics, Resources | Training, Nutrition, Forms yes |
| On-demand | Resource Collections, Recipe Books, Workout Studio | No |
| Automations | Autoflow, Onboarding Flow | Not raised |

In his words: a main section with clients, check-ins, tasks and messaging, then packages,
training, nutrition and forms — "the clean sleek look".

**Training** has four tabs: Programs, Workouts, Sections, Exercises.

- **Programs come in two types.** *Fixed* is a bundle of workouts with no dates (a modal editor
  with one tab per workout). *Calendar* lays workouts out on a grid of weeks × days, paged by
  month ("Month 1 of 3"), with a Week/Month toggle and "Add Week". The sample "3 Month Beginner
  Program" puts Chest & Shoulder, Back and Arms on days 1, 2 and 4 of every week — exactly the
  structure he asked for.
- **"Periodise Planner"** on a calendar programme: pick the same workout across weeks, confirm,
  and you get a side-by-side grid to type each week's numbers into. *Corrected 2026-10-11:* the
  first pass stopped at the selection step and guessed that a progression is applied — **nothing
  is computed** (#07–08).
- **The workout editor**: a description per workout, named sections inside it (e.g. "Warmup"),
  a free-text note per exercise, a set table whose columns are chosen per exercise (sets, time,
  reps, weight…), a link icon to superset neighbours, and in-place renaming of everything.

**Nutrition** has Plans, Meals, Foods, a Smart Meal Planner and "Add Plan"; each plan shows a
calorie ring. Per client: assigned "Meal Plans" (training-day and rest-day samples) and a
"Nutrition Logger". Coach targets: carbs, protein, fat and calories. *Corrected 2026-10-11:* the
first pass, going by HubFit's help pages, listed a per-weekday target; the Macros Target dialog
itself offers two modes — one set for every day, or that plus a rest-day set on the weekdays ticked
as rest days (#27–28). **He wants only the logging and the macro goals**; the meal plans, meal
slots, planner and recipes are exactly what he said no to.

**Messages**: one inbox with search and a compose button to start a thread with any client;
rows show the last message, time and read ticks.

**Tasks**: a coach to-do list with due dates, upcoming vs overdue, and "Add Task".

**Packages**: Packages and Coupons tabs, "Connect to Stripe" (the coach's own account — what
our Stripe Connect plan does) and a public "Packages Page".

**Challenges**: competitions or milestone badges for groups of existing clients, auto-tracked
leaderboards (per HubFit's blog). **Not sold.** His "challenges" are something else: public,
one-off programmes bought from a link, which is our programme storefront.

**Client profile**: tabs for Overview, Check Ins, Training, Nutrition, Habits, Autoflow, Photos
and Metrics.

### 8a. The 2026-10-11 pass, by requirement

**Programmes (O4, O6) — #03–11, #20–21.**
- *Add Program* asks Calendar or Fixed (#03). A calendar programme is a weeks × 7-day grid paged by
  month, with "Add week after" on any week (#04, #10).
- A day's workout comes from **New** (name, description, cover image), the **Workout Library**,
  or **HubFit AI**, which writes one from a description or pasted text on a paid tier (#05–06).
- **Every day holds its own copy of its workout.** A day card's menu is Save To Library, Copy,
  Delete (#11): editing week 3's Monday changes that day only — not the library workout, not the
  other weeks. That is what lets week 3 carry different numbers from week 1.
- Programme settings: how far ahead the client sees workouts (current week, 2 weeks, 4 weeks,
  all), and whether the client may move a workout to another date (#09).
- On a client, **Import Calendar** is a programme plus a start date (#21); the result is the
  client's dated calendar, completed days ticked green (#20).

**Periodization (O9) — #07–08.** The Periodise Planner selects one workout across weeks and opens
a grid: a dated column per week, a row per exercise, each cell that week's set table. Every week
starts identical and **nothing is calculated** — the coach types each week's progression by hand.

**Workouts and exercises (O1–O3) — #12–18.** A workouts library with Duplicate and Delete (#12).
The editor puts a 5,710-exercise stock library beside the workout (list or grid, search, filters,
New), with named sections that carry their own note, a note per exercise, a superset link between
neighbours, and a set table whose columns are picked per exercise — reps, weight, time, rest,
tempo, RPE, RPM, RIR and more (#13–14). An exercise has muscles (one starred as primary),
equipment, level and a **type: Cardio, Plyometrics, Strength or Stretching** (#15–17) — his
"Performance" is HubFit's Plyometrics — plus a YouTube link or an uploaded video, shown as an
animated demo (#18).

**Nutrition (O7) — #24–28.**
- A client's *Add plan* offers a Meal Plan or a Macros Plan (#24). A macros plan takes grams of
  carbs, fat and protein and computes calories and the percentage split (2,150 kcal from
  200/70/180 g), with a Total Macros / Macros by Meal switch (#25).
- The **Nutrition Logger** is the part he wants: a chart of the week by day (calories, or another
  nutrient), a Weekly Log ring per day ("0/7 days logged"), a Food Journal of meal photos, and a
  micronutrient table — fibre, sugar, sodium, potassium, saturated fat… (#26).
- **Macros Target**, set from the logger: *Daily* is carbs, protein, fat and calories; *Rest Days*
  adds a second set of the four and Mon–Sun boxes for which days are rest days; "Unset Macros"
  clears it (#27–28). That is the shape behind meeting open question 4.

**Selling (O8) — #29–33, #58–60.**
- *Setup A New Package* is three steps (#29–32). **Setup**: name, description, currency, plan
  type (One-Time, Weekly, Monthly), "for how long", price, a free trial (not on one-time), an
  initial fee, instant access on purchase, and a running "Total payout". **Automations**: an
  onboarding flow to run on purchase. **Benefits**: bullet points for the pricing page.
- **Coupons**: name, code, percentage or fixed amount, once or for several months, an optional
  redemption cap and expiry date (#33) — Stripe's own coupon model, one for one.
- The **public Packages page** is one page per coach (`app.hubfit.com/plans/<id>`), not one per
  package: a brand-colour backdrop, the logo, "Select a package to get started", then a card per
  package — name, plan type, price per period, description, the benefits as a checklist, and
  Purchase (#58), which opens Stripe Checkout in the brand colour (#60). Our trial's page is empty
  (no Stripe, no packages); the layout comes from the Branding preview. Nothing sells until the
  coach connects his own Stripe.

**Messages (O10) — #34–37.**
- Three panes: threads (search and compose), the conversation, and a toggled **Client Info** panel
  — tags, body, last check-in, last active, programme week ("Week 6 of 14"), notes, activity log,
  View Profile (#34–35). The coaching context sits beside the thread.
- Compose offers **New Chat**, a searchable list of every client (#36–37), plus New Group and
  Broadcast, both upsells to HubFit's top tier ("Upgrade to Ultimate").
- In a thread: date dividers, read ticks, attach a File or a Poll, emoji, voice notes; the thread
  menu is Mute, Open Profile, Delete Chat.

**Navigation (O11) — #01–02.** As on 2026-10-07, plus a count badge on Tasks, a "Getting started
1/6" checklist pinned at the foot, a collapse toggle, and a **workspace switcher** under the
business name: our one login lists his "Untapped Potential" and our "HubFit" trial (#02). The
clients list shows tag, last check-in, last active and programme week (#01).

**Tasks (O12) — #38–39.** A list with search, a filter, an *Upcoming* group and overdue dates in
red; the sidebar shows the open count. *Add Task* is a text box and an optional due date — no
client, priority or assignee (#39). The sample task names its client in the text.

**Check-ins (his main group; ours since Phase 2) — #40–50, #52–53.**
- A **Check Ins** inbox across all clients: client, form, submitted, status, grouped under
  Pending (#40).
- Review: the client's submissions down the left (reviewed ones badged), the answers rendered by
  type, then **Review Check-In** — a written review and Submit Review (#41–42).
- **Compare**: any two submissions side by side, and progress photos front/side/back between two
  dates (#43–44).
- Per client, *Assigned* lists each form with its schedule ("Weekly on Sun", "Daily") and next due
  date; *Add Check-In* starts from new, the library, or four templates — Daily, Weekly, Bi-Weekly,
  Monthly (#45–46).
- The form editor: each question's type and required flag, Reposition, a Schedule of Daily,
  Weekly, Biweekly or Monthly with a weekday and a time, and a preview as the client sees it
  (#47–48, #50).
- **Question types**: Text, Number, Multiple Choice, Scale 1–10, Yes/No, Media (one image or video
  — the sample asks for a "video of workout you'd like reviewed"), Date, Star Rating 1–5,
  Signature, and two *synced* types: Progress Photos (front/back/side into the photo gallery) and
  **Metric**, whose answer is written into the client's metrics — "your weight this week" becomes
  a point on the weight graph (#42, #49).
- **Assigning copies the form**: the library's Weekly Check-In has 12 questions, the demo
  client's 13 (#52) — the same copy-on-assign as programme days.
- *Questionnaires* are the one-off kind. The sample intake (goals, days a week, injuries yes/no
  then an optional explanation, fitness 1–10, exercises enjoyed, current and target weight,
  preferred time, a physique photo, confidence stars) has **no branching**: "if yes, explain" is
  simply the next, optional question (#53).
- The *Metrics* library: custom (name and unit) or presets — weight, body fat %, BMI, lean mass,
  fat mass, muscle mass; hip, waist, shoulders, and left and right bicep, thigh and calf (#51).

**The client's side.** HubFit's client app is **native only**: "Try as this client" hands out a
username and code for the HubFit phone app — there is no web view to look at (not captured: it is
a login). Invited clients sign in the same way, from a branded email carrying a username and a
unique code, no password (#59). The Branding preview shows the client's home: the brand-colour
header, "Hello <name>", and **today as a task list** — the day's workout, check-in and habit,
each with its status (#57).

**Client profile — #19, #22–23.** Overview cards: profile (tags, body, last check-in and active,
programme week), notes (the goal; injuries marked private), metric averages with % change, the
training week ("1/7 trained") and last workout, the nutrition average, habits today, an activity
log, progress photos, payments (#19). Training has Calendar, Statistics, Sessions and Exercise
History. **Sessions** lists each workout with the client's own word for it (Fun, Great, Good) and
its highlights (6 PRs, a note) (#22); **Statistics** has a front/back muscle heat map by share of
sets, sets per muscle group, PR cards (estimated 1RM, max weight, max volume, each with % change)
and a trained-days calendar (#23) — the ground our training balance, PRs and consistency cover.

**Everything else.**
- *Autoflow*: a per-client calendar of scheduled events — add a programme, add resources, and
  (premium) an automated message, in-app notification or note (#55). Drip automation; not asked.
- *Habits*: per-client habits with a frequency, streaks and a completion rate (#56). Unwanted ("they
  ain't got time for that").
- *Challenges*: 28 templates of leaderboards and badge boards on steps, workouts, volume, reps,
  days logged, or days on calorie/protein target (#54). Not his meaning of "challenge".
- *Coach notifications*: one row per event — questionnaire, check-in, progress photos, workout
  completed (with the client's comment), metric, habit, integration, payment, messages — each with
  an Email switch and a Push switch (#61).
- *Branding*: an icon, a name of up to 25 characters and one brand colour, previewed on the client
  app, the invite email, the Packages page and Stripe Checkout (#57–60). **Light only** — no theme
  setting in Branding or the account menu (O14).
- *No appointment booking* anywhere in the coach app, so recurring sessions (O5) are our own
  design rather than a copy.

### Design directives from HubFit

1. **[copy — HubFit sidebar groups]** On desktop, the trainer nav becomes a grouped sidebar under
   the business name: a main group (Today, Clients, Check-ins, Messages) and a manage group
   (Schedule, Training, Nutrition, Forms, Business). It also lifts the six-item ceiling that has
   kept Messages out of the trainer nav. The phone keeps its bottom tabs.
2. **[copy — Calendar programmes]** A programme is weeks × days of our existing workout templates.
   Assigning it with a start date writes ordinary dated `workout_assignments` (they already carry
   `scheduled_on` and `program_id`), so the player, logging, rest timer and PRs work unchanged —
   and "recurring workouts" is a programme that repeats. **Supersedes directive 2 ("No Programs
   module in v1").**
3. **[improve-on — Periodise Planner]** Progression as explicit rules first — e.g. +5% load or +1
   rep per week, double progression — applied to a programme's weeks and shown before it is
   saved. Deterministic, free to run, and checkable by him; AI for free-form instructions comes
   later (Phase 5). *2026-10-11:* HubFit's planner is a manual grid (#08), so this is the
   difference, not a catch-up: show the same grid — weeks as columns, exercises as rows — already
   filled in by the rule he picks, so he corrects cells instead of typing every one.
4. **[improve-on — HubFit nutrition]** Totals against coach-set goals, nothing else: no meal
   slots, plans or recipes.
5. **[copy — HubFit messages]** The trainer inbox gets a compose button that starts a thread with
   any client on the roster.
6. **[avoid — HubFit on-demand / community / teams / resources]** None of it, per him.
7. **[keep ours — dark]** He runs everything in dark mode and counts HubFit's light theme against
   it. Whether clients may switch is still open.

From the 2026-10-11 pass:

8. **[copy — copy-on-assign]** A programme's days are copies, not references (#11), and so are a
   client's check-in forms (#52). Ours are references: `workout_assignments` read sets, reps and
   weight live from `workout_template_items` through `template_id` (`lib/coaching-data.ts`), so
   editing a template changes every client's upcoming workout, and a programme cannot give week 3
   different numbers from week 1 — which periodisation (O9) is entirely about. **Decide before
   building Programs:** a programme owns copies of its workouts (HubFit's way), or holds per-week
   overrides on a shared template. *Built 2026-10-12, HubFit's way and one step further: the
   program owns copies of its days, and a client put on it gets copies of those (20261012000001).*
9. **[copy — Macros Target]** One per-client goal of carbs, protein and fat with calories derived
   (HubFit's plan dialog derives them, #25), optionally a rest-day set on chosen weekdays (#28).
   The log shows each day's totals against it and a seven-day "logged" ring (#26). Not asked, so
   not in v1: meal plans, the food-photo journal, micronutrients.
10. **[copy — storefront benefits and coupons]** Each programme on sale gets a benefits checklist,
    and codes come from Stripe promotion codes on Checkout (#32–33). Keep a link per programme for
    his Instagram "challenges", and add one page listing everything he sells (#58).
11. **[copy — start a conversation]** The trainer's "New message" opens a searchable list of every
    client and opens or creates that thread (#37) — O10. Later, a client-context side panel
    (programme week, last check-in, notes; #35). Not groups, broadcast (mass email covers it),
    polls or voice notes.
12. **[copy, plus one field — Tasks]** Text, an optional due date, overdue in red, a count on the
    nav item (#38–39) — O12. Our addition: an optional client, since his to-dos are about clients
    and HubFit makes you write the name into the text.
13. **[improve-on — check-ins, after launch]** Cheap wins on what we already have (ours: text,
    number, scale, yes/no, photo on weekday schedules): a *metric* question that writes the
    client's weight onto their chart (#42), multiple choice (#49), and comparing two check-ins or
    two photo sets side by side (#43–44). Fortnightly and monthly schedules only if he asks.
14. **[copy — a notification matrix for the trainer]** For Phase 4's notification polish: one row
    per event, an email switch and a push switch each (#61). (Message *text* still never goes to
    push or email.)
15. **[keep ours — the client is a web app]** HubFit's client is native-only with a username and
    code (#59); ours installs from a link and signs in by email, which is what lets a stranger buy
    a programme from Instagram and be training minutes later. Worth borrowing for our client home:
    "today" as a short task list — the workout, the check-in — each with its status (#57).
