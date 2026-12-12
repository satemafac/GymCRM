# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Documentation (read first for product decisions)

- `docs/PRD.md` — requirements v2.0 (2026-07-03), prioritized P0–P2 with non-goals; the source of truth for scope
- `docs/roadmap.md` — the north-star product roadmap: features, phases, UX, technical priorities, business/retention/scale capabilities
- `docs/build-phases.md` — tactical engineering companion to the roadmap: phases mapped onto the codebase with exit criteria
- `docs/market-research.md` — verified competitive analysis (My PT Hub, Acuity, Trainerize, TrueCoach, Everfit, PT Distinction + landscape)
- `docs/competitor-ux-notes.md` — UX teardown of client-provided My PT Hub/Vagaro screenshots with design directives for our PWA
- `docs/exercise-library-seed.json` — the trainer's curated 127-exercise library (6 categories), seed data for Phase 2
- `docs/exercise-library-v2.json` — his expanded 500-exercise library (received 2026-10-07): proposed categories, no muscle maps, not seeded yet
- `docs/exercise-library-v2-muscles.json` — muscle maps proposed for that library (2026-10-26), awaiting his review via `docs/exercise-library-v2-muscle-review.md`; not seeded
- `docs/data-model.md` — Postgres/Supabase data model (v2.3, 2026-08-14)
- `docs/go-live-checklist.md` — everything deferred to launch: content Terrence owes, infra config, device-only checks, demo data to strip, and roadmap items deliberately not built

Raw client-provided competitor captures (screenshots + strategy PDF) live outside the repo at `/Volumes/Developing/GymCRM Competitor Captures/`.

## Architecture

The app is a **multi-tenant hybrid personal-trainer platform**, delivered as an installable PWA. It was re-platformed off a Firebase/Vite/Express prototype onto a Vercel-native stack on 2026-07-07 (Phase 0; the prototype is in git history before commit `cffdd1b`). The whole application lives in **`web/`**.

- **Next.js** (App Router, TypeScript) — UI + serverless API/route handlers, deployed on **Vercel**. Pinned to webpack (`next dev/build --webpack`) because the Serwist PWA plugin needs it.
- **Supabase** — Postgres + Auth + Storage + Row-Level Security + Realtime. Supabase owns migrations (`web/supabase/migrations/`); **RLS is the security boundary** (the analog of the old Firestore rules).
- **Drizzle** (`web/src/db/`) — typed query layer that mirrors the SQL schema. **Stripe** — payments. **Serwist** — PWA/service worker. **Resend** — transactional email.

Current status: **Phases 0–3 are complete and fully live in production** (schema *and* app code) — see `docs/build-phases.md`. Phase 0 (foundation), Phase 1 (scheduling, package credits, Stripe, family sub-accounts) and Phase 2 (exercise library, workout builder + offline actuals logging, check-in forms/timeline/compliance) are deployed at **untapped-potential-rho.vercel.app**; 48 migrations, none pending (2026-10-14). Web push is wired and activated (VAPID keys set). Phase 2 also carries the post-demo additions of 2026-08-10/11 — exercise detail with muscle diagrams, training balance, rest timer, consistency + duration. Phase 3 (growth) shipped 2026-08-15/16: client tags, mass email with a no-login unsubscribe, revenue/session reporting, and program sales. The **entire sales funnel is proven end to end on production with a real Stripe payment and a real inbox** — public storefront → Checkout → webhook → auto-created account → welcome email → sign-in link → programme visible → workouts playable. A purchased programme carries workout templates that become ordinary `workout_assignments`, so the whole Phase 2 player (prescriptions, offline logging, rest timer, PRs) works on it for free. Three capabilities were added because the work exposed them as gaps: repairing a sale sent to a mistyped email, removing a client from the roster (which the app could not do at all), and letting a buyer see what they bought. Transactional notification polish closed 2026-10-27: session reminders (before free cancellation closes) joined the check-in nudges, and every email a studio sends now carries its business name with Reply-To its owner. Phase 5 (AI assistant) is designed but deliberately deferred post-MVP.

**Migrate before deploying, and verify the schema rather than the CLI message.** `supabase db push` prints a pg-delta certificate error and still says "Finished" whether or not it applied — confirm with `pnpm exec supabase db dump --linked --schema public | grep <column>`.

**Deploys are Git-triggered as of 2026-08-11.** The Vercel project is connected to `github.com/satemafac/GymCRM` with **Root Directory = `web`** — pushing to `main` builds and promotes to production, so `git push` is the deploy.

> **Two Vercel toggles must both stay _Disabled_, or every build fails.** Settings → General → Root Directory:
> - **"Include files outside the root directory in the Build Step"** — enabling it moves the build root to the repo root, so Next builds `web/.next` while the deploy step looks for `/vercel/path0/.next` and dies with `ENOENT … /vercel/path0/.next/package.json`. The build *succeeds* first, so the logs look fine until the last line.
> - **"Skip deployments when there are no changes to the root directory"** — this is the monorepo *skip-unaffected-projects* feature and it does not apply here: it requires npm/yarn/pnpm workspaces plus a lockfile at the repo root, and this repo has neither (`web/` is standalone with its own lockfile). Use the Ignored Build Step (`git diff --quiet HEAD^ HEAD -- .`) if doc-only commits ever need skipping.
>
> When a build fails this way, **read the toggles back rather than trusting that a change was saved** — this panel cost several failed deploys to settling on the two values above, mostly by assuming a setting had been applied when it hadn't. The CLI cannot read these two, so confirming means looking at the dashboard. (Before this, deploys were CLI-only from inside `web/`, which is how eleven commits ended up live in production but absent from GitHub.) The root directory matters: `web/vercel.json` carries the `pdx1` region pin and both cron schedules, and a build rooted at the repo root would not find it. `cd web && vercel --prod` still works for an out-of-band deploy.

## Working in `web/`

```bash
cd web
pnpm install
pnpm db:start           # local Postgres/Auth (needs Docker); paste printed keys into .env.local
pnpm db:reset           # apply migrations
pnpm seed               # first tenant + dev trainer/client (trainer@untapped.dev / devpassword123)
pnpm dev                # http://localhost:3000
pnpm verify:actions     # every 'use server' export is an async function (static, no DB)
pnpm verify             # RLS multi-tenant isolation check
pnpm verify:family      # family sub-accounts: guardian/dependent isolation + add_dependent RPC
pnpm verify:purchase    # Stripe fulfilment: renewal credits, idempotent invoice replay
pnpm verify:grants      # least-privilege table grants (anon/authenticated)
pnpm verify:notifications  # in-app notification boundary
pnpm verify:workouts    # workout templates/assignments + offline-log idempotency
pnpm verify:check-ins   # check-in forms, cadence, answers, thread, progress-photo storage; reminders at 7 PM studio time; clearing misses (staff only, kept as history)
pnpm verify:profile     # avatars + business bio boundary
pnpm verify:onboarding  # client intake gating
pnpm verify:renewal     # renewal radar: nudge is server-authored, ranking order
pnpm verify:push        # web-push subscription boundary + endpoint-ownership unit tests
pnpm verify:exercises   # exercise anatomy: muscle vocabulary, tenant isolation, staff-only seeding
pnpm verify:stats       # per-exercise metric math (1RM, volumes, PR detection) — pure unit tests
pnpm verify:tags        # client tags: staff-only segmentation, tenant isolation
pnpm verify:mass-email  # unsubscribe tokens, opt-outs a trainer cannot undo
pnpm verify:programs    # public storefront: published-only, replay-safe purchases
pnpm verify:ios         # iOS add-to-Home-Screen guidance rule — pure unit tests
pnpm verify:refresh     # dashboard auto-refresh timing: active/idle/hidden/return — pure unit tests
pnpm verify:waiver      # waiver: versioned re-prompt (wording AND quoted policy numbers), append-only acceptances
pnpm verify:expiry      # credit expiry: deadline rules, the sweep, staff override + date units; when a client's cancel is late; on a client of its own, leaving everyone else as it found them
pnpm verify:gating      # client type: trainer-only, in-person sees zero templates, buyers exempt
pnpm verify:form-videos # form-check videos: storage paths, review guard, client-only delete
pnpm verify:trainer-booking # trainer books a client in: staff gate, deduct-on-create, double-book guards; a cancel tells the other side, late or not; nobody books or requests a session in the past; a session that didn't happen is taken out by the trainer with its credit back; one that happened unbooked is logged as done for a credit; a confirmed one moves (same credit, reminder re-armed, client told only when it's still ahead)
pnpm verify:agreement   # client agreement: tenant-derived title, rendered on read, SQL renderer in step — pure unit tests
pnpm verify:video       # YouTube link parsing, the embed allowlist + the iframe sandbox — pure unit tests
pnpm verify:muscle-map  # our muscle vocabulary -> the body model's regions — pure unit tests
pnpm verify:invites     # bulk + staff invites: who may invite, and at what role
pnpm verify:parse-emails # pasted-list parsing (spreadsheet/mail-client/CSV) — pure unit tests
pnpm verify:branding    # tenant logo + accent: contrast, style-injection, the write boundary
pnpm verify:messages    # in-app messaging: private threads, forgery, read receipts, inbox order; on clients of its own, leaving every other conversation as it found it
pnpm verify:builder-edit # editing a workout row in place + the same-workspace exercise guard
pnpm verify:template-copy # renaming (upcoming follows, history doesn't) + the atomic copy Programs builds on
pnpm verify:categories  # one category list (in step with his v2 library) + the Core/Stability merge
pnpm verify:nav         # where everything lives: phone bar ≤6 and pinned, grouped sidebar, every link has a page — pure
pnpm verify:roster      # finding a client in the picker (accents, word order) — pure unit tests
pnpm verify:tasks       # the trainer's to-do list: staff-only, roster-bound client link, due-today badge
pnpm verify:program-calendar # programs as weeks × days: copies at both steps, dates, in-person rule, stop, calendar grouping
pnpm verify:program-sale # selling one: storefront details, provisioning from the studio's today, replay, nothing empty for sale, older products
pnpm verify:studio-time  # a typed time means studio time on a UTC server, and neither an action nor a form (on a Pacific-time phone too) reads one with new Date() — pure, under TZ=UTC
pnpm verify:booking-series # weekly sessions: staff-only, 6 PM stays 6 PM across the clock change, credits end every series, clashes skipped, stop returns credits
pnpm verify:nutrition    # nutrition: the intake suggestion (weight loss, maintenance, bulk) and 4/4/9, staff-only targets, a log only its client writes, the in-person rule, the roster, food search ranking; the trainer's tab (summed in SQL, staff-only, who needs a nudge first)
pnpm verify:form-reset   # a controlled select is Select, a form with a controlled checkbox cancels the reset — static, pure
pnpm verify:barcode      # barcode check digits + the Open Food Facts → foods mapping the service role writes — pure unit tests, no network
pnpm verify:library-v2   # his v2 library's muscle-map proposal: our vocabulary, carried maps equal his reviewed ones, sheet in step — pure
pnpm verify:email-sender # per-tenant From/Reply-To: header injection, quoting, one Reply-To mailbox, HTML escaping — pure
pnpm verify:reminders    # session reminders: the words, studio time under TZ=UTC, nothing private, the cron's locked door — pure
pnpm verify:reminders:db # session reminders: who is reminded when (the SQL claim), once, service role only
pnpm verify:workout-done # a finished workout tells the trainer once — who, which, how long, never a weight or the note — as the real client
pnpm verify:calendar     # the trainer's week: each session in its own day and minute on the studio clock, under TZ=UTC, the clock-change week, lanes, booking a slot — pure
pnpm verify:report       # the Business report through the real getReport: 1,100 sessions in a month (past the row cap), the studio's month edges, paid only, unmarked apart, staff only
pnpm verify:packages     # packages: edit, remove only what nobody bought (and a workspace still deletes), send to one client, hidden ones bought only through an offer, the notice, withdraw
pnpm verify:reminder-times # the studio's reminder hours: staff-only, never re-asks the agreement; check-ins at his hour; the morning workout reminder — off by default, once, only within three hours, never a started or finished one
pnpm verify:prescription   # a row's tempo, % of max, RPE: one way to read a tempo (the input's pattern agrees), loads in 5 lb, the words, SQL in step — pure
pnpm verify:prescription:db # the same in the database: stored forms held, a program's numbers reach the client, the max is the best recent working set's Epley and only the caller's to read
pnpm verify:program-refresh   # programs ending: the words, a studio date that never shifts (run 14 h ahead of UTC), the windows held to the SQL, a daily cron that fails closed — pure
pnpm verify:program-refresh:db # programs ending: the current block, Today's 7-days-out-to-14-days-after list, the once-per-block heads-up, staff-only, service-role claim, the trainer's bell
pnpm verify:online-clients # online clients have no sessions: the rule, the "Today" tab, Running low (real loader, as the trainer) skips them for sessions but not a lapsed plan, each family member's own type; request_booking refuses them (a guardian's child too); the shop by client type through the real checkout gate, an offer always reaching its client
pnpm verify:online-packages # online packages need no session count: one wording ("Online coaching"), blank = none, the real fulfilment pays the order and grants nothing
pnpm verify:progress-reports   # progress reports: the period, "135 → 200 lb (+48%)" in pounds to the half, a date-only value never a day early (run 14 h ahead of UTC), the SQL's windows — pure
pnpm verify:progress-reports:db # progress reports: the client's own working sets and check-in numbers only, top six lifts, who reads and sends, who is due
pnpm verify:periodization  # the progression engine: his models to his own examples (spec §5.5–5.6: max strength 1–3 @ 88–95%, the 8-week block's week-4 deload), and every prescription it can produce (540k) fits a row — pure
pnpm verify:progression:db # Apply: weeks 2–N copied and numbered, tiers, per-day undulating, a typed load cleared (a word kept), replaced not doubled, enrolled clients untouched, staff only, one transaction
pnpm verify:video-match    # suggested videos: a title read and matched to his names (the bracket, the slash, his shorthand, another implement or variation refused, never a workout), every name in both his libraries findable, YouTube's answers parsed, a channel link read as its handle — pure
pnpm verify:video-suggestions:db # suggested videos: the real sync against a fake YouTube (pages, resume, only what's new, a quota error), suggestions only where there is no video, staff-only queue and decisions, his own video wins; a studio's own channel (one, never shared, its clips first even where shared ones wait), a channel a source once; several at once — the ticked ones (a decided one passed over, not fatal) and "Use all" (by category, exactly the clips the cards show)
pnpm verify:library      # the exercise library through the real getExercises/getExerciseCategories: 1,100 exercises (past the row cap), pages that join up, exactly 1000, his own category past row 1000, a failed read throws, other workspaces see none
pnpm verify:client-maxes:db # a client's maxes as the trainer entered them: his number wins over their logged estimate, none falls back on it, one per lift, staff write and the client only reads, the lift/roster guard, pounds to kg and back to the half
```

All suites are expected green (**2030 assertions across 74 script runs**) — `pnpm verify:all` runs
the lot; the DB-backed ones need Docker + `pnpm db:start`.

**A cloud session (claude.ai/code) is a fresh clone of what is pushed — nothing local
comes with it.** `.claude/hooks/session-start.sh` installs `web/`'s dependencies there and does
nothing on this Mac. With them, typecheck, lint, `pnpm build` and the twenty-two pure suites run
(stats, ios, refresh, actions, agreement, video, muscle-map, parse-emails, nav, roster,
studio-time, form-reset, barcode, library-v2, email-sender, reminders, calendar, prescription, program-refresh, progress-reports, periodization, video-match). The other forty-one need the local database. There is no `.env.local` either, so
no real Supabase, Stripe or Resend keys, and that is deliberate: a cloud session cannot reach
production or mail a client. `.claude/` stays gitignored except `settings.json`, `hooks/` and
`launch.json`, so the skills in `.agents/` do not travel (`npx skills install` restores them from
`skills-lock.json`).

**The body map is a third-party drawing behind our own vocabulary.** `MuscleMap` renders
`@plexapro/react-body-highlighter` (MIT) but keeps its original `primary`/`secondary` props in
our 20-muscle words, because `MUSCLES` is pinned by a check constraint with 128 exercises
mapped to it. `lib/muscle-map-adapter.ts` translates, and `verify:muscle-map` holds it
together. Two things that cost a render cycle each to find, both invisible to typecheck:
highlighting needs the **bilateral** slugs (`left-chest`+`right-chest`) or the halves repaint
the combined region in the base colour, and the library's wrapper has **no intrinsic height**,
so the SVG renders 0×0 unless `style`/`svgStyle` size it. The model has no lats, side delts or
hip flexors; those three are approximated and asserted as deliberate in the suite.

**A fixture must look like what the real signup path produces.** `seed.ts` carried
`accent_color: '#1e90ff'` from Phase 0 — dead data while nothing read it. The 2026-09-23 branding
screen started honouring that key, and every locally-seeded workspace turned dodgerblue while
production (which only ever writes `{theme:'dark'}`) stayed correct. So local testing was
exercising a tenant production never contains. Dismissed once as a transient read before it was
traced; `verify:branding` now asserts a tenant made by `create_tenant` has no accent.

**Where everything lives is `lib/nav.ts`.** One list per role, rendered as the phone's bottom bar
(six slots, order pinned — he has used it since July) and as the desktop's grouped sidebar (Main /
Manage, O11). A new destination is one entry there with a group and a `phone` flag; it is not a
layout edit, and `verify:nav` fails if its link has no page. A trainer destination that misses the
phone bar needs another way in on a phone — Messages is the header icon, Tasks is a card on Today.
An entry's `owns` lights it for pages beneath another path: Schedule opens on the calendar
(`/dashboard/schedule`, O19) and also owns the setup screen it links to (`/dashboard/scheduling`).

**A workout_template has an owner now: `scope` is 'library', 'program' (with `program_id`) or
'client'.** Programs (20261012000001) copy at both steps — a library workout put on a program day
becomes the program's own copy, and putting a client on a program copies every day into their
calendar — so neither the library nor the program can change a client's workouts afterwards.
Anything that lists "the library" must filter `scope = 'library'` (`getTemplates` does), or a
12-week program's copies flood it. And `workout_assignments.program_id` still means BOUGHT — the
in-person gate reads it that way — while `client_program_id` is the link to the program a client
is on, bought or assigned. Do not merge the two.

**Every copy of a workout goes through `copy_workout_template`, and its column list is explicit.**
A new column on `workout_template_items` must be added there too, or it silently vanishes on the
way to a program and on again to the client — tempo, % of max and RPE (O9 step 1,
20261119000001) would have. `verify:template-copy` compares `ROW_FIELDS` across a copy; add the
column there and watch the old function fail it. A row's % of max becomes pounds against
`estimated_maxes`: the max the trainer entered on the client's page (`client_maxes`,
20261206000001 — his sheet's "Current maxes"; his number wins even over a higher logged one, as on
the sheet, until he retests), otherwise the client's BEST Epley estimate of the last 90 days in SQL
(a deload day would make the latest one 30% light, and 90 days of one client's sets passes the
1000-row cap).

**"Programs ending" reads a client's CURRENT block, not their last dated workout (O26,
20261124000001).** The current block is the latest-starting enrolment not stopped early, ending on
the last day of its last week, so putting a client on the next block clears the reminder without
anyone dismissing it. The trainer's heads-up is claimed once per block (`refresh_noticed_at`), from
7 days out through the end day; a block already over is not news.

**A progress report stores who, when and the note — never the numbers (O31, 20261126000001).**
`progress_report_data` works them out from the client's own history each time the report is opened,
as the viewer (SECURITY INVOKER), with the same working-set rules as `estimated_maxes`. So a report is
always the truth about its months, and RLS decides what any viewer sees. A date-only value from SQL
(`last_sent_on`) is formatted as a calendar day (`dateText`), never with `formatDay`, which reads a
timestamp: `new Date('2026-08-02')` is the evening of Aug 1 in New York.

**A progression is worked out by the app and written by the database, never the other way (O9,
20261126000002).** `lib/periodization.ts` turns a model and a length into every week's numbers; the
action recomputes that plan on the server (the preview uses the same function) and
`apply_progression` writes it in one transaction, replacing weeks 2–N. A row's check constraints are
the last word, so an impossible plan changes nothing. The column list in `copy_workout_template` now
carries `tier` too. **Apply also clears a row's typed load** (20261126000003): a weight that starts
with a number ("205", "25s") gives way to the % of max, and a word ("bodyweight", "red band") stays.
The first cut left the library's weight on every copy, so week 8 of a block read "2 × 1 · 205" over
"96% of max" — found on production, not by any suite, because no fixture row had a weight.

**Suggested demo videos read his channels; they never search, and nothing is attached unseen (O17,
20261128000001).** `video_sources` lists the channels (his six, seeded; a row with a tenant is a
studio's own, step 2), the cron (`/api/cron/video-suggestions`, every six hours) reads their uploads
into `youtube_videos` a page of 50 at a time (1 quota unit, against 100 for a search), resuming where
a run stopped, and then matches the exercises with no video against those titles locally
(`lib/video-match.ts`). A match is a pending `exercise_video_suggestions` row and nothing else: he
watches it on Library › Suggested videos and accepts it, and `accept_video_suggestion` fills a BLANK
video only, so his own always wins. The matcher refuses rather than guesses (another implement, a
variation the name doesn't ask for, a workout or a comparison) because a wrong demo teaches the wrong
movement under his name. **A studio's own channel comes first (step 2, 20261211000001):** staff paste
its link on Suggested videos (`setOwnChannel`, which looks it up, then writes with the service role
after the staff check and reads it at once); its clips are matched against EVERY exercise of that
studio with no video, shared clips waiting or not, and the queue shows them first. One per studio,
and **a channel is a source once** (`video_sources_one_channel`): clips are stored once per video,
so a second row for the same channel would move them off the first on its next read. **Several at
once** (20261212000001): tick cards and "Use N selected", or "Use all" (the category on screen, or
everything) — both loop over `accept_video_suggestion`, so its rules hold for each clip, and "Use
all" picks each exercise's first clip in the queue's own order, so it adds exactly the cards he saw.
`youtube_videos` and `video_sources` are written only by the service role,
through the parsers in `lib/youtube.ts`, from JSON a channel owner writes. **YouTube's player will not
play in a frame under 200 × 200**: the review list's first compact size (176 px wide) stayed blank,
found only by pressing play beside the same clip on the exercise page, which played. The key
(`YOUTUBE_API_KEY`, go-live 2.8) went into production on 2026-12-11: a key in its own Google Cloud
project ("Untapped Potential"), restricted to the YouTube Data API v3. Three runs read ~15,600 clips
and made ~850 suggestions. `vercel crons run /api/cron/video-suggestions` triggers a run without
anyone handling the cron secret; two runs at once are harmless (every write is an upsert) but read
the same pages twice.

**A weekly series is a rule plus ordinary bookings (O5, 20261014000002).** Every week is a normal
`bookings` row with `series_id`, made by `create_booking_series` with `create_booking`'s checks and
paid for the same way (a credit when it is booked), so nothing that reads bookings needs to know
series exist. Weeks are worked out in SQL from the date and the wall-clock time in the studio's
zone (`(date + time) at time zone`), never by adding 7 × 24 hours — a series crossing the clock
change would land an hour out. Every kind of series also ends where the credits do, a clashing
week is skipped rather than double-booked, a series that books nothing rolls back, and stopping
goes through `cancel_booking` so each credit returns exactly as a trainer's cancel returns it.
Today shows the next two weeks of the diary; each client's page shows all of theirs.

**Nutrition is tracking only, and the log is the client's own (O7, 20261016000001).** Targets
(`nutrition_goals`) are staff-written grams of protein, carbs and fat, and `calories` is a
generated column (4/4/9), so the trainer's screen and the client's can never disagree. A
`food_logs` row keeps the calories it was logged with — a label's number, not 4/4/9 — and is
written and removed only by its client (`manages_client`), never by staff. Who tracks is
`has_nutrition_access`, today the workouts rule (everyone but an in-person client) until Terrence
answers who it is for — one SQL function and its mirror `hasNutritionAccess`, so his answer is a
one-line change. **Food search (step 2) reads `foods`, a table with no `tenant_id`** (as are the video catalogue's, below): it is
shared reference data, readable by anyone signed in and written only by migrations and the barcode route. Its 13,355 USDA
rows come from `20261017000002_usda_foods.sql`, which `scripts/build-usda-foods.py` generates from
FoodData Central's downloads — regenerate it, never edit it. `search_foods` ranks by what the food IS
(the part of USDA's name before the first comma, or the species under "Fish,"/"Beef,"), so "salmon" is
salmon and "white rice" is rice. Below those tiers a typed word that ENDS a word in the name comes
first, then one that starts a word, then one buried inside (20261025000003): food names are compounds
whose last part says what they are, so "berries" finds blueberries before babyfood while "cola" no
longer finds "Chocolate dip" before a cola. Substrings still match, so "burger" keeps the
cheeseburger. `verify:nutrition` holds the ranking to real queries. **The barcode
scanner (step 3) caches Open Food Facts products into that same table** (`off:<code>`, `source =
'off'`, rank 3, so they follow the USDA's foods among equally good matches — "nutella" still finds the
jar first) — written with the SERVICE ROLE by
`/api/foods/barcode`, from JSON anyone can edit, so `mapOffProduct` (`lib/open-food-facts.ts`) is
the boundary and `verify:barcode` holds it; no product reaches `foods` any other way. Codes are
stored canonically (UPC-A and UPC-E written out as their EAN-13), so one product has one id. OFF's
numbers are per 100 g or, for a drink, per 100 ml: `foods.unit` ('g' or 'ml') says which, read from
the serving or, when the label gives none, the packet's quantity (`offIsDrink`), and the food then
reads in ml (`CatalogFood.unit`) with the same arithmetic. A log entry names the product (`food_id`) only
if the cache write succeeded — `food_id` references `foods`. The camera decoder is the browser's
`BarcodeDetector` where it exists and ZXing otherwise, deep-imported by path (`barcode-reader.ts`):
the package index would pull every symbology, ~119 KB gzip against ~17. Credit "Product data: Open
Food Facts" (ODbL) wherever a product is shown. **A cached product is never looked up again**, so a
mapping fix reaches only products scanned after it: on 2026-10-25 the real Coca-Cola record came
back as "COCA-COLA SERVICES SA/NV Coca-Cola" (its brand is the company, which contains the name —
the fixture had assumed `brands: 'Coca-Cola'`), and the row already cached kept the old name until
it was deleted. To correct cached rows, delete them (`food_logs.food_id` is `on delete set null`;
each entry keeps its own numbers).

**A reminder has to land while the client can still act on it.** Session reminders
(20261026000001) go out three hours before the studio's own free-cancellation window closes, read
from `policies.cancellation_window_hours` exactly as `cancel_booking` reads it, and never between 9
PM and 8 AM (moved back to 8 PM the evening before, on the studio's wall clock). The first cut
reminded 24 hours ahead, the very hour a 24-hour window closes, so its "Cancel in the app" would
have sent everyone who took it up into a late cancel; nothing in a suite could know that, only
reading the reminder against the policy did. The rule is one SQL claim
(`claim_due_session_reminders`), marked in the statement that returns it, and `updated_at` stands
for "confirmed at" only because no write leaves a booking confirmed except `approve_booking` —
`move_booking` (O24 c, 20261115000001) is that reschedule: a move is news, so it clears
`reminder_sent_at` and lets `updated_at` advance, and a session moved to within half a day gets the
move notice instead of a reminder. Its DB
suite picks a time zone per claim so the time of day is under test control. **Check-in reminders
follow the same rule** (20261106000001): from 7 PM on the due day — or the hour the studio
chose (20261107000004, O20b) — on the studio's clock, swept
hourly — they went out at 3–4 AM until his 2026-11-05 email, because the only run was 08:00 UTC.
**The morning workout reminder** (O20c, same migration) is off until he picks an hour; it is
claimed once, only within three hours of that hour (a 'morning' reminder at 6 PM is skipped, not
sent), and never for a workout already started. In-app and push, no email. Anything that words a date for a reminder reads the STUDIO's calendar (`dueDayText`,
`reminderDay`): 7 PM Eastern in winter is already tomorrow in UTC. **Every email a
studio sends carries its business name and Reply-To its owner** (`lib/email-sender.ts`, the
header boundary; `tenantSender`, the one lookup): a new send takes `sender` and spreads
`...envelope(sender)`, and the two notices to the studio's own staff pass `null`.

**A client's type decides sessions and the shop, and a missing type decides nothing (2026-12-05,
20261205000001).** Only an online client has no sessions: no balance, no request form, and
`request_booking` refuses them (`has_sessions` in SQL, `hasSessions` in the app). The shop shows a
client their type's packages — by its sessions unless `packages.shown_to` names the types — and the
checkout's gate (`purchasablePackage`) reads the same rule as the buyer (`lib/package-audience.ts`),
so the shop and the gate cannot disagree. An offer to one client is outside the rule. A client with
no type keeps everything, as with programming: every client predating types has none.

**A package is sent to one client by an offer, not a Stripe Payment Link (O22,
20261107000003).** The app makes one Stripe call, `checkout.sessions.create`, so it can run on
a key restricted to it; a Payment Link would need more of the key and could be paid by anyone
holding it. A `package_offers` row instead puts one package in front of one client (or a
family member's guardian), and `purchasablePackage` (`lib/package-offers.ts`), the checkout's
gate, lets a package hidden from the shop (`is_active = false`) be bought only by a client with
an offer that has not been withdrawn. Editing a package changes new purchases only: an order
snapshots its sessions and price, and a subscription renews from `sessions_per_cycle` at the
price Stripe holds, so no Stripe price is ever rewritten. A package somebody has bought (a paid
or refunded order, a subscription, credit history) cannot be deleted — `packages_guard_delete`,
which steps aside when the whole workspace is being deleted.

**Messages poll; they do not use Realtime.** Realtime has never been used in this app, and
introducing it under private conversations would put a new, unreviewed RLS surface on the most
sensitive text in the product. An open thread polls through the browser client (same SELECT
policy) and pauses when the tab is hidden. **A send fetches unconditionally** — the first cut
routed it through the same visibility gate, so a message was written, the box cleared, and the
bubble never appeared. Message TEXT never goes to push or email: lock screens and inbox previews
are no place for weights and injuries.

**The dashboard's silent refresh is the most expensive idle code path in the app.**
`PullToRefresh` wraps every dashboard page, and in Next 16 a `router.refresh()` both re-renders
the page on the server and invalidates the client prefetch cache, so every `<Link>` in the
viewport is re-prefetched too. Measured on prod 2026-09-27, an idle trainer tab made 11 requests
(22 function invocations, 27 Supabase calls) every 30s for as long as it sat on screen. It now
refreshes every 30s only while someone has touched the page in the last 2 minutes, every 5
minutes after that, never while hidden, and at once when the tab comes back
(`lib/refresh-policy.ts`, `verify:refresh`). `staleTimes` cannot fix a burst like this — a
refresh invalidates the cache by version, not by age. Any new interval that calls
`router.refresh()` needs the same gating.

**A sandboxed YouTube iframe needs `allow-same-origin`, and nothing but a real browser will
tell you.** The in-app demo player shipped on 2026-09-17 sandboxed without it, so the frame ran
with an opaque origin and every video stayed black for 17 days, past typecheck, lint, a green
suite and a clean build, until Stalanic tried to play one while preparing a demo. It is safe because the frame is
always `youtube-nocookie.com` (the allowlist guarantees it): the token lets YouTube keep its own
origin and grants it nothing of ours. `EMBED_SANDBOX` in `lib/video.ts` holds the string and
`verify:video` asserts it; anything that plays media still has to be watched playing.

**The client agreement is rendered on read — in two languages.** `tenants.waiver_text` stores
the trainer's wording WITH its placeholders (`{{business}}`, `{{cancelWindow}}`, `{{validity}}`);
`renderAgreement` (`lib/waiver-template.ts`) fills them in on `/waiver` and in the editor preview,
and the version trigger re-asks every client whenever the agreement *as read* changes, which it
works out with `public._agreement_as_read` in SQL (20261004000001). The two renderers must agree
token for token — `verify:agreement` reads the migration and holds them together. Until
2026-10-04 the draft's numbers were filled in once, when it was offered, and saved as literal
text: change Policies and the app enforced the new number while every agreement still quoted the
old one, and nobody was re-asked. It was then misdiagnosed the other way round (as a silent
change to what clients read) until `/waiver` itself was read. Read the renderer, not the comment.

**A public storage bucket still needs a SELECT policy.** `public` governs the anonymous HTTP
read path; it does not switch off RLS on the `storage.objects` TABLE. An upsert looks before
it writes, so the `branding` bucket's own owner got "new row violates row-level security
policy" on his first logo upload while every part of the write predicate evaluated true.
Found by uploading a file, not by reading the policy back (20260923000001).

**Two spaces vanish in JSX, and only the DOM will tell you.** Text that follows an
expression and then wraps onto the next line loses the space after `}` — `Times are {tz} time`
rendered as "New Yorktime", and `{n} in-person {noun} not listed` as "client isnot listed".
Both shipped past typecheck, lint, a green suite and a clean build on 2026-09-09, and both
were caught by reading `textContent` in the browser. This has now bitten five times in this
repo. The fifth (2026-09-26) followed a closing TAG, not an expression —
`<span>“{q}”</span> isn&rsquo;t in your` rendered "“Landmine press”isn’t" — while the same shape
in the same file (`</strong> in every`) kept its space, so the source cannot tell you which line
will break. Use `{' '}` at the wrap point, and check the rendered text — not the source — whenever
copy interpolates a value.

**Read a typed time in the studio's zone — production runs in UTC.** `<input
type="datetime-local">` gives wall-clock time with no zone, and `new Date(value)` on the server
reads it in the RUNTIME's zone. From 2026-09-09 to 2026-10-14 every session the trainer booked
was stored four hours early on production (five after the clocks go back) and shown, emailed and
fed to calendars that way, while local dev, a Mac in Eastern time, kept getting it right. Output
had been pinned to the studio zone for months (`formatDateTime`); input never was.
`studioTimeToIso` (`lib/studio-time.ts`) is the only way an action reads a posted time, and
`verify:studio-time` runs under `TZ=UTC` and fails if one reaches for `new Date()`. To see times
as production does, run the dev server with `TZ=UTC`. The browser makes the same mistake one step
earlier, in the client's zone. Until 2026-10-25 the client's request form worked its end time out
with `Date` and sent it as UTC, while its start was read at the studio, so a phone on Pacific
time asking for 6 to 7 PM asked for 6 to 10. A form works an end time out on the clock face with
`addWallClockMinutes`. The suite fails on `new Date()` in any component with a `datetime-local`
field, and runs that half in a child process set to Pacific time.

**A read returns at most 1000 rows, and says nothing when it stops.** `max_rows = 1000`
(`supabase/config.toml`, and Supabase's hosted default) caps every PostgREST response; the rest
is simply not there, with no error and no flag. One client's rows never get near it. A
workspace's rows do: the trainer's Nutrition tab (O18) would have read a week of everyone's food
log, which passes 1000 at about thirty clients logging five things a day, and shown the clients
it lost as not logging. So it adds the days up in SQL (`nutrition_roster`, 20261107000001,
SECURITY INVOKER so RLS still decides) and reads one row per client. Looking for the pattern
found the Business report already doing it: six months of every booking (and every future week
of every series), counted in the app, so a busy studio's "sessions delivered" came out short.
It is now one jsonb value from `business_report` (20261107000002), and `verify:report` puts
1,100 sessions in one month and goes red on the old row read. The exercise library was next
(2026-11-28): his workspace held 665 exercises and his v2 library adds 500, so the one select
behind the library page, the workout builder's picker and the program builder would have stopped
at 1000. `getExercises` now pages (`.order(…, 'id').range()`, 1000 at a time, throwing if a page
fails), the exercise page's categories come back as one `text[]` from `exercise_categories`
(20261128000002), and `verify:library` reads 1,100 back as the trainer. Anything that reads a whole
workspace's rows from a table that grows — logs, bookings, sets, exercises — aggregates in the
database or pages; it never counts what came back.

**A refused server action still resets the form.** React 19 resets a `<form action>` once its
action has run, whatever it returned, so uncontrolled fields (`defaultValue`) lose everything typed
whenever the server says no. On 2026-10-14 a program link already in use wiped the price,
description and checklist typed above it. `required`/`pattern` cover what the browser can check
(the workout builder leans on that); anything only the server can refuse — a unique link, a list
limit — needs controlled fields, as in `program-sale.tsx`. Suspect it in any form whose action
can return `{ error }`.

**And a controlled field is not enough for a select, a checkbox or a radio.** React runs the
form's own `reset()` at the end of the commit, after writing every field. Inputs and textareas
come through, because React keeps their defaults in step with their values. Selects, checkboxes
and radios do not: a select falls back to its first option and a checkbox to where it started,
while state still holds the choice. The next submit posts what the screen shows. On 2026-10-25 a
refused rename left an exercise's category reading "Upper Body", one Save away from re-filing
it. A refused weekly booking came back with "Repeat weekly" unticked over the weekly fields.
Any re-render repairs it, so typing anywhere hides it, and a Save straight after the refusal does
not. A controlled select is `Select` (`components/ui/form`), which keeps its options' defaults in
step. A form whose fields are all in state can cancel the reset (`onReset={(e) =>
e.preventDefault()}`, as `book-client-form.tsx` does for its checkbox). `verify:form-reset`
fails on a bare controlled select.

**An uncontrolled select breaks the same way after a SUCCESSFUL save (2026-11-07).** `reset()`
returns it to the option the server's HTML marked as its default, and React never moves that
mark; inputs, textareas and checkboxes follow new defaults from the server, a select alone does
not. A client's "Trains" dropdown, changed to Hybrid and saved, jumped back to In-person until a
reload — saved in the database, wrong on screen, one Save from writing the old value back. So
`Select` takes `defaultValue` too and marks the chosen option on every change, every select in
the app is `Select` (15 converted), and `verify:form-reset` fails on any bare `<select>`.

**A suite must pass twice in a row without `db:reset`.** `verify:trainer-booking` books into a
fixed future window and, on its first cut, collided with its own leftovers on a second run — so it
only passed on a fresh database. It now clears that window at both ends. A suite that passes only
once is a suite that quietly stops being run.

**And it must clean up in a `finally`, by its stamp — not by the ids it happened to collect.** In
one week three suites leaked: `verify:programs` left a "Shred Day 1" workout and a client
assignment behind on EVERY run since August (and wiped every program in the seed workspace), and
two new suites left rows when a run crashed or was broken on purpose — the rows a broken guard
lets through are exactly the ones in no list. Leaks surface as phantom data in the next manual
walk ("Later · 6 workouts" on a two-week program), so they cost more than disk. The opposite
failure is worse: until 2026-10-25 `verify:expiry` STARTED by deleting every ledger row and
subscription in the seed workspace and zeroing every balance, so each run took client@untapped.dev
to 0 credits and erased their history under the next walk. `verify:messages` wrote into that
client's real thread, marked it read, and ended by deleting every message in the workspace, and it
removed its users' logins but not their profiles (42 had piled up). A suite that needs a clean
slate makes its own clients (both now do), and one that calls something global (the nightly
`expire_credits()` sweep) puts back whoever else it reached. Both end by asserting everyone else
is as they found them. **A balance put back is not a ledger put back:** with that wipe gone,
the weekly-series, trainer-booking and family suites turned out to leave 52 rows of credit history
on client@untapped.dev every full run, each having restored the balance. On 2026-10-27 they moved
onto stamped logins of their own (`series-…`, `tb-…`, `family-…@untapped.dev`) with the same
closing comparison, and two full runs now leave the database identical. `verify:notifications` was the last of these (2026-11-07): signed in as the seed client, it called
`mark_notifications_read()` and `clear_notifications()`, which act on everything the caller can
see, so every full run marked client@untapped.dev's bell read and then emptied it — found when
the notice of a package offer, sent during a manual walk, was gone by the time the client looked.
An RPC that takes "everything I can see" is only safe to call as a login the suite made. Sign in as the seed client
only to read; book, cancel and adjust credits on a client the suite made. `verify:template-copy` was the latest (2026-11-26): it cleaned up only by
collected ids at the end, so two crashed runs left "Copy Squat" exercises under "Core" and turned
`verify:categories` red two suites later; it now sweeps its stamped names first and on a crash. Clean up what a row
cascades from only if it still cascades: `verify:check-ins` deleted its forms and trusted
"check-ins cascade from the form" long after deleting a form began KEEPING its check-ins, and left
583 on the seed client before it was noticed.

**Server code behind `import 'server-only'` can still be driven by a suite.** Run it with
`tsx --conditions=react-server` and the guard resolves to a no-op — `verify:program-sale` calls the
real webhook provisioning (`lib/program-fulfill.ts`) that way. Clear `RESEND_API_KEY` in the script
before the email module loads: `.env.local` carries a real key, and a suite must never mail anyone.

**A suite you have never seen fail proves nothing — break the code once and watch it.** On
2026-10-12 the Core/Stability merge suite passed with a fixture where the exercise with the
history was ALSO the oldest, so "keep the one with history" and "keep the oldest" picked the same
row and the ranking was untested. Swapping the creation order fixed it; deleting `refs` from the
ranking then failed six assertions, as it should. When a suite checks a choice, build the fixture
so the wrong rule picks a different row; when it checks a guard, disable the guard locally
(`alter table … disable trigger`, a weakened policy) and confirm the suite goes red before
trusting it green.

Note what they do *not* cover: they prove units and security boundaries, not that a capability is
reachable end to end. Five shipped bugs were found only by driving the deployed app — most starkly a
rest timer whose column and reader existed while **nothing could ever write it**. Before calling a
feature done, trace the whole path (input field → Zod schema → server action → column → reader) and
exercise it on prod.

**Server actions are not covered by any suite, and their worst failure is invisible.** On
2026-08-14 `export const SET_TYPES` in `actions/logging.ts` made the module throw on load — a
'use server' file may export only async functions — so every `logSet` POST answered 500 and no
set reached the database for hours. `next build` compiled clean, 234 assertions stayed green, and
the client degraded *politely*: a rejected action is indistinguishable from a network fault, so
the offline outbox swallowed every set and told the client "saved on this phone — syncing…"
forever. Nothing looked broken. `verify:actions` now catches that specific class statically;
everything else about an action still needs a real POST on prod.

**This project revokes default privileges, so a new table OR FUNCTION is unreachable until
granted — `service_role` included.** `20260719000003` revokes default table privileges, and
revoking a function from `public` drops the implicit grant every role inherits. On 2026-08-22
both new credit RPCs were revoked from `public` and granted only to `authenticated`, which
silently left the Stripe webhook and the cron unable to call them — subscription cancellation
would have failed to start the credit-expiry clock in production while every other path
looked fine. Name `service_role` explicitly in every new grant; copy the pattern from
`20260815000001_client_tags.sql` (tables) and `20260822000002_credit_expiry.sql` (functions).

**A suite that swaps in the service role proves nothing about RLS.** The 2026-08-14 review found
`verify:renewal` asserting its read-back with the `admin` client while production ran the same query
as the trainer, where `notifications_select` returns zero rows — so a green suite sat on top of a
feature ("reminded 2d ago", and the anti-spam window behind it) that could never work. Assert as the
role the code actually runs as. Where a boundary is enforced in application code rather than by a
policy — anything written with the service role, e.g. `push_subscriptions` — an RLS suite *cannot*
reach it: extract the rule and unit-test it (`lib/push-ownership.ts` + `verify-push-ownership.ts`).

```bash
pnpm typecheck && pnpm lint && pnpm build
```

The Supabase CLI is a local devDependency, not a global binary — bare `supabase …` gives
`command not found`. Use the `pnpm db:*` scripts (or `pnpm exec supabase …`).

Shipping schema to hosted Supabase (`tgpubwahclxstfrivnux`):

```bash
pnpm db:login           # browser OAuth (one time per machine)
pnpm db:link            # prompts for the database password
pnpm db:status          # which migrations are applied vs pending
pnpm db:push            # apply pending migrations
```

**Migrate before deploying.** App code reads columns the hosted schema may not have yet
(e.g. `profiles.managed_by`), and a failed select degrades to empty data — an unmigrated
prod deploy shows a trainer an empty client roster rather than an error.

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
- **Theme:** dark-first brand tokens in `app/globals.css` (Tailwind v4 `@theme`) — near-black canvas, neon-green `--color-brand`, cyan accent. Use token classes (`bg-card`, `text-brand`, …); never hardcode hex.
- **Design system (apply every phase):** `design-system/untapped-potential/MASTER.md` is the UI source of truth (tokens, spacing, component patterns, motion, a11y). Generated via the `ui-ux-pro-max` skill and tailored to our brand. Before building a screen, read MASTER (and any `pages/<page>.md` override); reuse `components/ui/` primitives; run its Pre-Delivery Checklist (tabular-nums on data, visible focus rings, `cursor-pointer` + `transition` + `active:scale` on controls, one primary CTA, SVG icons not emoji, responsive at 375/768/1024, `prefers-reduced-motion`). Re-run the skill (`search.py … --design-system`) when starting a materially new surface.
- **Auth:** Supabase Auth. Local dev auto-confirms email; production uses the confirm/`check-email` path. New signups get a `profiles` row via a DB trigger; app code sets up tenant membership.
- **Validation:** Zod schemas in `lib/validators.ts`, shared by forms and server actions.
- **Never commit** `.env.local` (gitignored) or the generated `public/sw.js`.
