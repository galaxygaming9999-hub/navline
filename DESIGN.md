# Navline: visual design

The protocol and pricing rules are in [ORACLE.md](ORACLE.md).

**Quality bar:** a judge sees in ten seconds why loans freeze when markets close, then borrows against Tesla in under a
minute, on a phone. Tokens live in `app/src/styles.css`; components use the tokens, never raw hex.

## Colors

Light, cool page; one dark element (the week clock). Contrast ratios are calculated, on `--surface` / on `--bg`.

| Token | Value | Job | Contrast |
|---|---|---|---|
| `--bg` | `#eef1f6` | Page background | |
| `--surface` / `--surface-2` | `#ffffff` / `#f5f7fa` | Cards; insets and inputs | |
| `--text` | `#111a33` | Body text, headings | 17.2 / 15.2 |
| `--text-muted` | `#46506b` | Secondary text | 8.0 / 7.1 |
| `--text-faint` | `#5d6680` | Captions, axis labels | 5.7 / 5.0 |
| `--line` / `--line-soft` | `#d9dee8` / `#e8ebf1` | Table rules, field borders | |
| `--accent` | `#2448d8` | The main action and the carry stroke only | 7.0 / 6.2 (white on it 7.0) |
| `--open` | `#08795a` | Market open, fresh price, success | 5.4 / 4.8 |
| `--carried` | `#8f5200` | Price being carried (caution; kept warm on purpose) | 6.2 / 5.5 |
| `--stopped` | `#b42318` | Feed stopped, errors | 6.6 / 5.8 |
| `--board` | `#0f1730` | Week clock background | |
| `--board-text` / `--board-muted` | `#e7ecf7` / `#a3aec8` | Text on the board | 15.0 / 8.0 |
| `--board-open` | `#3fd39b` | Trading sessions on the board | 9.3 |
| `--board-print` | `#8ea8ff` | Daily NAV prints on the board | 7.8 |
| `--board-stale` | `#ff7a6e` | Hatched zones where a plain feed is over 24 h old | 7.0 |

Each status colour has a `-soft` tint for its badge background. No gradients anywhere.

## Typography

- **Family:** Mona Sans (variable, self-hosted via `@fontsource-variable/mona-sans`, width axis included). One family:
  its width axis gives a market-board voice to headlines without a second face.
- **Display and prices:** expanded and heavy, `font-stretch` 112–118%, weight 750–800, tight tracking (−0.02 to
  −0.03em), line height 1.0–1.05.
- **Body:** normal width, weight 400, 16px base, line height 1.5, measure 65ch at most.
- **Scale:** `--step--1` 13px, `--step-0` 16px, `--step-1` 19px, `--step-2` 24px, `--step-3` 36px, `--step-4` 40–68px
  (fluid).
- **Numbers:** tabular figures only where digits line up: market table, summary and fact lists, history, amount input,
  addresses, axis labels.

## Components

- **Week clock** (`WeekClock.tsx`): the page's one bold element. Dark board, one lane per market group, green session
  bars, NAV dots, red hatched stale zones, a "now" line. Bars draw in once on load. On phones it scrolls sideways and
  starts at today. The live totals sit in a sentence under it, not in stat tiles.
- **Carry stroke:** the single highlight idea: an underline under *without selling them*, flat then sloping down like a
  carried price. Used once.
- **Market board:** a table with filter tabs (44px tall on phones); each row has a ticker tile, price, feed status badge
  and pool liquidity.
- **Ticker tiles** (`Ticker.tsx`): brand marks from simple-icons on the brand colour, or a lettered tile (metals, ETFs,
  the fund). Dark glyph when the colour is light.
- **Price feed card and carry chart:** status, last trade, Blend's value, published age, haircut now; the chart compares
  Navline's carried price with a plain feed.
- **Position panel:** summary list, then a segmented switch (Deposit / Borrow / Repay / Withdraw) with a sliding thumb,
  an amount field with Max, "Health after", and one primary button.
- **Setup steps:** one connected track (circles joined by a line), done steps in `--open` with a check.
- **Header:** sticky translucent layer with a scroll-edge shadow; solid under `prefers-reduced-transparency`, static on
  phones.
- **Toasts:** rise 12px on arrival.

## Layout and motion

- **Space:** `--s1`…`--s9` = 4, 8, 12, 16, 24, 32, 48, 64, 96px. **Radii:** 8 / 12 / 20.
- **Breakpoints:** 980px (two columns stack), 720px (phone: 44px tap targets, scrolling clock).
- **Motion:** 150–400ms with `--ease-out`; buttons press to 97%; no endless animations; loading skeletons are flat.
  `prefers-reduced-motion` removes all movement; `prefers-contrast: more` strengthens borders.
