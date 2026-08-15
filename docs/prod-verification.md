# Production verification pass

A repeatable, end-to-end smoke test of the Phase 2 coaching core on **real production** —
run the flows a trainer and client actually use, from two accounts, and log what breaks.

Everything lives under an isolated **`qa-sandbox`** tenant with `qa-*@untapped.dev` logins, so
it never touches the real studio and tears down cleanly. Safe to run against prod.

---

## 0. Stand up the sandbox

The seed script needs the hosted project's URL + service-role key in the environment (the same
values in a production `.env`). It provisions the tenant, two logins, credits, availability, a
workout due today, and a check-in due today.

```bash
cd web
pnpm qa:status          # is the sandbox on the project I'm pointed at? (read-only, always safe)
pnpm qa:seed            # stand up locally
pnpm qa:teardown        # remove everything
```

Every run prints the project it is targeting on the first line. Against a **remote** database the
seeder refuses unless you pass `--production`, because the same command otherwise seeds your
laptop or the live app depending only on which env file was loaded.

For the hosted project, add `--linked`. It targets whatever `pnpm db:link` linked and prompts for
the service_role key (Supabase dashboard → Project Settings → API Keys), hidden — so there is no
env file to create, forget about, or commit, and the key never reaches disk or shell history:

```bash
node scripts/qa-seed.mjs --status --linked                  # check (read-only)
node scripts/qa-seed.mjs --production --linked              # stand up, deliberately
node scripts/qa-seed.mjs --teardown --linked                # remove everything
```

> There is deliberately no `.env.production`. Every production variable in Vercel is stored as
> **sensitive**, so `vercel env pull` returns `[SENSITIVE]` placeholders rather than values —
> it cannot supply these credentials at all. `--linked` exists because of that.

Re-running the seed is safe — it resets to a known state (one workout, one check-in, 5 credits)
and re-stamps the "due today" dates, so you can start a fresh run any day.

**Logins** (open the client in a second browser or a private window so both sessions coexist):

| Role    | Email                     | Password                              |
|---------|---------------------------|---------------------------------------|
| Trainer | `qa-trainer@untapped.dev` | printed by the seed script, per run   |
| Client  | `qa-client@untapped.dev`  | printed by the seed script, per run   |

The password is **generated fresh on every run** and printed at the end — copy it from there, or
set `QA_SEED_PASSWORD` yourself before running. Re-running re-points both logins at the new
password.

> Do not write the password back into this file. These are real, email-confirmed accounts, and
> `qa-trainer` is an **owner** of the `qa-sandbox` tenant — against production that is a working
> login to the live app. It was published here once, in the same change that removed the
> hardcoded literal from the script; `qa-sandbox-2026` should be treated as burned, and the
> sandbox torn down (`--teardown`) after every prod run.

**Prerequisites**
- Prod migrations applied (`pnpm db:status` shows none pending) — the app reads columns the
  schema must already have.
- For the **push** step only: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
  set in Vercel **and** a deploy shipped after they were set. On iOS, web push requires the PWA
  be **installed to the home screen** first.
- Live Stripe isn't wired on prod, so there's no card checkout to test — the seed grants credits
  directly, which is all the booking flow needs.

Mark each row ✅ / ❌ and jot the issue. I'll fix whatever comes back ❌ and we re-run.

---

## 1. Auth & shell
- [ ] Client logs in → lands on the dashboard (not onboarding — the sandbox client is pre-onboarded).
- [ ] Trainer logs in → sees the client roster with the QA client on it.
- [ ] Bottom nav does **not** float on a cold launch of the installed PWA (the recurring iOS bug).
- [ ] Tab switches feel immediate (< ~1s), no multi-second stall.

## 2. Booking → approval → credit
- [ ] Client → Scheduling: available slots show for a location (all-week availability is seeded).
- [ ] Client requests a session → confirmation, and the pending request appears.
- [ ] Trainer → Activity bell shows "requested a session"; the request is in their queue.
- [ ] Trainer approves → client sees it confirmed; a credit is deducted (was 5).
- [ ] Trainer declines a second request → the held credit is restored.

## 3. Workout logging (incl. offline)
- [ ] Client → Workouts: "QA Full Body A" is listed for today.
- [ ] Open it → prescribed sets/reps/rest show for Back Squat + Bench Press.
- [ ] Log actual reps/weight on a set → it persists across a reload.
- [ ] **Offline:** turn on airplane mode, log another set → it's accepted locally; reconnect →
      it syncs, no duplicate row.
- [ ] Previous session's numbers appear inline next time the workout is opened ("last session").

## 4. Check-ins → reply
- [ ] Client → Check-ins: "QA Weekly Check-in" is due today.
- [ ] Client submits: a scale (1–10), a text answer, and a **progress photo** upload.
- [ ] Trainer → Activity bell shows "submitted a check-in"; opens the submission with all answers
      + the photo rendering (signed URL, not broken).
- [ ] Trainer replies in the thread → client sees the reply and a "trainer replied" notification.

## 5. Progress & client detail (trainer)
- [ ] Trainer → the QA client's detail page: intake, progress trends, recent check-ins, recent
      workouts all render.
- [ ] The submitted check-in and logged workout from steps 3–4 show up here.

## 6. Profile & business
- [ ] Client → Profile: upload an avatar (use a real multi-MB phone photo, not a tiny test image)
      → it appears, and shows on the trainer's roster + client detail.
- [ ] Client removes the avatar → falls back to initials.
- [ ] Trainer → Business: edit business name + bio → saves and persists on reload.

## 7. Notifications
- [ ] The bell's unread badge tracked each event above.
- [ ] Tapping a notification marks it read and routes to the right screen.
- [ ] "Mark all read" / "Clear" behave.

## 8. Web push  *(only if VAPID keys are set — otherwise the toggle is hidden; skip)*
- [ ] Client → Activity: "Push notifications" card shows; tap **Turn on** → browser permission
      prompt → grants → card flips to "on".
- [ ] From the trainer account, submit an event to the client (e.g. reply to their check-in).
- [ ] An OS notification arrives on the client device with the right title/body.
- [ ] Tapping it opens/focuses the app on the linked screen.
- [ ] Client taps **Turn off** → no further pushes arrive.

## 9. Password reset
- [ ] Log out → "Forgot password" → enter the QA client's email.
- [ ] The reset email arrives; its link opens the set-password page.
- [ ] Set a new password (with the confirm field) → can log in with it.

## 10. Accessibility spot-check
- [ ] VoiceOver (iOS) / TalkBack pass over login, dashboard, a check-in form, the workout logger:
      every control is announced with a sensible label; nothing is a silent icon-only button.
- [ ] Keyboard focus rings are visible on every interactive element (tab through a form).
- [ ] `Reduce Motion` on → transitions degrade to fades, no springy overshoot.
- [ ] 375 px wide (phone): no horizontal scroll; tap targets ≥ 44 px.

---

## Teardown

```bash
cd web
node --env-file=.env.production scripts/qa-seed.mjs --teardown
```

Removes the tenant (cascading all its data), the two logins, and their uploaded avatars /
check-in photos.
