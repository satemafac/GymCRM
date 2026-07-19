# Untapped Potential — Design System (MASTER)

Source of truth for UI across all build phases. Generated with the `ui-ux-pro-max`
skill, then tailored to our real brand. **When building any page/component, read this
first**; if `design-system/untapped-potential/pages/<page>.md` exists, its rules override
this file. Run the Pre-Delivery Checklist (bottom) before shipping UI.

Stack: Next.js 16 (App Router) · Tailwind v4 (`@theme` in `web/src/app/globals.css`) ·
installable PWA · **dark-only**, mobile-first (clients live on phones).

## Product & pattern

- **Type:** operations dashboard + service booking (trainer ⇄ client). Data-dense but
  scannable; status-driven (requested/confirmed/completed/no-show).
- **Style:** Modern Dark — near-black canvas, layered surfaces, one neon-green primary
  action per view, restrained glow. Premium and athletic, never cluttered.
- **One primary CTA per screen.** Secondary actions are outline/ghost, visually subordinate.

## Color tokens (authoritative — from untappedpotential.fit)

Defined in `globals.css @theme`. **Never hardcode hex in components — use the token class.**

| Role | Token / class | Hex |
|---|---|---|
| Canvas (page bg) | `bg-canvas` | `#0d0d0d` (never pure #000 — OLED smear) |
| Card surface | `bg-card` | `#161616` |
| Elevated surface | `bg-elevated` | `#1e1e1e` |
| Border | `border-border` | `#2a2a2a` |
| Border strong / hover | `border-border-strong` | `#3a3a3a` |
| Foreground | `text-fg` | `#fafafa` |
| Muted text | `text-muted` | `#9ca3af` (≥4.5:1 on card ✓) |
| Subtle text | `text-subtle` | `#6b7280` (labels/meta only, not body) |
| **Primary / brand** | `text-brand` `bg-brand` | `#73db00` |
| On-brand text | `text-brand-foreground` | `#0d0d0d` |
| Accent | `text-accent` | `#00d9e8` (links, secondary highlight — use sparingly) |
| Danger | `text-danger` | `#ef4444` |
| Success | `text-success` | `#73db00` |
| Warning | `text-warning` | `#ffb020` |

**Status colors** (booking badges): requested = elevated/muted, confirmed = `brand/15` + `text-brand`,
completed = subtle, no_show = `danger/15` + `text-danger`. Color is never the *only* signal — always pair with a text label.

## Typography — athletic Barlow system (adopted 2026-07-08)

- **Display/headings:** **Barlow Condensed** via `--font-display`. Applied to all `h1–h4`
  through a base rule in `globals.css` (weights 500/600/700). Condensed = athletic energy.
- **Body/UI:** **Barlow** via `--font-sans` (`font-sans`, weights 300–700). Base 16px, line-height 1.5–1.6.
- **Mono:** Geist Mono (`--font-mono`), rarely used.
- Fonts are self-hosted through `next/font/google` in `web/src/app/layout.tsx` (no external CDN).
- **Numerals:** use `tabular-nums` for all data — balances, credits, prices, times, counts —
  so figures don't jitter between values.
- **Weight hierarchy:** page titles `text-2xl font-semibold`, section titles `text-lg font-medium`,
  body 400, labels `text-sm text-muted` (500 where emphasis helps).

## Spacing, radius, layout

- **Spacing:** 4/8px rhythm. Section gap `space-y-6`, card padding `p-6` (mobile) → `p-8` (auth).
- **Radius:** cards `rounded-2xl`, controls/inputs `rounded-lg`, pills/badges `rounded-full`.
- **Container:** dashboards/setup `max-w-3xl`, auth `max-w-md`, centered with `px-6`.
- **Mobile-first:** verify at 375 / 768 / 1024. No horizontal scroll. `min-h-dvh` over `100vh`.

## Interaction & motion

- **All interactive elements:** `cursor-pointer`, a visible hover (border/opacity), and a
  `transition` 150–250ms. Buttons press with `active:scale-[0.98]`.
- **Focus:** always visible — `focus-visible:ring-2 focus-visible:ring-brand/50` (never remove rings).
- **Async:** buttons disable + show a working state during submits (`SubmitButton`/`MiniSubmit` do this).
- **Easing:** `--ease-brand` = `cubic-bezier(0.16,1,0.3,1)` for entrances. Respect `prefers-reduced-motion`.
- **Touch targets ≥44px.** Inputs ≥44px tall on mobile. No layout-shifting hovers (transform/opacity only).

## Component patterns (reuse these)

- **Card/section:** `rounded-2xl border border-border bg-card p-6`, title `text-lg font-medium text-fg`,
  one-line helper `text-sm text-muted`.
- **List row:** `flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3`.
- **Primary button:** `bg-brand text-brand-foreground` + press/transition (`SubmitButton`, or `MiniSubmit` w/ brand class).
- **Secondary/ghost:** `border border-border text-muted hover:border-border-strong hover:text-fg`.
- **Destructive:** `border border-border text-danger hover:border-danger` — visually separated from primary.
- **Badge:** `rounded-full px-2 py-0.5 text-xs font-medium` + status tone.
- **Empty state:** short muted sentence + the action that fixes it (never a blank panel).
- **Icons:** SVG only (`@heroicons/react`) — **never emoji**. One family, consistent stroke/size.

Primitives live in `web/src/components/ui/` (`Input`, `Label`, `SubmitButton`, `MiniSubmit`,
`FieldError`, `PasswordInput`). Extend these rather than re-styling ad hoc.

## Working practice (apply every phase)

1. Before a new screen: read this MASTER; create `pages/<page>.md` only for genuine deviations.
2. Build with the tokens + component patterns above (no raw hex, reuse `ui/` primitives).
3. Before shipping: run the Pre-Delivery Checklist; test 375px + reduced-motion.
4. New shared pattern? Add it here so the next phase inherits it.

## Pre-Delivery Checklist (run before shipping any UI)

- [ ] Colors via tokens (no raw hex); status/meaning never color-only (label + tone)
- [ ] Numbers use `tabular-nums`; text contrast ≥4.5:1 on its surface
- [ ] Every clickable has `cursor-pointer`, hover, `transition`, and a visible focus ring
- [ ] One primary CTA per screen; destructive actions separated + danger-toned
- [ ] Forms: visible labels, error below field, disabled/loading states, ≥44px targets
- [ ] Empty states are helpful; lists have sensible order
- [ ] Icons are SVG (no emoji), one family
- [ ] Responsive at 375/768/1024, no horizontal scroll, `prefers-reduced-motion` respected

## Touch, density & destructive actions (added 2026-07-19 after a full audit)

The checklist above said "≥44px targets" and we still shipped 30–40px controls across
both roles, because nobody measured. Do not eyeball this — run the audit snippet below.

- **Use the primitives.** `Input`, `SubmitButton`, `MiniSubmit` and `selectClass` in
  `components/ui/form.tsx` all carry `min-h-11` (44px) and `text-base`. Don't hand-roll a
  control with `px-2 py-1 text-sm`; that is how every violation got in.
- **16px minimum on any input.** Below that iOS zooms the whole page on focus. `text-sm`
  on an input is a bug, not a style choice.
- **Mobile padding.** Page `px-4 py-8 sm:px-6 sm:py-12`, cards `p-4 sm:p-6`. At 375px the
  old `px-6` + `p-6` spent 96px — a quarter of the screen — on padding.
- **Confirm destructive actions, and name the blast radius.** `RowAction` and
  `TransitionButton` both take a `confirm` string. State what is lost: deleting a location
  cascades to its availability windows, and that wiped five windows in testing before the
  confirmation existed.

Audit any screen at 375px with:

```js
[...document.querySelectorAll('button,a,input,select,summary,[role=button]')]
  .filter(el => el.getBoundingClientRect().height > 0)
  .filter(el => el.getBoundingClientRect().height < 44)   // must be empty
```
