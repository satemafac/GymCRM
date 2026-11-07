# Schedule (the trainer's calendar, O19) — overrides to MASTER

`/dashboard/schedule`. Every dashboard screen is a stack of cards; this one is a grid of time, so
a few of MASTER's defaults give way. Everything not listed here follows MASTER.

## Layout

- **Desktop (≥1024px): a week grid plus a 16rem side panel** (`lg:grid-cols-[minmax(0,1fr)_16rem]`).
  The grid takes all the width the layout gives it — no extra card padding or `max-w` of its own.
  At 1280 that leaves day columns of ~73px; the panel is not wider than 16rem, because every
  rem it takes comes out of seven columns.
- **The panel replaces a modal.** Tapping a session shows it in the panel (actions included);
  tapping an empty slot shows the booking form there, already on that time. With nothing chosen,
  the panel summarises the week. No overlay, no scrim: the week stays in view while he acts on it.
- **Phone (<1024px): no grid.** A seven-day strip (`role=tablist`) above one day's agenda — a
  week of 13px-wide columns is unreadable at 375. Each agenda item is the panel's content laid
  out in the list (time, client, actions), so nothing opens on a tap; the booking form opens
  under the day.

## Blocks

- Height is time: 64px an hour, never under 28px, so a 30-minute session still holds a tap.
- Overlapping items share the width side by side (lanes), as in any calendar.
- A block shows the **first name** and the time; the full name is in the panel. Columns this
  narrow cannot take "Delina Client" without wrapping into the next hour.
- **Status is a tone plus a word, never colour alone:** confirmed solid brand, requested a dashed
  accent border ("Requested"), done muted ("Done"), no-show danger-tinted ("No-show"). Time off
  is a muted block showing its reason. The word is drawn when the block is tall enough (≥52px);
  it is always in the block's accessible name and in the panel.
- The current time is a 2px `bg-danger` line across today's column — the one place `danger`
  means "now" rather than "error"; it carries no text, so nothing reads it as a warning.

## Interaction

- An empty slot is a button: a click books the 30-minute slot it lands in (`slotAt`), never a
  time already past.
- Opening an item in the panel moves focus to its heading, once per item — not on every refresh,
  which would steal focus from whatever he was doing. Headings follow the page: h2 in the panel,
  h3 inside a day's agenda (whose own heading is the h2).
- Week navigation is links (`?date=`), so a week is a URL and Back works.
