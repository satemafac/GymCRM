<!-- Sections 1-5: generated 2026-07-06 from a 10-agent vision workflow over 49 client-provided
screenshots (My PT Hub client + trainer views, Vagaro) plus quick Vagaro market research.
Section 6: added 2026-07-06 from a live logged-in walkthrough of the trainer's My PT Hub account.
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