<!-- Generated 2026-07-03 from a 15-agent research workflow: 7 platform researchers,
7 adversarial fact-checkers, 1 synthesis pass. ~180 sources consulted (official pricing
pages, docs, G2/Capterra/Trustpilot, Reddit). Companion docs: PRD.md, build-phases.md -->

# Personal-Training Software Market Synthesis — GymCRM Build Strategy

## 1. Executive Summary

- **The market splits cleanly into two camps that never overlap**: coaching-delivery platforms (My PT Hub, Trainerize, TrueCoach, Everfit, PT Distinction) with weak-to-nonexistent appointment booking, and scheduler-class tools (Acuity, Square Appointments) with zero coaching features. No product serves a hybrid in-person + online trainer in one tool.
- **Not one of the six platforms offers booking requests gated on trainer approval.** Every coaching platform auto-confirms self-bookings or lacks booking entirely; Acuity's official answer is a manual two-appointment-type hack. This is our cheapest, highest-value differentiator.
- **The full session-credit lifecycle (buy pack → auto-deduct on booking → auto-refund on timely cancel → auto-forfeit on late cancel/no-show) exists nowhere natively.** Trainerize comes closest; Acuity and Everfit (beta) get ~80% there with manual steps. Ours can be fully automated in Firestore + Stripe.
- **Multi-location calendars with separate shareable booking links exist only in scheduler-class tools** (Acuity Standard, Square per-location). No coaching platform supports the Frederick-MD vs Vienna-VA setup.
- **True mass email to grouped contact lists is absent from the entire sub-$100 coaching tier** — everyone does in-app broadcast chat and assumes Mailchimp. PT Distinction is the lone partial exception (group email/SMS blasts).
- **The client's white-label economics are validated**: a genuinely own-branded presence costs ~$204/mo (My PT Hub), ~$275/mo+ (Trainerize Studio), or is unreachable below 500 clients (Everfit). Replicating his must-have list via SaaS runs ~$90–216/mo across 2–3 tools and *still* misses booking approval, location links, and credit automation.
- **Acuity's client-app shutdown (Feb 20, 2026, confirmed) is a live market wound** — Acuity's own remedy is "add the scheduler to your home screen," which is exactly the PWA strategy we're executing, done properly with push, offline logging, and a "sessions remaining" counter.
- **Client-side reliability is the category's trust-killer** (My PT Hub crashes and lost sets, TrainHeroic mid-session freezes, TrueCoach failed video uploads). Offline-tolerant workout logging that never loses a set is table stakes for us, not polish.

## 2. Pricing Comparison Table

| Platform | Entry price | Mid tier | White-label / branded-app cost | Notes |
|---|---|---|---|---|
| **My PT Hub** | Starter $25/mo ($22.50 annual), 3 clients | Premium $59/mo ($52 annual), unlimited | $95 **one-time** branded (store listing stays MPH); full white label **$145/mo** on top of Premium ≈ **$204/mo** total | Stripe only; Check-Ins AI +$12/mo; ignore quickcoach.fit's higher figures — official page verified |
| **Acuity (Squarespace)** | Starter $16/mo annual ($20 monthly), 1 calendar | Standard $27/$34, 6 calendars, **packages live here** | Premium $49/$61 removes Acuity branding only — **no client app exists anymore** | Stripe/Square/PayPal all plans; subscriptions Stripe/Square only; client app killed Feb 20, 2026 |
| **ABC Trainerize** | $0 (1 client); Grow $10/mo (2 clients) | Pro 30 $79/mo ($71 annual) | Pro CBA **$169 one-time** (shared Apple listing); true white label = Studio **~$275/mo** + own dev accounts | Add-ons stack: Stripe $10, nutrition $20–45, business $25; realistic solo stack ~$175–200/mo |
| **TrueCoach (Xplor)** | Starter $29.98/mo ($26.34 annual), 5 clients | Standard $69.98/mo ($57.99 annual), 20 clients | Custom branding **included** on Standard+ — but theming only, app stores say "TrueCoach" | **Flat 5% fee on all payments** processed through it; custom pricing starts >50 clients (corrected) |
| **Everfit** | Free (5 clients); Pro $19/mo ($16 annual) | Pro ~$41–79/mo annual at 20–50 clients + add-ons | $75 one-time advanced branding (still Everfit app); true white label = **Enterprise, 500+ clients only** | Add-ons: Autoflow $29, Payments $9, Meals $39; processing 3.15% + $0.30 (marked up); realistic 20-client cost ~$87–126/mo |
| **PT Distinction** | Basic $19.90/mo, 3 clients | Pro $59.90/mo, 25 clients | Branded iOS/Android apps **included free at Pro** ($59.90) — cheapest bundled branding, iOS listing semi-branded | PayPal-native; Stripe only via Zapier/external checkout; no annual discount published |

Broader market anchors: solo trainers with 10–30 clients typically pay **$25–50/mo**; white-label-as-subscription runs **$99–250/mo** (Kahunas $99 cheapest true white label; WeStrive $175; Exercise.com $300–500+).

## 3. Feature Matrix vs Our Requirements

| Capability | My PT Hub | Acuity | Trainerize | TrueCoach | Everfit | PT Distinction |
|---|---|---|---|---|---|---|
| **Check-ins / async accountability** | **Yes** — best-in-class forms, auto-sync photos | **No** — intake forms at booking only | **Partial** — new Sept 2025, 10-question cap | **Partial** — habits/macros, no structured forms | **Yes** — tasks, forms, habit streaks | **Yes** — benchmark form builder, recurring |
| **Actual-vs-prescribed logging** | **Yes** — per-set, PB tracking | **No** — no training features | **Yes** — set-by-set, %1RM progression | **Yes** — lighter free-text results box | **Yes** — custom fields incl. RPE | **Yes** — but no inline last-session data |
| **Supersets / pairing** | **Yes** — can't reorder inside group | **No** | **Yes** — supersets and circuits | **Yes** — one-click link icon | **Yes** — giant sets 3+ supported | **Yes** — giant/tri-sets, bulk variables |
| **Curated small exercise library** | **No** — 8,000-item library unhideable | **No** — no library exists | **Yes** — stock library fully disableable | **Yes** — own library, YouTube/Vimeo links | **Yes** — system exercises hideable | **Partial** — custom possible, 1,000+ default |
| **Booking w/ trainer approval** | **No** — self-bookings auto-confirm | **Partial** — manual two-type workaround | **No** — auto-confirm, third-party patch | **No** — no booking engine at all | **No** — only coach can book | **No** — trainer-pushed calendar only |
| **Multi-location calendars + links** | **No** — location is event field | **Yes** — per-calendar links, 6 on Standard | **No** — no public booking links | **No** — no appointment calendar | **No** — no booking system | **No** — no booking system |
| **Session package credits** | **Partial** — manual deduct 1:1, no cancel logic | **Partial** — code-based, manual forfeit | **Yes** — auto-deduct, cancel-window logic | **No** — subscriptions/invoices only | **Partial** — beta ledger, coach-booked only | **No** — packages without credit ledger |
| **One-off program sales ($10–50)** | **Yes** — packages auto-deliver programs | **No** — services only, no digital goods | **Yes** — one-time product + auto-assign | **No** — no self-serve public checkout | **Yes** — Sequences auto-provision | **Partial** — PayPal/external Stripe plumbing |

## 4. Per-Platform Verdicts

### My PT Hub
- **Copy**: the check-in architecture (form builder, recurring windows, photos/measurements auto-syncing to the client profile, not buried in chat); credits-as-currency packages bundling programs + sessions + subscriptions; broadcast/scheduled messaging to client groups.
- **Exploit**: app instability and lost logged sets; the unhideable 8,000-exercise library (his "75 crunch variations" complaint is structurally unfixable there); manual 1:1 credit deduction and zero cancel-timing automation; ~$204/mo for true own-brand.
- **Relevance**: the feature-completeness benchmark to beat on check-ins — and note his superset belief is stale; MPH *does* have them (with reorder friction we can beat).

### Acuity Scheduling
- **Copy**: the package-credit state machine (buy → deduct → auto-restore on cancel → forfeit on no-show); per-location shareable booking links (`/book/frederick`, `/book/vienna`); scheduling limits (minimum notice, cancel cutoffs, block-outs).
- **Exploit**: dead client app (his clients literally cannot see sessions remaining on their phones); no native approval flow after years of forum demand; code-redemption UX instead of an account-native balance.
- **Relevance**: the tool he's fleeing — our migration target for appointment types, two location calendars, cancellation policy, and open package balances.

### ABC Trainerize
- **Copy**: the session-pack engine almost verbatim (auto-deduct at booking, client-visible balance, configurable cancellation window deciding refund vs forfeit); disable-the-stock-library philosophy; purchase-triggered program auto-delivery.
- **Exploit**: check-ins arrived only Sept 2025 and are capped (10 questions, no photos in-form); no approval-gated booking, no public per-location links, no client web calendar; add-on stacking and per-client price jumps drive churn.
- **Relevance**: the market leader whose credit mechanics we adopt and whose check-in weakness and native-app-only lock-in we attack.

### TrueCoach
- **Copy**: the fastest workout-builder ergonomics in the category (type-ahead search over a small personal library, one-click superset linking, circuit blocks); the one-video-link-per-exercise model; per-exercise history and 7/30/90-day compliance rate.
- **Exploit**: zero scheduling, zero session credits, zero public program checkout — its reviewers ask for exactly our client's needs #1, #3, #4, #6; the flat 5% payment skim (~$75 on a $1,500 pack) versus our plain Stripe rates.
- **Relevance**: proof our curated-library + superset UX spec is the loved pattern; its holes are literally our feature list.

### Everfit
- **Copy**: the Session Credits ledger design (expiring batches, deduct-soonest-first, Early vs Late Cancel outcomes, full audit trail) — then wire it to client-initiated bookings, which Everfit cannot do ("only the Owner can book sessions"); the task/photo/form check-in trio with day-of push reminders; Sequences for paid program auto-provisioning.
- **Exploit**: no client booking at all; broadcast messaging locked to the $88+/mo Studio plan, in-app only, 3-message cap; white label unreachable below 500 clients; add-on sprawl and payment markup.
- **Relevance**: the best design documents to crib from (credits ledger, check-ins) attached to a platform architecturally unable to serve an appointment-based hybrid trainer.

### PT Distinction
- **Copy**: the two-tier check-in system (light questionnaire + rich form builder) with recurring schedules and submission alerts; group-based email/SMS/app blasts with placeholder personalization (the closest thing to "email all Maryland clients"); bulk acute-variable entry in the program builder.
- **Exploit**: no booking engine, no credit ledger (its own blog recommends 13 external booking tools); Stripe second-class behind PayPal; no inline last-session performance while logging (years-requested); clunky trainer mobile.
- **Relevance**: shows branded apps can be bundled cheaply ($59.90 with apps included) — our price anchor — while proving even the check-in category leader whiffs on scheduling and credits.

## 5. Market Gap Analysis

**Nobody serves the solo hybrid (in-person + online) trainer.** Every coaching platform is architected for async remote program delivery; every scheduler is coaching-blind. The specific unserved combination:

1. **Approval-gated booking**: absent from all six platforms and from the wider survey (FitSW, Hevy Coach, CoachRx, Coach Catalyst). Only Square Appointments and manual Acuity hacks offer pending-approval — with zero coaching features attached.
2. **Full credit lifecycle automation**: auto-deduct + timely-cancel refund + late-cancel/no-show forfeit as a configurable policy exists **nowhere**. Every implementation leaves at least one step manual.
3. **Multi-location booking links + a coaching app**: multi-location is scheduler-only territory (and priced per location at Square: $49/mo each); no coaching platform has the concept.
4. **Mass email to location-segmented lists**: the entire sub-$100 tier does in-app push, not email. PT Distinction's group blasts are the lone partial exception.
5. **PWA delivery**: literally nonexistent in this market. Every branded option is a native app-store rental at $99–250/mo recurring, and the app-store path requires D-U-N-S numbers, developer accounts, and 4–6 week publish cycles.

The closest SaaS assemblage of his top-4 needs is **three subscriptions** (Square + Hevy Coach + Coach Catalyst, ~$90–115/mo) and three logins for his clients — with no shared brand and still no automated forfeiture.

## 6. Positioning Recommendation

Position the build as **"the hybrid trainer's own platform"** — not a Trainerize clone, but the missing intersection:

- **Lead with check-ins** (his #1): a first-class check-in object — structured form + food/activity photos + freeform notes + trainer reply in one timeline, with recurring windows and push reminders. Copy MPH/Everfit/PTD's proven pattern; beat Trainerize's 10-question, no-photo cap.
- **Own the booking wedge**: request → trainer approves/declines → credit deducts, with two location calendars (`/book/frederick`, `/book/vienna`), each with its own shareable link and block-outs. This feature pair exists nowhere and is trivial in a custom Firestore build.
- **Ship the industry's first complete credit state machine**: Everfit's ledger design + Trainerize's cancellation window + full automation of forfeiture. Configurable policy window, visible balance on the PWA home screen, audit trail.
- **Curated-only exercise library**: his list, one video link each (YouTube unlisted embeds — no video infra), supersets as reorderable first-class pairings, prescribed values pre-filled for the client to edit into actuals, last-session performance inline.
- **Real email**: SendGrid campaigns to location/tag-grouped lists — a genuine differentiator at any price point in this market.
- **Economic pitch**: matching his list via SaaS costs ~$90–216/mo forever, still misses three hard requirements, and brands his business under someone else's app store listing. The PWA is owned, installable, offline-tolerant, and has no per-month platform rent — clearing his "$50/mo to ride another trainer's app" objection by construction.
- **Reliability as a feature**: offline-queued Firestore writes for workout logging; never lose a set. The category's worst reviews are all about exactly this.

## 7. Future Multi-Tenant Pricing Benchmark

If the platform is later sold to other trainers:

- **Market-cleared solo price band**: $25–50/mo for 10–30 clients (Hevy Coach $25, CoachRx $29, FitSW-class $19–29, MPH Starter $25); $50–90/mo at 30–60 clients (Trainerize Pro 15–30 $50–79, TrueCoach Standard $70, PTD Pro $59.90).
- **The white-label premium**: bundled branding commands $59.90 (PTD, semi-branded) to $99 (Kahunas, cheapest true white label) to $145–275/mo (MPH/Trainerize add-on paths). A branded **PWA** (no app-store overhead, instant deploy) can undercut all of these.
- **Recommended structure**: flat **$39–49/mo unlimited clients** with everything included — deliberately anti-add-on, since add-on sprawl (Everfit) and per-client tier jumps (Trainerize) are the top documented churn drivers. A branded-PWA tier at **$79–99/mo** undercuts Kahunas' $99 native white label while shipping in days, not 4–6 weeks.
- **Do not take a payment skim**: TrueCoach's 5% and Everfit's 3.15%+$0.30 markup are loudly resented; "your own Stripe account, standard rates" is a stated selling point. CoachRx's real total is ~4.9%+$0.30 (see corrections) — the "low processing" positioning in this market is mostly illusory, which strengthens a no-skim pitch.
- **Ceiling check**: the hybrid feature set (booking approval + location links + credit automation) replaces both a scheduler ($27–49/mo) and a coaching platform ($50–90/mo), supporting a defensible $49–79/mo blended price even before branding.

## 8. Corrections Log

Claims where fact-checking overturned or materially adjusted the research:

1. **TrueCoach custom-pricing threshold** — Research said custom pricing kicks in above ~250 clients. **Corrected**: the official pricing page says contact-sales pricing begins above **50 clients** (the top published tier). No source supports 250.
2. **FitSW as a stable budget benchmark** — Research cited FitSW's $19–49/mo tiers as proof session credits are feasible cheaply. **Corrected**: FitSW has been **acquired by MacroActive and rebranded VIP.Coach**; pricing figures remain live but brand, roadmap, and price continuity are uncertain. The feasibility point stands; the benchmark should not be quoted without this caveat.
3. **CoachRx "low 2% processing"** — Research listed 2% processing as a below-market strength. **Corrected**: per CoachRx's own fee docs, the 2% is a **platform fee stacked on top of Stripe's standard 2.9% + $0.30**, totaling ~4.9% + $0.30 — above-market, not below. (This strengthens our no-skim positioning.)
4. **Everfit mid-ladder Pro pricing** — Verification's fresh fetch showed $100/mo (50 clients) and $133/mo (100 clients) annual, higher than the $79/$117 ladder the research used. Entry, 20-client, 300-client, and all add-on figures cross-check cleanly; re-read the live slider before quoting 50/100-client Pro figures.
5. **My PT Hub promo nuance (minor)** — The intro discount is 50% off first 2 months on monthly billing ($29.50) and 70% off on annual ($15.60), not a blanket 70%. The $15.60 figure itself is correct.
6. **My PT Hub pricing conflict resolved in research's favor** — quickcoach.fit's much higher figures (Premium $105/$90, white label $225/mo) were contradicted by two independent fetches of the official pricing page; the official figures used throughout this document are verified authoritative.
7. **Client-belief correction (research corrected the client, verification confirmed)** — My PT Hub **does** support supersets/giant sets/circuits; his belief is stale. The real MPH gaps justifying the build are the unhideable library, no booking approval, no location links, and manual credit lifecycle — pitch on those, not supersets.

---

# Appendix — Per-Platform Research Detail

## My PT Hub

**Pricing:** CONFIRMED from official pricing page (fetched July 2026, prices displayed in USD): Starter $25/mo flexible or $22.50/mo on annual billing (3 clients, 50 workouts, 50 nutrition plans); Premium $59/mo flexible or $52/mo annual (unlimited clients/workouts/nutrition; running a '70% off first 2 months' promo = $15.60/mo intro on annual); Ultimate $215/mo flexible or $195/mo annual (Premium + all add-ons bundled + 5 extra trainers + concierge support). Add-ons: Custom Branded App $95 ONE-TIME (your icon/branding inside an app still listed under My PT Hub in the stores); Full White Label App $145/MONTH on top of Premium (own App Store/Google Play listings under trainer's business name, ~4-6 week setup, requires own developer accounts + D-U-N-S); additional trainers $10/mo each; Check-Ins AI $12/mo; Zapier $19/mo. 30-day free trial, no card required. CONFLICT NOTE: quickcoach.fit (a competitor's comparison page claiming 'official rates as of May 2026') lists much higher figures (Premium $105/$90, Ultimate $329/$309, white label $225/mo, branded app $145) — this contradicts two direct fetches of mypthub.net/pricing; treat the official page figures as authoritative, but be aware pricing may vary by region/currency (My PT Hub is UK-based). Payments to the trainer run through Stripe only, standard Stripe fees apply.

**Strengths:**
- Price-to-feature ratio: unlimited clients, workouts, nutrition, check-ins, scheduling, and Stripe payments for $52-59/mo — among the cheapest all-in-ones (CONFIRMED official pricing)
- Check-ins are genuinely mature: form builder, automated recurrence with windows, photo/measurement auto-sync to client profile, and an AI response drafter add-on
- Workout builder does support supersets/giant sets and circuits, with per-exercise tempo/1RM/rep-range metrics and full actual-vs-prescribed logging plus PB tracking
- Proprietary 8,000+ HD exercise video library plus unlimited custom exercises via upload/YouTube/Vimeo
- Packages engine covers one-off AND recurring Stripe billing and can auto-deliver programs on purchase (passive-income one-off program sales work)
- Broadcast + scheduled + automated in-app messaging to groups or all clients
- Included nutrition suite (650k verified food DB, barcode scanner, macro targets, MyFitnessPal/Apple Health/Fitbit/Google Fit integrations)
- Strong aggregate ratings: 4.6/5 Capterra (~3,197 reviews), 4.5/5 Trustpilot (~3,000 reviews), with responsive support frequently praised
- Cheap partial branding: $95 one-time custom-branded app is far below competitors' branded-app pricing

**Weaknesses / user complaints:**
- App stability: crashes, glitches, slow loading and lost/unsaved data — 'bugs and issues disrupt workflows, cause crashes, and result in lost or unsaved client data' (Capterra/G2 review aggregation); PT Pioneer notes slowness is 'particularly problematic during in-person sessions'
- Bloated, hard-to-search exercise library — users report exercise search 'can be challenging, particularly when looking for specific exercises' (Capterra/G2); no documented way to hide the stock library and use only a curated list
- Superset UX friction: cannot re-arrange exercises inside a group/superset without ungrouping and regrouping (official support doc)
- Billing misconduct reports on Trustpilot: charges resuming months after cancellation, refusal to remove card details or refund, copy-paste support responses on refund requests
- Stripe-only payments with complaints about high fees, slow transfers, confusing setup, and difficult subscription management (Trustpilot/Capterra)
- Chat reliability: voice messages frequently fail to send or record as 0 seconds (Software Advice reviews)
- No true email/newsletter capability — reviewers list newsletters among missing features (Software Advice); broadcast is in-app chat only, no SMS
- Overwhelming, unintuitive interface — 'chaotic organization', desktop experience subordinate to mobile (PT Pioneer 2026 review)
- Manual session deduction for trainer-booked 1:1 sessions creates admin and error risk (official support docs)
- No visible micronutrient data for trainers in the nutrition module (G2/Capterra)
- Reddit sentiment could not be sampled: repeated searches for r/personaltraining threads on My PT Hub returned no indexed results via the available search tool — absence of data, not absence of complaints

**Gaps vs our trainer's needs:**
- (Need 3 - FINAL APPROVAL) No documented booking-request/approval workflow: clients booking into open availability auto-confirm. Trainer cannot gate every booking behind his approval — fails his hard requirement (inference from feature docs + marketing; no approval feature found anywhere)
- (Need 3 - MULTI-LOCATION) No multiple location calendars with separate shareable booking links; one calendar per trainer, location is just a per-event field — fails his Frederick MD vs Vienna/N.VA setup
- (Need 4 - CREDITS) Credit auto-deduction only fires when clients self-book Events; trainer-booked 1:1 Sessions require MANUAL deduction after the session; no automated timely-cancel refund vs late-cancel/no-show forfeiture logic — his exact credit-lifecycle spec is unmet
- (Need 5 - MASS EMAIL) Broadcast is in-app chat to groups, not real email campaigns to grouped contact lists; no newsletters, no SMS — partial fail
- (Need 2 - CURATED LIBRARY) The 8,000-exercise stock library cannot be hidden or pruned to a small curated list; his '75 crunch variations' bloat complaint is structurally unfixable inside MPH (no hide-library option found)
- (Need 2 - SUPERSETS) Contrary to his belief, supersets/circuits DO exist — but with a clunky can't-reorder-inside-group limitation; his information is stale, worth telling him
- (Pain point - $50/mo) True own-brand presence costs ~$204/mo ($59 Premium + $145/mo white label); even plain Premium at $52-59/mo crosses his stated refusal to pay ~$50/mo to ride another company's app — the $95 one-time branded app still ships under My PT Hub's store listing
- (Need 6 - ONE-OFF SALES) Largely met (one-off Stripe packages auto-delivering programs), though it's unclear whether a non-client cold lead can purchase without first being onboarded as an MPH client account (unconfirmed)
- (Need 1 - CHECK-INS) Mostly met and actually best-in-class here — the main caveats are that automated check-ins require the Premium tier and AI-assisted responses cost an extra $12/mo

**Key takeaways for our build:**
- COPY the check-in architecture — it is the strongest expression of our client's #1 need on the market: trainer-defined form with mixed question types, scheduled recurrence with an open 'check-in window', push/email prompt, and submitted photos/measurements auto-syncing into the client's progress profile rather than living in a chat thread
- COPY the credits-as-currency model (packages contain sessions/credits; balances visible to client and trainer; gifting supported) but FIX what MPH leaves manual: auto-deduct on booking for ALL session types, auto-refund on timely cancellation, auto-forfeit on late cancel/no-show per a configurable policy window — this is a genuine differentiator our Stripe+Firestore build can own
- COPY packages that bundle a program + sessions + subscription with one-off OR recurring Stripe billing and auto-delivery on purchase — this pattern directly serves both his $500-2,000/mo packages and $10-50 one-off programs
- BUILD the two things MPH structurally lacks that he ranked high: booking requests gated on trainer approval, and per-location calendars (MD vs VA) each with its own shareable booking link and block-out times
- AVOID the giant exercise library: validate his curated-list instinct — a small trainer-owned library with one video link per exercise sidesteps MPH's most-mocked flaw and its broken exercise search
- Supersets must be first-class AND reorderable in place — MPH has supersets but the ungroup-to-reorder friction is a cheap UX win for us
- Do real grouped mass email (SendGrid, e.g. 'all Maryland clients') — MPH's in-app broadcast + missing newsletters shows the gap; email reaches clients who ignore app pushes
- Client-side reliability is the trust-killer in this category (MPH: crashes, lost logged sets, 0-second voice notes) — our PWA must make workout logging offline-tolerant and never lose a logged set
- Pricing context for the pitch: matching his entire must-have list on MPH costs $59/mo + $145/mo white label + $12/mo Check-Ins AI ≈ $216/mo and STILL misses booking approval, multi-location links, and credit-lifecycle automation — that is the economic case for the custom build; also correct his stale belief that MPH lacks supersets so the build is justified on the real gaps, not that one
- Data caveat: official mid-2026 USD pricing confirmed directly from mypthub.net/pricing; a competitor comparison page (quickcoach.fit, May 2026) publishes materially higher numbers — if pricing matters in a client-facing deck, screenshot the official page; Reddit-specific sentiment was not retrievable via search and remains unsampled

**Verification assessment:** The research is highly reliable on its load-bearing claims. All six verified claims held up against fresh primary sources: (1) the full pricing ladder ($25/$22.50, $59/$52, $215/$195, 30-day no-card trial) was re-derived exactly from a fresh July 2026 fetch of mypthub.net/pricing, validating the research's decision to treat quickcoach.fit's higher figures as wrong; (2) the two-tier branding model ($95 one-time branded app vs $145/mo full white label with own store listings, DUNS, 4-6 weeks) is confirmed on both the pricing and white-label pages, so the ~$204/mo own-brand math is sound; (3) the superset-presence correction is right — supersets/giant sets exist per official support article 360033188874, including the verbatim cannot-reorder-inside-group limitation; (4) the no-booking-approval absence claim and (5) the cannot-hide-stock-library absence claim both survived adversarial searches for contrary evidence, with the library claim additionally backed by explicit user complaints that the library cannot be disabled; (6) the manual credit deduction for trainer-booked 1:1 sessions is quoted verbatim in official support docs, and no credit auto-refund/forfeiture automation could be found. Caveats: the two pure-absence findings (booking approval, cancel-timing credit automation) rest on absence-of-evidence after active search rather than vendor statements — features could exist undocumented, though marketing pages would very likely advertise a booking-approval mode if it existed (competitors advertise theirs). Minor nuance: the current promo is 50% off first 2 months on flexible Premium ($29.50) and 70% off on annual ($15.60), slightly different from the research's blanket '70% off' framing, but the $15.60 annual intro figure is correct. The economic case in the research (~$216/mo to approximate the must-have list while still missing booking approval, multi-location links, and credit automation) is arithmetically and factually supported by the verified figures.

**Selected sources:**
- https://www.mypthub.net/pricing/
- https://www.mypthub.net/features/workout-features/
- https://www.mypthub.net/features/calendar-features/
- https://www.mypthub.net/features/nutrition-features/
- https://www.mypthub.net/features/chat/
- https://www.mypthub.net/features/white-label/
- https://www.mypthub.net/features/habit-tracker/
- https://support.mypthub.net/hc/en-us/articles/360033188874-Giant-set-and-super-set-in-workouts

## Acuity Scheduling (Squarespace)

**Pricing:** Current (fetched from acuityscheduling.com/signup.php, July 2026): plans were recently renamed from Emerging/Growing/Powerhouse to Starter/Standard/Premium. Starter: $16/mo billed annually or $20/mo month-to-month — 1 calendar, payments (Stripe/Square/PayPal), email reminders, custom intake forms. Standard: $27/mo annual or $34/mo monthly — up to 6 calendars, SMS reminders, PACKAGES/gift certificates/subscriptions/memberships (minimum tier our trainer needs, since packages live here). Premium: $49/mo annual or $61/mo monthly — up to 36 calendars, HIPAA BAA, removes "Powered by Acuity" branding, multiple staff/location time zones, custom API + CSS. Enterprise: custom pricing. 7-day free trial, no credit card; annual billing is ~20% off. Prices exclude tax; payment-processor fees (Square/Stripe ~2.9% + $0.30) are on top.

**Strengths:**
- Best-in-class configurable scheduling for the price: per-type availability, minimum-notice and cancel/reschedule cutoffs, block-out times, time-zone handling
- Per-calendar/per-location shareable direct booking links (yourname.as.me/Location) — exactly matches the Maryland vs Virginia requirement, on the $27-34/mo Standard tier
- Package/credit mechanics are genuinely solid for a generic tool: session-count packages restricted to specific appointment types, optional expiry, automatic credit restore on cancellation unless marked no-show
- Supports Square AND Stripe (plus PayPal) on all tiers, so the trainer's existing Square flow keeps working and a Stripe migration is trivial
- Subscriptions/memberships with per-cycle credits via Stripe or Square cover recurring-revenue packages
- Web client accounts let clients see past/upcoming appointments and remaining package balances without any app
- Cheap and reliable core: $16-34/mo total, unlimited appointments, 4.7/5 on G2 for feature satisfaction
- HIPAA BAA available at Premium tier if health data ever matters

**Weaknesses / user complaints:**
- Client-facing mobile app discontinued — official help center: 'As of February 20, 2026, the Acuity Scheduling Client mobile app is no longer available for download'; replacement is just mobile browser + home-screen bookmark (help.acuityscheduling.com article 16676869345805). This is our trainer's stated pain and it is real and permanent.
- Customer support degraded post-Squarespace: Trustpilot (3.7/5 'Average'; some 2025 snapshots as low as ~2.6) reviewers report AI-only support, no phone number, 'help is pretty much non-existent' when things break (trustpilot.com/review/acuityscheduling.com)
- Reminder reliability complaints since the Squarespace takeover: clients not receiving confirmation/reminder emails and texts, causing lost revenue (Trustpilot reviews)
- Confusing back end: Capterra/Trustpilot reviewers say the admin UI is unintuitive with 'features buried in weird places' and is hard for older clients (capterra.com/p/191978/Acuity-Scheduling/reviews)
- No booking approval: appointments confirm instantly; Acuity's own docs prescribe a clunky two-appointment-type manual workaround (help article 16676926555533 + Squarespace forum threads asking for this feature)
- One code per appointment; packages are code-based rather than account-native, so the client experience is 'coupon code redemption', not 'my sessions balance'
- Late-cancel/no-show credit forfeiture is manual (trainer must mark no-show); no automated policy engine
- Note: I could not find personal-trainer-specific Reddit threads on Acuity in r/personaltraining via search — the complaint themes above are from Trustpilot/Capterra and Squarespace forums

**Gaps vs our trainer's needs:**
- Need #1 (check-ins/accountability): completely absent — no async check-ins, notes, or two-way messaging. Zero coverage of his most-wanted feature.
- Need #2 (workout delivery with actual-vs-prescribed logging, supersets, curated video library): completely absent. Acuity has no training-content features at all.
- Need #3 (scheduling with trainer FINAL APPROVAL): multi-location links and block-outs are excellent, and clients can see past/upcoming appointments via web client accounts — but there is no native request/approve flow, only the manual two-appointment-type hack. Partial coverage.
- Need #4 (package/credit tracking): closest match in Acuity — 10-pack for $1,500 with auto-restore on cancel works, and no-show marking forfeits the credit — but forfeiture is manual, deduction is code-based rather than silent, only one code per appointment, and 'sessions remaining' visibility requires the client to log in or run a code-balance check. Strong partial coverage; this is the feature whose mechanics we should study.
- Need #5 (mass email to grouped lists like 'all Maryland clients'): not built in; requires Mailchimp-style integration plus manual segmentation outside Acuity.
- Need #6 (selling $10-50 one-off workout programs behind a paywall): Acuity sells services/packages/subscriptions, not digital products; would require adding a Squarespace site subscription on top.
- Later need (nutrition/macros): absent.
- Client mobile experience: the discontinued client app is exactly why his clients can no longer see remaining sessions/upcoming appointments on their phones without a browser login — confirmed discontinued Feb 20, 2026.

**Key takeaways for our build:**
- COPY the package-credit state machine but make it account-native and automatic: Acuity's proven model is (buy pack -> credits -> deduct on booking -> auto-restore on timely cancel -> forfeit on no-show). Our build should remove its two weaknesses: attach credits to the client account (no codes to type, no one-code-per-booking limit) and AUTOMATE late-cancel forfeiture from the cancellation-window policy instead of requiring manual no-show marking.
- The client-app discontinuation validates our PWA strategy: Acuity itself now tells clients to 'add the scheduler to your home screen.' Squarespace killed the native client app rather than maintain it — a white-label PWA showing upcoming sessions and a big 'X sessions remaining' counter directly fixes the trainer's pain and needs no app store.
- COPY per-location shareable booking links: yourname.as.me/Frederick vs /Vienna is a proven, simple pattern — implement as /book/frederick and /book/vienna routes each bound to its own availability calendar.
- BUILD what Acuity refuses to: a native booking-request -> trainer-approval flow. Squarespace forum threads show years of unmet demand; Acuity's official answer is a manual two-appointment-type hack. This is a cheap differentiator for us.
- Make 'sessions remaining' zero-effort for clients: Acuity buries it behind a client-account login or a code-balance checker. Surface it on the PWA home screen and in booking confirmations.
- Price anchor: the trainer needs Acuity Standard ($27-34/mo) for packages; Premium white-label is $49-61/mo. Our platform replacing Acuity + a hypothetical My PT Hub-type tool justifies itself well under his 'won't pay $50/mo for someone else's app' threshold.
- AVOID Acuity's post-acquisition failure modes: silent email/SMS reminder failures and unreachable support are its top Trustpilot complaints — invest in notification delivery observability (e.g. SendGrid/Twilio delivery webhooks + retry alerts) from day one.
- Stripe-or-Square-only for subscriptions confirms our Stripe subscription plan is the industry-standard approach; also keep Square compatibility in mind for migrating his existing payment history/clients.
- Do not treat Acuity as a competitor for coaching features — it has none. The realistic scenario is the trainer keeps Acuity habits; our migration path should import his appointment types, two location calendars, cancellation-window policy, and outstanding package balances.

**Verification assessment:** The research is highly accurate and well-sourced. All six load-bearing claims verified against primary sources (live acuityscheduling.com pricing page and official help-center articles fetched directly via the Zendesk API): the Starter/Standard/Premium pricing at $16-61/mo with packages gated to Standard+, the exact Feb 20, 2026 client-app discontinuation quote, the absence of a native booking-approval flow (the official article still prescribes the two-appointment-type manual workaround), the code-based package mechanics including one-code-per-appointment and auto-restore-on-cancel/forfeit-on-no-show, the Stripe/Square/PayPal-on-all-plans with subscriptions restricted to Stripe/Square, and the absence of both mass-email and workout features. Both ABSENCE claims survived adversarial searches for contrary evidence. Two minor nuances: (1) the plan rename from Emerging/Growing/Powerhouse is corroborated only by third-party 2026 pricing articles, not an official changelog, though prices and features map identically; (2) the Squarespace Email Campaigns integration can segment on Acuity appointment data, slightly softening the 'no native way to segment clients' framing — segmentation is possible within the Squarespace family, just not inside Acuity and only with an additional paid product. Neither nuance changes any product or pricing decision the research supports. The strategic conclusions (copy the package state machine but make it account-native, build native booking approval, PWA replacing the dead client app, price under the ~$50/mo threshold) rest on verified facts.

**Selected sources:**
- https://acuityscheduling.com/signup.php
- https://help.acuityscheduling.com/hc/en-us/articles/16676869345805-How-clients-use-the-Acuity-Scheduling-Client-mobile-app
- https://help.acuityscheduling.com/hc/en-us/articles/16676947677325-Packages-gift-certificates-and-subscriptions-overview
- https://help.acuityscheduling.com/hc/en-us/articles/29268134579085-Redeeming-package-gift-certificate-or-subscription-codes
- https://help.acuityscheduling.com/hc/en-us/articles/16676883484813-Creating-and-editing-packages
- https://help.acuityscheduling.com/hc/en-us/articles/28615820183309-Creating-subscriptions
- https://help.acuityscheduling.com/hc/en-us/articles/16676914206477-Payment-processors-you-can-connect-to-Acuity
- https://help.acuityscheduling.com/hc/en-us/articles/16676926555533-Manual-appointment-confirmation-and-waitlists-in-Acuity-Scheduling

## ABC Trainerize (Trainerize, acquired by ABC Fitness)

**Pricing:** Current as of July 2026, from the official pricing page (fetched directly): Basic $0 (1 client); Grow $10/mo ($9/mo annual, up to 2 clients, adds AI Workout Builder); Pro tiers scale by client count — Pro 5 $25/mo ($23 annual), Pro 15 $50/$45, Pro 30 $79/$71, Pro 50 $135/$122, Pro 75 $180/$162, Pro 100 $225/$203, Pro 200 $250/$225; Studio Plus $275/mo ($248 annual, up to 500 clients/location); Studio Max $380/mo ($342 annual, up to 1,000 clients/location); Enterprise custom. Add-ons (Grow/Pro only; all included in Studio): Stripe Payments $10/mo, Video Coaching $10/mo, Advanced Nutrition Coaching $20/mo (Grow–Pro 15) or $45/mo (Pro 30–200), Business tools $25/mo. Custom Branded App: Pro-level CBA is a $169 one-time fee (custom iOS icon, own Google Play listing, but SHARED Apple App Store listing, themed nav bar); Studio-level CBA (own Apple listing, themed in-app UI, API access) is included with Studio but requires your own Apple Developer account ($99/yr) plus a D-U-N-S number and legal entity (LLC/corp). 30-day free trial, no credit card. Third-party analyses (coachingportal.io, verified June 2026; fitbudd) estimate a realistic solo-coach stack at 50 clients runs $175–$200/mo once add-ons are included. Note: per-client-count pricing means the bill automatically jumps as the roster crosses thresholds.

**Strengths:**
- Session pack / credit engine is exactly the desired mechanic: auto-deduct on booking, client-visible remaining sessions, cancellation-window-based credit refund vs forfeit — the most complete implementation among mainstream platforms (help.trainerize.com session-pack articles).
- Workout delivery is deep: supersets/circuits, actual-vs-prescribed set-by-set logging, %1RM progression, and the ability to disable the stock library and run a small curated custom library with YouTube-linked videos — directly answers the My PT Hub bloat complaint.
- Massive ecosystem maturity: Stripe-native payments, one-time product sales with auto program delivery, automations, integrations (MyFitnessPal, Fitbit, Withings, Zapier), AI workout builder on all paid plans.
- Habit coaching with streaks/badges plus progress photos and meal-photo journaling gives real between-session accountability surface.
- Cheap entry: $0 for 1 client, $10/mo for 2, 30-day free trial — very low barrier to trial.
- High headline ratings: G2 ~4.8/5, Capterra ~4.5/5 (691 reviews) — brand trust and client familiarity with the app.

**Weaknesses / user complaints:**
- Trustpilot rating is only ~3.2/5 with recurring billing complaints: wrongful charges, being charged for a year despite screenshots proving system errors with only ~$12 credits offered, and cancellation flows that failed until users disputed via credit card (trustpilot.com/review/trainerize.com).
- Quality decline since ABC acquisition is a repeated theme: 'nothing but bugs started to appear' after the ABC rebrand, 'dated and absolutely useless since it has been taken over by ABC' (Trustpilot/Capterra reviews surfaced via search; ptpioneer.com and promealplan.com reviews echo bug increase).
- Trainer-side web UI called clunky and unintuitive; navigating between pages and referencing a previous program while building a new one is painful (G2/Capterra review summaries).
- MyFitnessPal sync issues are a chronic complaint ('constantly a pain', repeated support tickets) — relevant since MFP is the free path to macro tracking (Capterra reviews).
- Add-on stacking inflates real cost: nutrition, payments, video coaching, business tools are all separate; third-party breakdowns put a realistic solo setup at $175–200/mo at 50 clients (coachingportal.io verified June 2026; fitbudd.com — note both are competitors, treat figures as directional).
- Per-client pricing tiers force automatic price jumps as your roster grows, a stated reason coaches leave (fitbudd/assistantcoach roundups).
- Structured check-in forms arrived only Sept 2025, capped at 10 questions/4 types, no in-form photo attachments — years behind competitors; the workaround era (Google Forms + Zapier) is well documented in their own idea forum.
- Reporting/analytics for client progress and business metrics called inadequate on both G2 and Capterra.
- Caveat: Reddit (r/personaltraining) is blocked to our crawler; Reddit-specific complaint threads could not be directly verified this session.

**Gaps vs our trainer's needs:**
- Check-ins (need #1): habit tracking is tap-to-complete only ('did you do it'), not rich async check-ins; Check-In Forms are new, capped at 10 questions, no photo/meal attachment inside the form, single-form customization still rolling out. No unified 'what they ate + activity + two-way notes' thread — that data is scattered across MFP sync, meal photos, habits, and chat.
- Scheduling approval (need #3): client self-booking auto-confirms; there is NO trainer final-approval step natively. No public shareable booking link per location — self-booking is in-app for existing clients only, and Pro tier has no concept of two location calendars (MD vs VA) with separate links.
- Client web experience: clients cannot even view their calendar on the web — everything assumes the native app store apps, which is the opposite of the PWA/no-app-store approach we're building. His Acuity pain (clients lost visibility of sessions remaining) is solved by Trainerize, but only inside a native app.
- White-label (his '$50/mo to ride another trainer's app' objection): Pro CBA at $169 one-time still leaves you on a SHARED Apple App Store listing; a genuinely own-branded app requires Studio (~$275/mo, i.e., $3,300+/yr) plus a legal entity, D-U-N-S number, and $99/yr Apple account — far past his tolerance.
- Mass email (need #5): mass messaging is in-app push/chat, not real email campaigns to grouped contact lists like 'all Maryland clients'; no client segmentation by location for email; needs Mailchimp/Zapier bolt-on.
- Session packs cannot be sold as recurring subscriptions (one-time only); recurring revenue requires separate subscription products, so a 'monthly 4-session package with rollover' hybrid isn't native.
- Payments require a $10/mo add-on on the tiers he'd realistically buy (Grow/Pro), and nutrition macro auto-lookup either depends on the flaky MyFitnessPal sync or a $20–45/mo add-on.

**Key takeaways for our build:**
- COPY the session-credit model verbatim: credits auto-deduct at booking, client-visible balance, trainer-configurable cancellation window that decides refund vs forfeit, plus manual credit adjustment (Trainerize was late to add this and users begged for it in the idea forum).
- COPY the ability to log actual vs prescribed per set with superset grouping, and the 'disable the big library' philosophy — ship ONLY the trainer's curated exercise list with a video link per exercise; this is a stated differentiator vs both Trainerize's 1,000+ stock library and My PT Hub's bloat.
- EXCEED on check-ins: Trainerize's biggest historical hole (10-question form, no photos in-form, no unified thread). Build the check-in as a first-class object: structured form + photo/meal attachments + freeform notes + trainer reply in one timeline. This wins his #1 priority outright.
- EXCEED on booking control: trainer-approval-required booking requests and per-location shareable links (MD vs VA) simply don't exist in Trainerize; combined with a client-facing PWA showing sessions remaining, this addresses both his Acuity and Trainerize objections.
- AVOID per-client-count pricing traps and add-on nickel-and-diming in any future pricing story — they are the top named reasons coaches churn off Trainerize.
- AVOID underestimating the native-app expectation: Trainerize clients live in a polished native app. The PWA must nail push notifications, offline workout logging, and homescreen install, because 'the app experience' is the one thing even Trainerize's detractors concede is good.
- Positioning: at his price point ($500–2,000/mo clients) a bespoke platform whose one-time build cost replaces a realistic $175–200/mo Trainerize stack (Pro 30 + Stripe + nutrition + CBA) is an easy ROI story, and true white-label under his own brand is something Trainerize only sells at ~$275/mo + legal-entity overhead.

**Verification assessment:** The research is highly accurate on its load-bearing claims. All verified figures on the official pricing page and in independent 2026 pricing breakdowns match the research exactly (full Basic-through-Studio-Max ladder, annual discounts, and all four add-on prices), and the $169 one-time Pro Custom Branded App with a shared Apple App Store listing is confirmed directly by Trainerize's own help center. Critically, the three absence claims — no trainer-approval step on self-booking, session packs being one-time-only, and no client web calendar — all survived adversarial searching: official documentation either explicitly states the limitation or describes the feature in a way that leaves no room for the missing capability, and idea-forum request threads corroborate the gaps. The presence claims (supersets/circuits, Check-In Forms launched Sept 30 2025 with 10-question/4-type limits) are confirmed by dedicated primary sources. The only sub-claim not directly re-verified from Trainerize documents is the D-U-N-S number/legal-entity requirement for the Studio-level app (the fee article blocks automated fetchers), but this mirrors Apple's standard organization-account rules and is very likely correct. The $175–200/mo realistic-stack estimate comes from competitor sites and should continue to be treated as directional, as the research itself already flags. Overall: safe to base product and pricing decisions on this research.

**Selected sources:**
- https://www.trainerize.com/pricing/
- https://www.trainerize.com/features/custom-branded-fitness-apps/
- https://help.trainerize.com/hc/en-us/articles/360041665511-Custom-Branded-App-Fees-and-Pricing
- https://coachingportal.io/trainerize-pricing
- https://www.quickcoach.fit/trainerize-pricing-2026.html
- https://help.trainerize.com/hc/en-us/articles/39989554698516-How-to-Sell-Personal-Training-Packages-and-Track-Sessions
- https://help.trainerize.com/hc/en-us/articles/4404649621524-What-are-session-pack-products-and-how-to-create-them
- https://help.trainerize.com/hc/en-us/articles/20680082079764-How-to-Add-Credits-to-your-Client-s-Accounts

## TrueCoach (Xplor TrueCoach) — online coaching / workout-delivery software, popular with strength coaches; owned by Xplor Technologies

**Pricing:** As of July 2026 (official pricing page + 2026 roundups): three coach-side tiers priced by ACTIVE CLIENT count. Starter: $29.98/mo monthly billing ($26.34/mo effective on annual, "1 month free"), up to 5 active clients. Standard: $69.98/mo monthly ($57.99/mo annual, "2 months free"), up to 20 clients. Pro: $164.98/mo monthly ($136.99/mo annual), up to 50 clients. Custom pricing above ~250 clients (contact support). 14-day free trial, no credit card; 90-day money-back guarantee on first annual subscriptions. Clients always use the app free. IMPORTANT hidden cost: TrueCoach Payments charges a flat 5% per transaction on the invoice total (confirmed in official help center article last updated Dec 3, 2025; one third-party 2026 blog claims this dropped to plain Stripe rates ~2.9%+$0.30 by May 2026 — unverified and contradicted by the official doc, treat 5% as the documented figure). Note the official pricing page displays the annual-billed figures ($26.34/$57.99/$136.99) as the headline monthly prices.

**Strengths:**
- Fastest-in-class free-form workout builder for strength programming: type-ahead exercise entry, keyboard shortcuts, full control of sets/reps/tempo/rest, one-click superset linking, circuit blocks (official help docs + Trainerize's own comparison concedes TrueCoach is faster for writing a single program)
- Exercise video model matches our client's wish exactly: small self-curated library, YouTube/Vimeo link OR private upload (200MB) per exercise, saved to a reusable personal library
- Client logging loop is strong: per-exercise results with photo/video upload for form review, per-exercise history ('what you lifted last'), 7/30/90-day compliance rate
- High review scores: Capterra 4.8/5 (~838 reviews), G2 4.6/5 (~278 reviews, 78% five-star); praised for ease of setup and responsive support
- Clients free, coach-only pricing; custom branding included at Standard tier with no separate white-label fee
- 14-day trial + 90-day money-back on annual; wearables integrations (Apple, Garmin, WHOOP, OURA) on Standard/Pro
- In-app broadcasts and tag-based group messaging cover basic announce-to-all needs

**Weaknesses / user complaints:**
- Flat 5% platform fee on every payment processed through TrueCoach Payments (official help center, updated Dec 2025) — brutal at high-ticket price points; also cited by 2026 pricing teardowns (aitoolsbakery.com, assistantcoach.fit 'hidden fees')
- No appointment scheduling/booking at all — the calendar is for workouts, not sessions (truecoach.co/features, help center 'Overview: Calendar Tools')
- No session package/credit tracking; Capterra reviewer: 'no option to charge for individual personal training sessions'
- Technical reliability complaints on Capterra: 'a lot of technical errors... clients can't send videos or the app is constantly crashing'
- Stock exercise library quality criticized on Capterra: 'exercise library is fairly poor with the execution of exercises... some that users wouldn't show to clients'
- Weak automation and structured check-ins: 'limited automation around recurring habits, structured check-ins, and additional tools for nutrition coaching' (Capterra summary); 'no drip sequences, no automated follow-ups' (coachway.io 2026 review)
- G2 dislikes: ignored feature requests (API/Zapier), clients struggle to review progress graphs/PRs, UI clutter from unremovable banners and Intercom chat bubbles; Marketing Tools feature score only 5.2/10
- Trustpilot (only ~19 reviews): generic copy-paste support responses; 'only thing they updated and changed in the last 5 years is the price increases'; a client-side reviewer complained there is no way to export/save their workout data
- Coach mobile app limited — most programming/admin still requires desktop (cited across 2026 comparison reviews)
- Payments restricted to US/UK/CA/AU; branding is app theming, not true white-label (App Store listing stays 'TrueCoach')
- Caveat: direct Reddit threads (r/personaltraining etc.) were not retrievable through the search tool used; Reddit-specific sentiment above is not independently confirmed

**Gaps vs our trainer's needs:**
- Need #1 (check-ins/accountability): only partially met — habit tracker with daily macro/sleep/stress inputs exists, but no structured check-in forms, no scheduled weekly check-in workflow, no automated follow-ups; food logging is outsourced to MyFitnessPal
- Need #3 (scheduling): total miss — no client-visible upcoming/past appointments, no booking requests, no trainer approval, no multi-location calendars or shareable booking links, no block-out times; our client would still need Acuity/Calendly alongside, recreating his current two-tool pain
- Need #4 (packages/credits): total miss — no 10-pack credit tracking, no auto-deduct on booking, no cancellation/no-show forfeiture logic; recurring Stripe subscriptions exist but with a 5% platform skim (~$75 on a $1,500 pack; $25-$100/mo skim on his $500-$2,000 packages)
- Need #5 (mass email to grouped lists): miss — in-app broadcasts/tag messaging only, no real email campaigns to segmented lists like 'all Maryland clients'
- Need #6 (selling $10-50 one-off programs behind a paywall): miss — Public Profiles collect leads and payments support one-time invoices to existing clients, but there is no self-serve public checkout that auto-delivers a canned program to a stranger
- Need #2 (workouts): largely MET — this is the one area TrueCoach nails (supersets, curated own library, YouTube/Vimeo links, actual-vs-prescribed history); though per-set structured logging is lighter-weight than ideal
- Price objection: at his roster size he'd need Standard/Pro ($70-$165/mo monthly) + 5% of revenue — far beyond the $50/mo he already refuses to pay, and still branded as TrueCoach in the app stores

**Key takeaways for our build:**
- COPY the workout-builder ergonomics: type-ahead exercise search over a SMALL personal library, free-text-friendly prescription fields (sets/reps/tempo/rest), one-click link-icon superset pairing, and circuit blocks — this UX is why strength coaches love TrueCoach and it maps 1:1 to our client's curated-library requirement
- COPY the video model: one video link (YouTube/Vimeo embed) per exercise stored on the library entry, with optional self-hosted upload — cheap to build (no video infra needed if we embed) and proven in the market
- COPY the per-exercise history ('what you lifted last time') and the 7/30/90-day compliance rate — lightweight accountability metrics clients actually understand; also copy client photo/video attachment on a logged set for async form review
- AVOID TrueCoach's biggest monetization mistake for our build: platform transaction skims — our client uses his own Stripe account, so his effective rate is plain Stripe (~2.9%+30c) vs TrueCoach's 5%; make that a selling point
- The market validates our whole thesis: TrueCoach's four biggest documented gaps (structured check-ins, appointment booking with approval, session credits, public one-off program sales) are exactly our client's needs #1, #3, #4, #6 — a custom build is not reinventing TrueCoach, it is filling the holes TrueCoach's own reviewers complain about
- DO structured per-set actual-vs-prescribed logging (prescribed value pre-filled, client edits actual) — one step more structured than TrueCoach's results box, fixing the G2 complaint that clients can't easily see progress/PRs
- Keep client-side free and coach-priced mental model; his clients should never see a paywall for the app itself
- Reliability bar: TrueCoach's top Capterra con is app crashes and failed video uploads — a PWA that just works (and embeds video rather than hosting it) clears the bar reviewers care about

**Fact-check corrections:**
- *corrected*: Custom-Branded App is included on Standard ($69.98/mo) and Pro tiers at no extra add-on cost, not on Starter; custom pricing kicks in above ~250 clients (contact support) → The branding half is confirmed: the official pricing page shows the custom-branded fitness app included on Standard and Pro but not Starter, with no separate add-on fee. However, the '~250 clients' custom-pricing threshold is wrong or at least unsupported: the official pricing page says 'More than 50 clients? We've got special pricing for you. Email support@truecoach.co' — i.e., contact-support pricing begins above 50 clients (the top published tier), not ~250. No public source verifies a 250-client threshold.

**Verification assessment:** The research is highly accurate on every load-bearing claim. All pricing figures check out against the live official pricing page and multiple independent 2026 sources (monthly $29.98/$69.98/$164.98, annual-headline $26.34/$57.99/$136.99, 5/20/50 client caps, 14-day no-CC trial, 90-day annual money-back, clients free). The flat 5% TrueCoach Payments fee is confirmed directly from the official help center article (updated Dec 3, 2025, applies to invoice total incl. tax and refunds, US/UK/AU/CA only), and the research correctly flagged the unverified blog rumor of a fee drop. Both critical ABSENCE claims survive adversarial scrutiny: extensive searches of TrueCoach's own features pages and help center found zero appointment-booking or session-package/credit functionality — the SEO listicles claiming TrueCoach does 'client self-scheduling' are contradicted by TrueCoach's own documentation, as the research anticipated; the only ambiguous datapoint is marketing copy saying 'auto-schedule recurring sessions', which in context means recurring workout delivery, not bookings. The superset presence claim is confirmed verbatim (link icon between movements, plus Circuit blocks for EMOM/AMRAP), and custom branding on Standard/Pro at no add-on cost is confirmed. One correction: the custom-pricing threshold is 'more than 50 clients' per the official page, not '~250 clients' as stated. Nothing found undermines the research's strategic conclusions; the pricing and gap analysis driving the product/pricing decisions rests on verified facts.

**Selected sources:**
- https://truecoach.co/pricing/
- https://truecoach.co/features/
- https://truecoach.co/features/workout-builder/
- https://truecoach.co/features/custom-branded-fitness-app/
- https://truecoach.co/features/public-profiles/
- https://truecoach.co/features/compliance-tracking/
- https://help.truecoach.co/en/articles/3047972-the-workout-builder-basics
- https://help.truecoach.co/en/articles/2403878-adding-demo-videos-to-workouts-the-library

## Everfit

**Pricing:** Current as of July 2026, from the official pricing page (everfit.io/pricing). Starter: free forever, up to 5 clients, no automation/payments/branding. Pro (most popular): $19/mo monthly or $16/mo annual for 5 clients, scaling by client count (~$41/mo annual at 20 clients, ~$79 at 50, ~$117 at 100, ~$242 at 300 — ladder figures via third-party QuickCoach analysis, consistent with official per-client math). Studio: $105/mo monthly or $88/mo annual for 50 clients, scaling to ~$358/mo for 500. Add-ons billed separately: Autoflow automation $29/mo ($24 annual), Payments & Packages $9/mo ($8 annual), Meal Plans & Recipe Books $39/mo ($33 annual), On-Demand Collections $25/mo ($21 annual). Advanced Custom Branding: one-time $75 add-on (Pro/Studio). Enterprise (true white-label app-store app): custom pricing, requires 500+ clients. Payment processing: 3.15% + $0.30 per US-card transaction (4.65% + $0.30 international) — above raw Stripe rates, so Everfit takes a margin. Realistic solo-trainer cost at ~20 clients with automation + payments: roughly $75-90/mo; with meal plans, ~$126/mo (QuickCoach estimate).

**Strengths:**
- Best-in-class check-in/accountability stack for the price: tasks + progress photos + form questionnaires + habit streak dashboard + food journal, all with automatic push reminders — directly validates our #1 requirement and is the feature set to study most closely
- Workout builder handles supersets/giant sets, intervals/AMRAP, actual-vs-prescribed logging with custom tracking fields (RPE etc.), and alternate exercises — one of the most complete builders in the category
- Custom exercise library supports hiding ALL system exercises and adding own videos via YouTube link or upload — exactly the 'small curated library' model our client wants (unlike My PT Hub's bloat)
- Sequences: purchase-triggered auto-delivery of programs/autoflows/forums is a clean pattern for selling one-off paywalled programs
- Session Credits beta gets the credit-ledger model right: auto-deduct on booking, early-cancel refund vs late-cancel forfeit, expiration rules, full audit trail — a ready-made spec for our requirement 4
- Free 5-client tier and cheap entry ($16-19/mo) make it a strong value anchor competitors get compared against
- Highly rated client app experience (G2 4.8/5, 192 reviews) — client UX is Everfit's brand moat

**Weaknesses / user complaints:**
- Add-on pricing stacks up: automation ($29), payments ($9), meal plans ($39), on-demand ($25) are all extra; reviewers on Capterra/G2 (via search summaries) call it expensive as you grow, and QuickCoach's 2026 analysis pegs a realistic 20-client setup at ~$126/mo vs the advertised $16
- No built-in client appointment booking — cited in Capterra/GetApp review summaries as a limitation; even the 2026 Session Credits beta is coach-booked only ('only the Owner can book sessions')
- Nutrition tracking lacks fiber/micronutrients in-app; coaches report needing MyFitnessPal alongside (Capterra/G2 review summaries)
- Performance/stability complaints: lag forcing re-doing program edits, AI workout builder 'doesn't work quite right', workout builder loading issues (G2/Capterra review summaries)
- Messaging gaps: 1-minute voice-note cap, no dark mode, no client notes from the coach mobile app (Capterra/G2 review summaries)
- Broadcast/group messaging locked behind Studio ($88+/mo) and is in-app push only — no mass email or SMS
- Payment processing markup (3.15% + $0.30 US vs Stripe's standard 2.9%) and unsupported billing countries; one Trustpilot reviewer reported a year-long unresolved payment processing issue and AI-only support (caveat: Everfit's Trustpilot page has only ~16 reviews and mixes in reviews of coaching businesses that use Everfit)
- Reddit sentiment could not be verified: reddit.com blocks Anthropic's crawler and no r/personaltraining Everfit threads surfaced via search

**Gaps vs our trainer's needs:**
- Scheduling (need #3) is a hard fail: no client booking requests, no trainer-approval workflow, no shareable booking links, no multi-location (MD vs VA) calendars, no block-out times — he would still need Acuity/Calendly bolted on via Zapier, recreating his current pain
- Session credits (need #4) is only partially there and still beta: credits auto-deduct and late-cancels forfeit, but clients cannot book (coach must enter every session), and credit-package purchase linkage is a separate undocumented beta — plus recurring Stripe subscriptions live in a different add-on system
- Mass email to grouped lists (need #5) does not exist: broadcast is in-app push only, requires the $88+/mo Studio plan, and caps at 3 messages per send — 'email all Maryland clients' is impossible
- White-label (his 'won't ride on another trainer's app' dealbreaker) is out of reach: true white-label needs 500+ clients on Enterprise custom pricing; at his scale his clients would download the Everfit app with cosmetic reskinning ($75 one-time Advanced Branding at best)
- Cost at his ambition level: Pro + Autoflow + Payments alone runs ~$50-75/mo at 20-50 clients — exactly the ~$50/mo third-party-platform spend he refuses
- Session Credits beta has no notion of location-specific session types/calendars, and no self-serve client booking means 'sessions remaining' visibility exists but booking friction remains on the trainer
- In-person/hybrid workflows generally are an afterthought: the platform is architected for async online program delivery, not appointment-based training businesses

**Key takeaways for our build:**
- COPY the Session Credits ledger design almost verbatim for our credits module: credit batches with expiration, deduct-soonest-expiring-first, early-cancel-returns vs late-cancel-voids, booked-session credits immune to expiry, and a visible Balance History audit trail — then beat Everfit by wiring it to client-initiated booking requests with trainer approval, which they lack
- COPY the check-in trio (scheduled tasks + progress-photo tasks + form questionnaires) with day-of push reminders and a coach dashboard of streaks/completion averages — this pattern is proven and matches our client's #1 want; food-journal entry with photo is enough for v1 (skip macro DB initially, add auto-lookup later)
- COPY the curated-library model: custom exercises with a video-link field (YouTube unlisted) and NO default database — Everfit users actively hide the system library, validating our client's small-list instinct against My PT Hub bloat
- COPY superset UX: 'link as superset' between adjacent exercises with giant-set support, and set-logging that pre-fills from the previous set with optional extra fields (RPE)
- COPY Sequences conceptually: a one-time Stripe purchase that auto-provisions a program to the buyer's account is the right architecture for his $10-50 cookie-cutter program sales
- AVOID add-on pricing sprawl and payment-processing markups — the #1 recurring complaint; our flat-cost self-owned build is the direct counter-pitch
- AVOID in-app-only broadcast messaging: real mass email (SendGrid to grouped lists, e.g. by location tag) is a genuine differentiator no major competitor at this price point offers
- Our wedge vs Everfit specifically: appointment-centric hybrid training (approval-gated booking, two location calendars with separate links, block-outs) + true white-label PWA at solo-trainer scale — the two things Everfit structurally cannot deliver under 500 clients
- Everfit's 4.8/5 client-app rating sets the UX bar: our PWA must feel app-quality (installable, push notifications, fast workout logger) because clients will compare it to native experiences like Everfit's

**Verification assessment:** The research is highly reliable. All six load-bearing claims verified against primary sources (Everfit's official pricing page and help-center articles), with several figures matching verbatim. Critically, both ABSENCE claims survived adversarial existence hunts: I searched Everfit's 2026 product-update blog, help center, and the wider web for a native client-booking feature and for mass-email capability, and found neither — the Session Credits doc explicitly says 'Currently, only the Owner can book sessions,' and broadcast messaging is a Studio-only in-app Inbox feature capped at 3 messages with a 2-minute cooldown. The Session Credits ledger mechanics (soonest-expiring deduction, Early/Late Cancel, audit trail, Beta status, separate package-linkage beta) match the help doc exactly, so the 'copy this design' recommendation rests on accurate facts. Two minor caveats: (1) mid-ladder Pro pricing at 50/100 clients showed a discrepancy between my fetch of the official page ($100/$133 annual) and the QuickCoach ladder the research used ($79/$117 annual) — entry pricing, 20-client and 300-client figures, all add-on prices, and the ~$87-126/mo realistic-cost estimates cross-check cleanly, so decisions anchored at the ~20-client scale are unaffected, but re-read the live slider before quoting 50/100-client Pro figures; (2) individual payment-request emails do exist, a nuance that doesn't dent the 'no mass email to grouped lists' conclusion. The strategic conclusions built on these facts — the scheduling hard-fail, the mass-email wedge, the sub-500-client white-label gap, and the credits-ledger blueprint — are sound.

**Selected sources:**
- https://everfit.io/pricing/
- https://www.quickcoach.fit/everfit-pricing-2026.html
- https://help.everfit.io/en/articles/14698318-session-credits-manage-and-track-paid-client-sessions-beta
- https://help.everfit.io/en/articles/3661707-autoflow-overview-how-to-automate-your-training-business
- https://help.everfit.io/en/articles/6047264-introducing-sequences-an-automation-for-payment-packages
- https://help.everfit.io/en/articles/5608180-tasks-automated-check-ins-and-habit-coaching
- https://everfit.io/task-habit/
- https://help.everfit.io/en/articles/4620517-create-a-superset

## PT Distinction

**Pricing:** Current pricing from the official pricing page (fetched July 2026): Basic $19.90/mo (3 clients, standard PT Distinction apps, no custom branding); Pro $59.90/mo (25 clients, custom-branded iOS + Android apps included); Master $89.90/mo (50 clients, custom branding included). Extra clients over the cap are free for the first month, then $6.00 (Basic), $2.40 (Pro), or $1.60 (Master) per client/month. All plans claim all features included ('no hidden fees'), 1-month free trial, cancel anytime in month one and pay nothing. No annual-discount pricing shown on the official page. Note: a PTPioneer review lists Master at $80/mo, which appears to be dated; the official page's $89.90 should be treated as current.

**Strengths:**
- Best-in-class customizable check-in system: custom forms + questionnaires with full field types, schedulable on recurring cycles, real-time submission alerts, habit tracking, photo food diary — exactly the async accountability loop our client wants
- Workout builder genuinely supports supersets, circuits, giant sets and tri-sets with bulk acute-variable entry; clients log actual vs prescribed sets/reps/weight with history and charts
- Custom-branded iOS/Android apps included free on the $59.90 Pro plan — undercuts competitors who charge a premium for white-label
- Custom exercises with own video links (YouTube/Vimeo) supported, enabling a curated personal library on top of the stock one
- Very high review scores (Capterra 4.9/5 across ~440 reviews) with consistently praised support and value for money
- Deep automation: prescheduled messages, automated onboarding via packages, group content delivery, Zapier ecosystem
- Cheap entry: $19.90/mo for 3 clients and a genuine 1-month free trial

**Weaknesses / user complaints:**
- Steep learning curve due to feature abundance; multiple sources (PTPioneer, GetApp/Capterra summaries) say it suits experienced trainers, not beginners
- Trainer mobile experience is slow/clunky; desktop is effectively required for client management (Capterra/GetApp reviews)
- Client app complaints on the Apple App Store (4.2/5, 118 ratings): random mid-workout data loss, video uploads failing, no inline display of last session's weights/reps despite years of requests, 'reps x weight' input order confusion
- Clients cannot substitute/swap exercises on the fly in a busy gym — called out on Trustpilot as a feature most competitors have
- Nutrition historically weak: hard to find in the app, no native meal-plan builder (users paid for a separate service); now papered over with MyFitnessPal integration and an AI meal planner (G2/Trustpilot review summaries)
- Dated/plain aesthetics, standard icons, even spelling mistakes in-app noted by a Trustpilot reviewer
- Results-tracking/assessment templates ship without workable presets — build from scratch (PTPioneer)
- Occasional technical glitches, notification issues, crashes, and high battery usage reported (Trustpilot/GetApp)
- Reddit yielded essentially no indexed discussion of PT Distinction in r/personaltraining via multiple search phrasings — weaker word-of-mouth presence in US trainer communities than Trainerize/Everfit (absence of evidence, noted as such)

**Gaps vs our trainer's needs:**
- Scheduling (need #3): no documented client booking requests with trainer FINAL APPROVAL, no availability-slot engine, no shareable per-location booking links, no multi-location (Maryland vs Virginia) calendars. PTD's calendar is trainer-pushed content scheduling; its own blog steers trainers to third-party booking software via Zapier. This directly fails the Acuity-replacement part of his problem
- Session package/credit tracking (need #4): no session-credit ledger — no auto-deduct on booking, no client-visible remaining-sessions count, no timely-cancel refund or late-cancel/no-show forfeiture logic. This is the exact pain that started when Acuity killed its client app, and PTD does not solve it (Trainerize's 'Session Packs' does; PTD has no equivalent)
- Payments (need #4/#6): Stripe is second-class — via Zapier or an external website checkout; PayPal is the native rail. Our build's direct Stripe subscriptions + one-off products is cleaner
- Exercise library philosophy (need #2): 1000+ stock videos is the same bloat he hates in My PT Hub; PTD mitigates with custom exercises but the default experience is a big library
- Client logging UX (need #2): no inline previous-session performance while logging — a feature our client's clients would expect for progressive overload; PTD users have requested it for years
- White-label (his $50/mo objection): Pro at $59.90/mo is above the $50/mo he refuses to pay to ride on someone else's platform, and the iOS app is a semi-branded shell rather than his own store listing
- Mass email (need #5): achievable via Groups, but list segmentation is group-membership-based rather than a true contact-list/tag CRM; fine for 'all Maryland clients' only if he maintains groups manually
- Selling one-off $10-50 programs (need #6): partially met — Pre-Made Packages can be sold with one-off payments from his own website, but checkout depends on PayPal buttons or external Stripe/WooCommerce plumbing rather than a native storefront

**Key takeaways for our build:**
- COPY the check-in architecture: two tiers — a lightweight scheduled questionnaire (Q&A) and a rich form builder (headers, paragraphs, text, radio, checkbox) — plus recurring scheduling, submission alerts to the trainer, habit tracking, and a photo food diary. This is the industry benchmark for his #1 must-have and validates building it as the core loop
- COPY superset/circuit linking in the program builder and the card-view logging flow that auto-advances through sets; ADD what PTD lacks: inline display of last session's actuals next to each prescribed set (their most-requested missing feature) and a client-side exercise-substitution option
- COPY bulk acute-variable entry (set sets/reps for a whole section at once) — repeatedly praised as a major time saver
- AVOID the bloated stock exercise library; PTD proves custom-exercise + own-video-link support is table stakes, and our curated-only library is a differentiator our client explicitly wants
- The scheduling + session-credit gap is our biggest competitive opening: even the online-coaching category leader has no booking-approval workflow, no multi-location booking links, and no credit auto-deduct/forfeit logic — building these well makes our platform strictly better for his hybrid business
- Price anchor: full white-label-included coaching software costs $59.90/mo at PTD; our build must deliver more than that bundle (booking + credits + Stripe-native) to justify itself, and it clears his 'no $50/mo rent on someone else's app' objection by being owned
- Stripe-native subscriptions and one-off product checkout will out-execute PTD's PayPal-first/Zapier-Stripe arrangement with far less friction
- Nutrition can wait: even PTD shipped nutrition as an integration (MyFitnessPal) plus AI meal planner later, confirming macro auto-lookup is a phase-2 feature, not launch-critical
- Group-based mass messaging with placeholder personalization is a good model for the 'all Maryland clients' email need — implement groups/tags once, reuse for messaging and location segmentation

**Verification assessment:** The research is highly reliable on its load-bearing claims. All six verified claims held up against primary sources fetched fresh in July 2026: the pricing table matches the official pricing page to the cent (including per-extra-client overage rates, the free first month for overage clients, the 1-month trial, and the absence of annual pricing), and the research correctly identified PTPioneer's $80 Master figure as stale. The white-label-included-on-Pro claim is confirmed by both the pricing page and PTD's own competitor comparison. Critically, both high-stakes ABSENCE claims — no client-initiated booking engine and no session-credit ledger — survived adversarial existence-hunting: PTD's own features page, blog (which recommends 13 third-party booking tools), Zapier listings, competitor-comparison page, and independent reviews all corroborate that these features do not exist natively. The only contrary signal is auto-populated 'Online Booking' feature checkboxes on software directories (SoftwareAdvice/GoodFirms), which are contradicted by every PTD primary source and should be treated as directory noise. The Stripe-is-second-class/PayPal-is-native payments claim is confirmed verbatim on the features page. Two minor caveats: the giant-set/tri-set and bulk-variable confirmations rest on PTD's own marketing content rather than independent testing, and the iOS 'semi-branded store listing' nuance was not re-verified in this pass. Product and pricing decisions built on the competitive gaps identified (booking-approval workflow, session-credit auto-deduct, Stripe-native checkout, $59.90 white-label price anchor) are resting on accurate foundations.

**Selected sources:**
- https://www.ptdistinction.com/pricing
- https://www.ptdistinction.com/features
- https://www.g2.com/products/pt-distinction/pricing
- https://www.capterra.com/p/141155/PT-Distinction/pricing/
- https://www.capterra.com/p/141155/PT-Distinction/reviews/
- https://origin.ptpioneer.com/personal-training/tools/pt-distinction-review/
- https://www.trustpilot.com/review/www.ptdistinction.com
- https://www.g2.com/products/pt-distinction/reviews

## Broader market landscape (mid-2026): FitSW, Exercise.com, TrainHeroic, WeStrive, Hevy Coach, CoachRx, Coach Catalyst, Kahunas, FitBudd, Square Appointments, plus 2024-26 entrants (Assistant Coach, Coachbox)

**Pricing:** Market norms for a solo trainer (all figures pulled June-July 2026 unless noted). Coaching-first platforms: FitSW $19/mo (5 clients), $29/mo (15), $49/mo (30), $79/mo (60), ~$16.66/mo entry on annual billing (official pricing page). Hevy Coach $25/mo (1-10 clients), $50/mo (11-25), $90/mo (26-50), $160/mo (51-100), 30-day free trial (official pricing page). CoachRx $29/mo for 1-5 clients ($25 annual), $79/mo for 6-50 ($67 annual), $199/mo for 51-150, all features on every tier + 2% payment processing (official pricing page). WeStrive free for 1 client, ~$5/mo at 2 clients scaling to ~$49/mo at 30 clients; +$25/mo for logo/branding, $175/mo for full white-label (official help center). Coach Catalyst: Capterra 2026 lists Basic at $39/mo usage-based; the official pricing page fetch was ambiguous (showed a Coach plan near $108/mo with 100-client cap) - treat exact tiering as unconfirmed. Kahunas $35/mo (25 clients), $69/mo (50), $99/mo unlimited incl. white-label app (third-party 2026 pricing roundup). TrainHeroic ~$9.99-$275/mo platform tiers plus $1/athlete/mo and 2.9%+$0.30 transaction fees; marketplace sales driven by TrainHeroic take a 30% cut (official support docs + 2026 comparisons). Exercise.com: sales-gated, commonly cited $300-500+/mo custom-branded platform (third-party reviews; no public price). Square Appointments: Free (1 location), Plus $49/mo/location, Premium $149/mo/location, processing 2.6%+15c in person / 3.3%+30c online on Free (official pricing page). Newcomers: Assistant Coach flat ~GBP 39/mo unlimited clients (free to 15); Coachbox (endurance-focused) from EUR 4/mo. NET NORM: solo trainers with 10-30 online clients typically pay $25-$50/mo; 30-60 clients $50-$90/mo; full white-label app pushes to $99-$250/mo ($99 Kahunas, $149+$75 setup FitBudd Super Pro, $175 WeStrive, ~$248/mo Trainerize Studio Plus, $300-500+ Exercise.com).

**Strengths:**
- Square Appointments is the only surveyed product that natively chains booking-request approval + per-location booking links + package purchase + auto credit deduction/restoration - and its baseline is free (confirmed via Square pricing page and support docs)
- FitSW proves the low-price feasibility of the client's #4 requirement: session credits that auto-deduct on class registration or workout publish, with a used/remaining ledger, at $19-49/mo
- Hevy Coach demonstrates the winning workout-delivery formula our client wants: simple actual-vs-prescribed logging, custom exercise support, small clean UX, flat cheap pricing with a genuinely loved client app
- Coach Catalyst demonstrates best-practice async check-ins/habit accountability (automated check-in forms, habit streaks, two-way audio/video notes) - the direct model for the client's #1 feature
- TrainHeroic's marketplace validates the one-off program economy: $15 minimum price, typical $29-69 programs, one-time purchases - the client's $10-50 price band is exactly market standard
- CoachRx shows what high-ticket ($500-2000/mo) coaching tooling looks like: individual design, all features at every price tier, low 2% processing

**Weaknesses / user complaints:**
- FitSW: dated interface, weak mobile scheduling, exercise videos that dump users out to YouTube, clients find the app hard to use (Capterra reviews, 4.4/5 across ~198 reviews; SoftwareAdvice reviews)
- TrainHeroic: in-person trainers report resorting to index cards due to slow loads/random crashes mid-session; billing continued over a year after cancellation via buried Apple ID subscriptions; minimal booking/scheduling (FitGap 2026, justuseapp reviews)
- Exercise.com: despite 4.8/5 Capterra average, detailed negative reviews cite chronically inaccurate dashboards/reports, a promised payroll feature undelivered for over a year, $5,000 paid for fixes that never came, support ghosting and contract threats (Capterra reviews pages)
- Hevy Coach: no billing, no packages, no scheduling, no structured check-ins - it is workout delivery only, so hybrid trainers must run 2-3 other tools alongside it (official pricing/feature pages)
- Square Appointments: zero coaching features (no workouts, check-ins, nutrition); client-facing experience is web-booking only with no app; multi-location costs multiply on paid tiers ($49/mo per location on Plus)
- Coach Catalyst: pricing is opaque/inconsistent across sources (Capterra says $39/mo Basic; official page renders confusingly); scheduling and session-credit tracking are not core competencies
- Reddit-specific complaint threads (r/personaltraining, r/personaltrainer) could not be retrieved through available search this session - review-site complaints above are the verified proxy; treat 'Reddit sentiment' as not directly sourced

**Gaps vs our trainer's needs:**
- No platform in the entire surveyed market combines the client's top-4 needs (structured check-ins + simple superset-capable logging + approval-based multi-location scheduling + full session-credit lifecycle) in one product at any price - the closest assemblage is Square Appointments + Hevy Coach + Coach Catalyst, i.e. three subscriptions (~$90-115/mo) and three logins for clients
- Full credit-lifecycle automation (auto-refund on timely cancel, auto-FORFEIT on late-cancel/no-show) does not exist natively anywhere; Square gets ~80% there but forfeiture is a manual adjustment, and FitSW documents no cancellation-window logic at all
- Trainer-final-approval booking is missing from every coaching platform surveyed (FitSW, Hevy, CoachRx, Coach Catalyst auto-confirm or lack booking entirely); only Square and Acuity-class schedulers support pending-approval - but they carry no training features
- Mass email to segmented contact lists (need #5) is absent from the sub-$100 coaching tier; Square requires a paid Marketing add-on; everyone else assumes Mailchimp
- Small curated exercise libraries are the exception (Hevy Coach, CoachRx), while the market default is bloated databases - the exact My PT Hub complaint (75 crunch variations) generalizes across FitSW/Exercise.com-class products
- Client-visible 'sessions remaining + upcoming appointments' in a branded app - the Acuity pain point - is unserved: Square shows it only in web booking, FitSW shows it in a dated app, and white-labeled versions of any of this cost $99-250/mo recurring, which the client (unwilling to pay even $50/mo) will not accept
- PWA delivery is nonexistent in this market; every branded-app option is a native app-store rental with recurring fees, so a custom PWA with his own branding is genuinely differentiated, not just cheaper

**Key takeaways for our build:**
- COPY Square's package mechanics as the spec for need #4: credit auto-deducts at booking, auto-restores on cancellation - then add the missing piece (time-window rule: refund if cancelled >X hours out, forfeit if late/no-show) as a differentiator no one ships
- COPY Hevy Coach's logging UX for need #2: prescribed vs actual side-by-side, supersets as first-class pairings, trainer-curated exercise list with one video link each - and avoid TrainHeroic's failure mode (slow, crash-prone in-gym logging; offline-tolerant Firestore writes matter)
- COPY Coach Catalyst's check-in pattern for need #1: recurring scheduled check-in forms (food, activity, notes), photo attachments, two-way threaded responses, and simple compliance streaks - this is the single feature the budget platforms skip and the client values most
- COPY TrainHeroic's marketplace pricing norms for need #6 (one-off programs at $15-69, one-time Stripe Checkout) but keep 100% of revenue instead of their 30% marketplace cut
- AVOID the market's two traps: feature bloat (huge exercise DBs, unused gym-management modules) and white-label-as-subscription ($99-250/mo forever); the custom PWA's pitch is 'Square-grade credits + Hevy-grade logging + Catalyst-grade check-ins under his own brand with no per-month platform rent'
- Benchmark for 'is custom worth it': replicating his stack via SaaS costs ~$90-115/mo across 3 tools WITHOUT branding, or ~$175-250/mo white-labeled - a useful ROI anchor when presenting the build
- Multi-location scheduling (MD vs VA links) is only cleanly solved by scheduler-class tools priced per location; build location as a first-class calendar attribute with its own shareable link and block-out times - trivial in a custom build, expensive in SaaS

**Fact-check corrections:**
- *corrected*: FitSW pricing: $19/mo (5 clients), $29/mo (15), $49/mo (30), $79/mo (60), ~$16.66/mo entry on annual billing, sourced to the official pricing page June-July 2026 → The dollar figures themselves check out ($19/$29/$49/$79 tiers confirmed across G2, Capterra, SoftwareAdvice, Exercise.com; official page shows $16.66/mo annual entry with a 'Save 15%' annual discount). However, the research misses a material fact: FitSW Inc. has been acquired by MacroActive Limited and rebranded as VIP.Coach. The fitsw.com/pricing page now carries the 'VIP.Coach Software' title, vip.coach/fitsw announces the acquisition, and the Google Play listing is com.jcs.fitsw.vipcoach. Using FitSW as a stable low-price benchmark and 'proof of feasibility' is risky — brand, pricing, and product continuity are now uncertain under new ownership (VIP.Coach shows a waitlist page and gym plans starting at $49.99/mo).
- *corrected*: CoachRx: $29/mo for 1-5 clients ($25 annual), $79/mo for 6-50 ($67 annual), $199/mo for 51-150, all features on every tier, plus '2% payment processing' characterized as below-market and listed as a strength ('low 2% processing') → Tier pricing is accurate (official pricing page confirms $29/$25, $79/$67, $199 with $169 annual, all premium features on every tier, 14-day trial). But the 2% characterization is wrong: CoachRx's official fees doc states 'Your fee is your country's standard fees + 2%' — the 2% is a platform fee ADDED ON TOP of Stripe's standard 2.9% + $0.30, making the total ~4.9% + $0.30 per transaction in the US. That is above-market total processing cost, not below-market. The strengths bullet 'low 2% processing' and the ROI framing built on it should be revised.

**Verification assessment:** The research is largely accurate on raw pricing figures — Hevy Coach, CoachRx, Square Appointments, Kahunas, and TrainHeroic numbers all verified against primary or multiple independent 2026 sources, and both key absence claims tested adversarially (Hevy Coach's lack of client billing; supersets existing in Hevy) held up. Square's processing figures correctly reflect the January 2026 rate increase, and the pending-approval booking feature exists exactly as described. However, two corrections are material to decisions built on this document. First, FitSW — used repeatedly as the proof point that session-credit features are feasible at $19-49/mo — has been acquired by MacroActive Limited and rebranded VIP.Coach; its pricing figures are still live but the brand's continuity, roadmap, and price stability are now uncertain, so it should not be presented as a stable benchmark without that caveat. Second, CoachRx's '2% processing' is not below-market: per CoachRx's own fees documentation it is a 2% platform fee stacked on top of Stripe's 2.9% + $0.30, totaling ~4.9% + $0.30 — the strengths bullet calling it 'low 2% processing' should be reversed, which slightly strengthens (not weakens) the custom-build ROI argument since the SaaS comparison stack is more expensive than stated. One unresolved soft spot the research itself flags honestly: Coach Catalyst pricing remains ambiguous across sources and should stay marked unconfirmed.

**Selected sources:**
- https://hevycoach.com/pricing/
- https://www.coachrx.app/pricing
- https://www.fitsw.com/pricing
- https://www.capterra.com/p/152377/FitSW/
- https://www.capterra.com/p/152377/FitSW/reviews/
- https://www.softwareadvice.com/fitness/fitsw-profile/reviews/
- https://www.fitsw.com/blog/personal-training-client-session-tracking/
- https://www.fitsw.com/blog/packages-and-subscriptions-for-personal-trainers/
