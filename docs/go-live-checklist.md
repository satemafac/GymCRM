# Go-live checklist

**Opened 2026-08-14.** Everything deferred during the build, parked here deliberately rather than done early — most of it is content, credentials or physical-device checks that can only be settled close to launch. Tick items off as they land; nothing here is blocked on engineering unless it says so.

Status of the build itself: **Phases 0–3 complete and live** at untapped-potential-rho.vercel.app. This list is what stands between "live" and "real clients using it".

---

## 1. Needs Terrence

| # | Item | Why it blocks | Where |
|---|---|---|---|
| ~~1.1~~ | ~~**Exercise muscle mappings**~~ | ✅ **Returned and applied 2026-09-07** — all 15 answered, 6 re-mapped, "Rockies" identified as Rocky sit-ups, Mobility relabelled "Target area", library now 128. Migration `20260830000001_muscle_map_round2.sql`. **Next round should not be a spreadsheet** — he asked to edit the maps himself (Phase 3.6). | [notes](exercise-muscle-review.md) |
| 1.2 | **Package prices** — confirm $1,500/10, $1,800/12, $600/4 or correct them | Clients buy at whatever is configured | `/dashboard/scheduling` |
| 1.3 | **Cancellation window** — currently 24h | Drives whether a late cancel forfeits a credit. **He sets this himself.** The client agreement quotes it live (since 2026-10-04 — before that the number froze when the draft was saved), so changing it asks every client to agree again. | Business profile → Policies |
| 1.3b | **Client agreement wording** — his actual text, reviewed by someone qualified | Every client must agree before using the app; the app ships a *draft*, not legal advice. He confirmed on 2026-09-07 that he already has one typed up and will send it. Renamed from "waiver" per his 2026-09-09 email — the document title now derives from the tenant name (`{business} Client Membership Agreement`), so this row is his **wording**, not the title. | Business profile |
| 1.3c | **Credit validity** — confirm 90 days, and per-package overrides if any | Decides when unused sessions are forfeited. **He sets this himself**; the client agreement quotes it live, so changing it asks every client to agree again. | Business profile → Policies |
| 1.3d | **Facility waiver / membership agreement** — the studio's own liability document | *New 2026-09-07.* The studio owner runs a law firm and requires it from anyone who enters the building, including us on demo days. Promised on the call; **not mentioned in his 2026-09-09 email — chase it.** Recommendation is that it stays on paper at the studio: it is the studio's document and the studio's liability, and putting it in his app implies he owns it. | decision, then Business profile |
| ~~1.3e~~ | ~~**90-day expiry inside what clients accept**~~ | ✅ **Decided 2026-09-09.** One document, carrying expiry *and* cancellation, renamed to something like **"Untapped Potential Client Membership Agreement"** — his call, in writing. Both clauses are already in `waiver-template.ts`; what is left is the rename plus interpolating the real policy numbers. Tracked in [meeting notes §7](meeting-2026-09-07.md). | Business profile |
| 1.4 | **Real availability** per location | Clients can only book into windows that exist | `/dashboard/scheduling` |
| 1.5 | **His check-in questions** — the actual weekly set | Check-ins are his #1 feature; the demo set is placeholder | `/dashboard/check-ins` |
| 1.6 | **Exercise library review** — names, categories, which need demo links | 128 in the library (127 from his sheet + Bottoms up carry); some shorthand may still be wrong **He is expanding it himself (2026-10-07)**; his updated file becomes the default library for new workspaces — **received 2026-10-07** as `docs/exercise-library-v2.json` (499 exercises, proposed categories awaiting his sign-off). Core/Stability merge + a Performance category: Phase 3.8. | `/dashboard/library` |
| 1.7b | **Classify the roster** — who is in-person, online or hybrid | In-person clients lose the Workouts tab and cannot read any programming; everyone is unclassified (= full access) until he says otherwise | `/dashboard/clients` |
| 1.7 | **Branding** — final app name, logo, colours; his bio + profile photo | Working title is "Untapped Potential". **Bio and photo are self-serve today; logo and colours have nowhere to go** — `tenants.branding` is written once at signup and read by nothing. A branding screen is Phase 3.7 §7; until it ships, this row is blocked on us, not on him. | `/dashboard/business` |
| 1.8 | **Legacy Acuity credit balances** per client | Existing clients must not lose paid-for sessions. **Decided 2026-09-07: no import tooling.** He will let existing Acuity credits run down, have clients register normally, then set balances by hand — "I'm not really concerned with them doing work to re-register, that's on them." This is now the plan, not the fallback. | credit adjust on each client |
| 1.8b | **Expiry for imported balances** | An import grants with no deadline, so legacy credits never expire until someone sets one — deliberate (don't silently expire what another system sold), but it is a decision he should make per client | roster → Change expiry |
| 1.9 | **Stripe activation** — his own account, live keys | Test keys today; no real money can move. **Currently a platform-level env var, so it needs us** — Stripe Connect (Phase 3.7 §5) turns this into his own hosted onboarding, at which point 2.4 disappears entirely. **He already has a Stripe account** — the one used for the sandbox — so production goes on it (2026-10-04). | Vercel env → then Connect |
| 1.10 | **Video retention** — how long form-check clips are kept (the *withdraw* path no longer leaks orphans; a deleted assignment or client still can) | Nothing auto-deletes them today, deliberately: silently removing a client's coaching history is his call, not a default. Clients can withdraw their own; trainers cannot delete either the row or the object. The same job should sweep **orphaned objects** — deleting an assignment or a client cascades the `form_videos` row away but leaves the file in the bucket, unreachable and still billed | decision, then one purge job covering both |
| 1.11 | **Voice-note feedback** — does he actually want it in-app? | He said "send voice messages back"; v1 is text only, on purpose (see build-phases). A voice note over text may be enough — worth asking before building a recorder. **Fold this into the in-app messaging decision** (roadmap §4.6b): he asked for free-flowing chat on 2026-09-07, and a voice note is a message type, not a separate feature. | decision |
| ~~1.12~~ | ~~**MyFitnessPal link**~~ | ✅ **Received + researched 2026-09-09.** Their API is private, partner-only, and **closed to new applicants** (the public API was deprecated Feb 2019). A premium subscription grants nothing, and **we are not applying** — the programme is shut, so an application goes nowhere. **Do not accept Taelor's login** — it breaches their terms, risks her account, and teaches us nothing; ask for a screen-share instead. Build on USDA FoodData Central + Open Food Facts. See [meeting notes §7](meeting-2026-09-07.md). | roadmap §4.9 |

## 1b. Still needs us — and the plan to stop needing us

Audited 2026-09-09 against the goal of a fully self-served, self-managed environment. Every
row here is something the trainer cannot do himself today. All four are folded into
**Phase 3.7**, and each one's fix is what removes it from this list permanently.

| Gap | Today | Fixed by |
|---|---|---|
| **Payments** | One platform `STRIPE_SECRET_KEY`; one Stripe account for the whole deployment | Stripe Connect — his own hosted onboarding (3.7 §5) |
| **Sending identity** | 🟡 **Built 2026-10-26, not yet deployed.** Client-facing email is `"<business name>" <RESEND_FROM_EMAIL>`, Reply-To the owner's address; notices to staff keep the platform identity. Still one `RESEND_API_KEY` / `RESEND_FROM_EMAIL` — 2.3 (a verified sending domain) is still needed | Per-tenant From name + Reply-To on the platform domain (3.7 §6). After deploy: send one invite to a non-owner inbox and check the From name and that Reply goes to the owner |
| **Logo & colours** | `tenants.branding` written once at signup, read by nothing | Branding screen (3.7 §7) |
| **Moving a roster in** | `inviteSchema` takes one email; the form posts one at a time | Bulk invite (3.7 §8) |
| **Us helping him** | No UI to invite staff — the invite form hardcodes `role=client` | Expose staff invites; `app_role`, `inviteSchema` and `accept_invitation` already support it (3.7) |

Support stays **inside** his tenant: an invitation he issues and can revoke, under the same RLS
as every other member. No impersonation, no platform back door — RLS remains the one boundary.

## 2. Needs Stalanic (config / infra)

| # | Item | Notes |
|---|---|---|
| 2.1 | **Fix the demo locations** | Prod has *Frederick + Rockville*; his real locations are **Frederick + Vienna, VA**. Rockville is demo data. |
| 2.2 | **Custom domain** | Currently `untapped-potential-rho.vercel.app` |
| 2.3 | **Resend custom sending domain** — 🔴 **LAUNCH BLOCKER, re-assessed 2026-09-26: this is not a spam problem** | The built-in mailer rate-limits hard (a few/hour) — will not survive mass-inviting real clients, **or program sales**: the welcome email carrying a buyer's sign-in link goes out from the shared `onboarding@resend.dev` today. It arrived in testing, but a spam-foldered sign-in link means a paying customer cannot get in. **An invite landed in spam live during the 2026-09-07 demo**, in front of the client — this is no longer theoretical. He also flagged the free-plan invite cap in the same breath.

**Worse than spam (2026-09-26).** Resend's shared `onboarding@resend.dev` sender [only delivers to the address that owns the Resend account](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain); anyone else gets `403 "You can only send testing emails to your own email address"`. Every email test in this project passed because every recipient was the owner or a `+` alias of it — the demo invite that "landed in spam" included. **Terrence is not the owner, and neither is any of his clients.** Of the app's ten email types, only invites and mass email surface a send failure; the other eight notify through a silent `catch {}`. The worst is `sendProgramWelcomeEmail`, which carries a buyer's ONLY sign-in link: a stranger can pay and never get in, and nobody is told. **Confirm first:** if production's `RESEND_FROM_EMAIL` is already on a verified domain, this does not apply — check Resend → Domains. |
| 2.4 | **Stripe live keys into Vercel env** | Paired with 1.9. Claude cannot set secrets. |
| 2.5 | **Remove demo/test data before real clients** | See §4 |
| ~~2.6~~ | ~~**Terrence's own trainer login on production**~~ | ✅ **Done 2026-09-09.** He signed himself up and is testing: "I just created my account and will begin testing it over the next few days." Getting-started guide sent with it. Feedback now comes from him driving, not from us screen-sharing. |
| 2.7 | **Correct the sessions booked before the time fix** — 🔴 before launch | From 2026-09-09 until `baa734a` went live (2026-10-14 16:46:58 UTC), every session a trainer booked in was stored four hours early (five after the clocks change) and the client was emailed that time. The fix does not move existing rows. Run the check below in the Supabase SQL editor, look at `was_typed`, then the update **once**; tell anyone affected. A row whose `was_typed` looks wrong was probably rebooked by hand to make it display right — fix that one by hand instead. |
| 2.8 | ✅ **Done 2026-12-11.** **A YouTube Data API key, for suggested demo videos (O17)** — its own project ("Untapped Potential"), restricted to the YouTube Data API v3, sensitive in Vercel Production; three runs read ~15,600 clips, ~850 suggestions. | Google Cloud → a project → enable "YouTube Data API v3" → an API key restricted to that API, into Vercel as `YOUTUBE_API_KEY`. Free: 10,000 quota units a day. **O17 is built (2026-11-28) and this key is now the only thing it waits on.** It reads channels rather than searching: about 1 unit per 50 clips, so his six channels cost a few hundred units once and a few a day after. Claude cannot create or enter keys. **After setting it:** redeploy, then Vercel → Settings → Cron Jobs → `/api/cron/video-suggestions` → Run (twice or three times: the first full read spans runs). Its JSON reply shows clips read and suggestions made; Library › Suggested videos shows them. |


**2.7 — the check, then the correction** (production, `tgpubwahclxstfrivnux`):

```sql
-- 1. Sessions a trainer booked before the fix (read-only)
select b.id, t.name as workspace, coalesce(p.full_name, p.email) as client, b.status,
       to_char(b.starts_at at time zone 'America/New_York', 'Dy Mon DD HH12:MI AM') as app_shows,
       to_char(b.starts_at at time zone 'UTC',              'Dy Mon DD HH12:MI AM') as was_typed
from public.bookings b
join public.credit_ledger l on l.booking_id = b.id
 and l.type = 'booking_deduct' and l.note = 'Session booked by trainer'
join public.tenants t  on t.id = b.tenant_id
join public.profiles p on p.id = b.client_id
where l.created_at < '2026-10-14 16:46:58+00'
order by b.starts_at;

-- 2. Put them at the time that was typed. ONCE: a second run moves them again.
update public.bookings b
set starts_at = (b.starts_at at time zone 'UTC') at time zone 'America/New_York',
    ends_at   = (b.ends_at   at time zone 'UTC') at time zone 'America/New_York'
from public.credit_ledger l
where l.booking_id = b.id
  and l.type = 'booking_deduct' and l.note = 'Session booked by trainer'
  and l.created_at < '2026-10-14 16:46:58+00';
```

## 2b. Shipped 2026-08-22 — verified locally, needs a prod pass

From the 2026-08-21 voice memo. All four are pre-launch, and the first two are live in code:

| # | Item | State |
|---|---|---|
| 2b.1 | Waiver gate | Built + `verify:waiver` (18). Walked locally on both roles at 375px: trainer writes it, client is gated, acceptance recorded, edit re-prompts. **Needs the same walk on prod once he supplies real text.** |
| 2b.2 | 90-day credit expiry | Built + `verify:expiry` (27 + 18). Sweep exercised through the real cron route locally. **On prod: confirm the Vercel cron appears after deploy, and that `CRON_SECRET` is set — the route fails closed without it, so a missing secret means credits silently never expire.** |
| 2b.3 | Client type + programming gate | Built + `verify:gating` (21). Walked locally: trainer sets it, tab disappears, direct URL 404s, purchased program still opens. **Needs Terrence to actually classify the roster** — everyone is `null` (= full access) until he does, deliberately. |
| 2b.4 | Sellable programming upgrade | `packages.grants_programming` checkbox on a package. **Needs a price and a name from him** if he wants the self-serve route; otherwise he just flips the type by hand. |
| 2b.5 | Form-check videos | Built + `verify:form-videos` (23), walked end to end locally including a real upload and playback. **Two open decisions below (1.10, 1.11), and one device check (3.4).** |

**Deployed to production 2026-08-22.** Migrations `20260822000001-4` applied and verified by
schema dump, not by the CLI message — `db push` printed its usual pg-delta certificate error
and "Finished" regardless. Confirmed live from outside: `/login` 200, `/waiver` redirects when
signed out, both cron routes fail closed with 401, `CRON_SECRET` present in the Vercel
production env, and the `form-videos` bucket exists with a 100 MB cap and the three video mime
types.

**Signed-in walk completed on production 2026-08-30**, driven on both roles in the browser.
Four of the six steps are done and the two that remain are genuinely out of reach from a
desktop browser, not skipped:

| # | Step | Result |
|---|---|---|
| 1 | Waiver written, client gated, agreed | ✅ Draft loaded on Business profile and saved. The client was redirected to `/waiver` ("Before you start"), agreed, and landed on the dashboard. Rendered at 375px with headings on their own lines and no mid-sentence breaks — the `96095ff` fix confirmed on a real narrow render, which is where it was wrong before. |
| 2 | Edit the waiver → the same client is re-asked | ✅ Added a "Late cancellations" clause (1446 → 1546 chars). The client who had agreed **minutes earlier** was asked again, and the page showed the new clause. The version trigger works. |
| 3 | In-person client cannot reach programming | ✅ No Workouts tab in the client nav; `/dashboard/workouts` redirects to `/dashboard`; a direct `/dashboard/workouts/<id>` returns **404**. (That id belonged to another client, so the 404 proves RLS at minimum — but an in-person client has no assignments to reach, which is the intended end state.) |
| 4 | Buy a package → "Use them by …" with the right date | ⛔ **Needs a card.** Not driveable here. The engine itself is proven: the trainer's Credit history on a test client shows the real sweep — `Adjusted +4 → 4 left` (Aug 29, 7:45) then `Expired −4 → 0 left` (7:47). |
| 5 | Form check from a real phone over cellular | ⛔ **Needs a phone** — see §3.4. The trainer's review queue correctly renders nothing while no video exists. |
| 6 | Vercel dashboard shows three cron entries | ⛔ **Dashboard only.** Confirmed as far as possible: `vercel.json` declares all three, and `/api/cron/expire-credits`, `/api/cron/expire-invitations` and `/api/cron/check-ins` each answer **401** unauthenticated. Re-confirmed the CLI cannot read registration back — `vercel inspect --json` has no `crons` key. |

Also verified in the same pass, both roles:

- **Credit history (`0a1b90d`)** on the trainer's client page *and* the client's own Sessions
  screen ("Where my sessions went", 39 entries). Engine vocabulary is translated for the
  reader — "Session booked", "Package purchased", "Membership renewed", "Request declined —
  returned", "Expired" — each with the running balance. This is the screen that settles "I paid
  for four in October" without a database dump.
- **Client type** is trainer-owned per client (In person / Online / Hybrid) on the roster.

**Left on production by this walk:** the waiver is now live at version 2 and gates every client,
and the test client has accepted it twice. That is the feature working as intended, not
residue — but it does mean every other client will be asked on their next visit.

## 3. Verification that needs a device or elapsed time

Everything else is covered by the automated suites; these genuinely cannot be:

| # | Item | Why it is still open |
|---|---|---|
| 3.1 | **PR badges rendering** | Needs two sessions of one exercise on **different days** with an improvement. Logic covered by 5 unit assertions; never seen live. |
| 3.2 | **Web push on a real phone** | Requires the PWA installed to a home screen (iOS mandates it). `verify:push` covers the RLS boundary, not the OS notification arriving. The in-app iOS guide (Activity tab) now tells a client how to install; that path itself is unwalked on a real device. |
| 3.3 | **Offline logging + rest timer together** | Needs real network throttling on a device. Offline idempotency itself is covered by `verify:workouts`. |
| 3.4 | **A real phone video over cellular** | Locally the upload path is proven with a synthetic file on localhost. What that cannot prove is a 60-second iPhone clip (quicktime, tens of MB) over a gym's 4G — the exact case the category's worst reviews are about. Film one set on his phone before real clients do. |
| 3.5 | **The barcode scanner on a real iPhone (installed PWA) and an Android phone** | Built 2026-10-25 (nutrition step 3) in a cloud session with no camera and no route to Open Food Facts. Unproven: the rear camera opening inside the **installed** iPhone PWA (Safari has no `BarcodeDetector`, so this is the ZXing path) and in Android Chrome (the native path); a packet reading in reasonable light; the camera light going **off** on close, on a read and on leaving the page; a refused camera permission falling back to typing; and one real lookup each of a found product, a barcode Open Food Facts lacks, and one without nutrition. Scan a canned drink too: its serving should read in ml. `verify:barcode` covers the numbers and the mapping, not the camera. |
| 3.6 | **A session reminder arrives before free cancellation closes** | Book a client (and a family member) for about two days ahead at a daytime hour, then wait: about 27 hours before the session (three before a 24-hour window closes; 8 PM the evening before for an early-morning session) the reminder should arrive as a push on the installed PWA and as an email (the guardian's, for the family member), From the studio's name with Reply-To its owner — studio time, location, and "cancel by … to keep your credit", nothing else. Needs migration `20261026000001` applied, the hourly cron live and elapsed time; `verify:reminders` covers the words and `verify:reminders:db` the rule, not delivery. |

## 4. Demo/test data currently on production

Deliberately left as a live demo — **remove before real clients onboard**:

- **"Plank variations"** (2 × 30s, **30s rest**) on the Core workout template — the only item with rest prescribed, so it is the working demo of the rest timer
- Test sets logged for **Atem** on 2026-08-11 (Bicycle crunches, Plank variations)
- Demo clients on the roster (Atem, Karl, Shawn) and the **Rockville** location
- **"12 Week Shred" program** (`/p/anu-lifestyle/12-week-shred`) — ⚠️ **live and buyable again
  as of 2026-09-09**, at $49.00. It was unpublished on 2026-08-22 and this list said so; a
  check from outside during the Phase 3.6 deploy found it serving 200 with a working Buy
  button. Most likely republished to demo the storefront on the 2026-09-07 call, where
  Terrence saw it working and liked it (¶486–496).

  **Nothing can be charged today** — Stripe is still on test keys. But this is precisely the
  page §1.9/§2.4 turn into real money: the moment live keys land, a stranger with the link
  buys a programme for real. **Decide before those keys go in**: unpublish it, or leave it up
  deliberately as his first live product. Verify by the public URL rather than the toggle —
  `public_program()` filters on `is_published`, so a 404 means the flag really moved. Lower body / Upper body / Core attached,
  plus two test-mode sales: one to `john@mail.com` (revoked, account removed) and one to
  `anustalanic+3@gmail.com`, which is a real working client account with three assigned
  workouts.

  Created 2026-08-16 to prove the whole funnel with a real Stripe payment and a real inbox.
  It had still been live and buyable until now; that mattered because it would have become a
  real charge the moment Stripe live keys land (§1.9). Verified by the public URL rather than
  by the toggle: `public_program()` filters on `is_published`, so a 404 means the flag really
  moved in the database and not just in the UI.

  **The buyer keeps it, deliberately.** `programs_purchased_select` reads a purchased
  programme whether or not it is published — buying it is a permanent claim. Unpublishing
  removes it from sale, not from the people who paid; confirmed live, the test buyer still
  opens all three workouts. Re-publishing is one tap on the Live/Draft toggle if the funnel
  ever needs re-proving.

  It cannot be deleted through the app, by design: `program_purchases.program_id` is
  `on delete restrict`, so a sold program outlives the trainer's ability to remove it — a
  receipt should not be able to point at nothing. Deleting it needs the sale row to go first,
  which is a database action rather than a feature, because a "delete a sale" button would hand
  every trainer a way to erase financial records:

  ```sql
  -- Both test sales, then the programme. The workouts assigned to the test buyer go too,
  -- via the client removal in the app (Clients → Remove).
  delete from program_purchases where program_id = (select id from programs where slug = '12-week-shred');
  delete from program_templates  where program_id = (select id from programs where slug = '12-week-shred');
  delete from programs where slug = '12-week-shred';
  ```

  Unpublishing is enough to make it invisible and unbuyable; the delete is only for a clean
  database at launch.
- A `credits_low` reminder sent to **Karl** on 2026-08-14 while verifying the renewal radar —
  harmless, and it ages out of the 7-day quiet window on its own
- ~~`qa-sandbox` tenant on production~~ — **✅ verified clean 2026-08-14** against
  `tgpubwahclxstfrivnux`: no `qa-sandbox` tenant, no `qa-*@untapped.dev` logins. The seeder was
  never pointed at production, so the password that used to be hardcoded in the repo
  (`qa-sandbox-2026`, removed 2026-08-14) was never a working login to the live app. Nothing to
  tear down; no key rotation needed.

  Re-check any time the sandbox is used against prod — read-only, run from `web/`. It targets
  the linked project and prompts for the service_role key (Supabase dashboard → Project
  Settings → API Keys); no env file, nothing on disk, nothing in shell history:

  ```bash
  node scripts/qa-seed.mjs --status --linked
  ```

  If it ever reports the sandbox exists, re-run with `--teardown` instead of `--status`. The
  password is random per run now, and seeding a remote database additionally requires an
  explicit `--production` flag.

  Do **not** try to build a `.env.production` for this: every production variable in Vercel is
  stored as sensitive, so `vercel env pull` writes `[SENSITIVE]` placeholders rather than the
  real values.

## 5. Known roadmap items not built

Not defects — scoped out or superseded. Listed so they are decisions, not surprises.

| Item | Roadmap ref | Status / recommendation |
|---|---|---|
| **"Running low" renewal radar** | §4.8, §8.2 (P0→P1) | ✅ **Built + verified on production 2026-08-14.** On the trainer's Today screen, under Requests: clients out of or low on sessions, failed/cancelled subscriptions, and credits expiring — worst first, with one-tap Remind (in-app + email + push) and "reminded Xd ago" so nobody gets chased twice. |
| Per-exercise **metric templates** (cardio = time/incline/speed, isometric = work-time) | §4.4 | Not built. `reps`/`weight` are free text, so "30s", "AMRAP", "6.0 mph" all work today. Low value unless he asks. |
| **Superset navigation** in the player (bracketed A1/A2 stepping) | §4.4 | Labels render (`A1`), stepping does not. Cosmetic. |
| Inline video **inside** the player | §4.4 | Video lives on the exercise detail page, one tap away. |
| Two-way Google Calendar sync | §4.2 | Deliberately Phase 4; iCal feed ships today. |
| Nutrition | §4.9 | **Confirmed wanted 2026-09-07** — promoted to P1 and leads Phase 4. He described food/barcode logging against per-client macro targets, and wants MyFitnessPal integration investigated first (see 1.12). |
| **In-app messaging** | §4.6b | *New 2026-09-07.* Free-flowing trainer↔client chat. He named this and nutrition as "the next and probably final two pieces of the puzzle". |
| **Trainer-side scheduling** | §4.2 | *Gap found 2026-09-07.* The roadmap claimed "trainer-created bookings skip approval"; that path was never built. Now P0 in Phase 3.6. |

## 6. Launch sequence (suggested)

**Target: a beta soft launch in November 2026** (agreed 2026-10-04), gated on [build-phases Phase 3.8](build-phases.md): live Stripe, the sending domain, a trainer-booked session walked to a client's phone, and clean data.

**Payments: from 2027-01-01** (decided 2026-11-07, [meeting](meeting-2026-11-07.md) 12:23–13:10). He keeps Square through 2026-12-31, so the tax year runs through one system, and moves clients only once he has left Frederick. The app can go live before then without taking payments. So step 3's live keys go in during December, with the real-card test, and Acuity ($34/month) and Square are cancelled after the switch. Two device checks are now his this week: **§3.4** (he sends a form-check video from his phone mid-workout) and **§3.5** (he scans a barcode in Nutrition). His website copy ("Frederick and the DMV" → Northern Virginia) waits until his clients have been told, about 2026-11-20. That is confidential until then (build-phases O28).

0. ~~Give Terrence his login (§2.6)~~ — ✅ **done 2026-09-09, he is testing.** Several §1 items are now things he can settle *in* the app rather than send us.
1. Terrence returns §1 content → configure §1.2–1.8 in the app
2. Fix §2.1 locations; set up §2.2 domain and §2.3 email domain
3. Stripe live keys (§1.9 + §2.4), then one real card transaction end to end
4. Clear demo data (§4)
5. Set legacy balances by hand as clients register (§1.8 — no import, decided 2026-09-07)
6. Walk §3 on his phone once clients are logging
7. He cancels Acuity, Square, My PT Hub
