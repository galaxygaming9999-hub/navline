# Navline: design

Borrow USDC against tokenized real-world assets (stocks, ETFs, metals, commodities and T-bill funds) on Stellar without
selling them.

## The problem

1. Tokenized real-world assets are arriving on Stellar (over $5B in tokenized funds already), but almost none of it can
   be used as collateral.
2. Real-world prices stop when markets close. US stocks trade 6.5 hours a day on weekdays. Metals and oil stop on
   weekends. A tokenized fund has no market at all: its value is the **NAV** the issuer publishes once per business day.
3. Blend, Stellar's main lending protocol, refuses any oracle price older than 24 hours
   (`blend-contracts-v2/pool/src/pool/pool.rs`, `load_price`). Fed directly, every one of these assets goes stale each
   weekend and holiday, so the pool freezes borrowing, withdrawals and liquidations exactly when the market is shut.
4. Pretending the price is fresh is no answer either: the real price can gap on Monday's open.
5. Fund tokens are permissioned (`AUTH_REQUIRED`, clawback). A pool, and anyone who receives the token in a
   liquidation, has to be on the issuer's allowlist.

## What Navline is

| Piece | What it does |
|---|---|
| `contracts/nav-oracle` | A SEP-40 price feed that Blend reads directly. It stores each price as signed by its publisher and carries it forward safely while the market is closed. |
| Blend v2 pools (`deploy/`) | **One isolated pool per asset** (31 on testnet), each running Blend's audited v2 code, with the asset as collateral and USDC to borrow. A crash in one market can't reach lenders in another. |
| Risk profiles (`deploy/src/markets.ts`) | Collateral factor, jump guard and haircut per asset class: 80% for gold and T-bills down to 50% for high-volatility stocks. |
| Price relayer (`deploy/src/publish-prices.ts`) | Copies the latest regular-session price of each stock, ETF and commodity on chain every 5 minutes, and only when it has changed. GitHub delays and skips scheduled jobs, so each run loops for about 6 hours with the next one queued behind it. |
| `contracts/faucet` | Testnet only. The admin of every mock token: mints a test amount to anyone (once an hour per token) and allowlists holders of the permissioned fund token. No key needed to use the app. |
| `app/` | The web app: a board of every market, then per market the price story and a borrow panel. |

## How the oracle carries a price safely

Every asset is a feed with the same rules and its own settings. The publisher signs
`publish(asset, price, apy_bps, time)` or, for many feeds at once, `publish_batch(publisher, prints)`. Between prints,
`lastprice` returns:

```
age        = now - time
accrued    = price * (1 + apy_bps * age / 1 year)              // a fund's yield accrues; markets use 0
haircut    = stale_haircut_bps_per_day * max(0, age - grace) / 1 day
price      = accrued * (1 - haircut)                          // older prices count for less collateral
timestamp  = now                                              // so Blend's 24h check passes
None if age > max_carry or the feed is paused                 // hard circuit breaker
```

- **Grace period** covers the normal gap between prices: 26 hours for a daily NAV, 20 hours for a market feed (a
  weekday overnight close). Inside it there is no haircut.
- **Haircut after grace** values a price more cautiously the longer the market stays shut, and is larger for riskier
  assets: 0.5% a day for the T-bill fund, 1% for gold, 2–3% for stocks. Over a normal weekend a stock's collateral
  value drops about 4% by Monday's open, which covers a typical opening gap.
- **Max carry** (4 days, enough for a holiday weekend) stops the feed entirely. Blend then blocks new borrowing against it.
- **Jump guard**: a new price that moves more than `max_jump_bps` from the last one is rejected (0.5% for the fund,
  8–20% for markets). Only the admin can push it through with `force_publish`. When a real market gaps further than the
  guard allows, the relayer publishes the edge of the band, so the feed walks to the real price over the next runs.
- **Yield cap**: the declared accrual rate can't exceed `max_apy_bps` (0 for market feeds).
- **Pause**: the admin or the publisher can pause a feed at any time.
- **Fixed feeds** cover pegged assets like USDC (always 1.00).

Prices use 14 decimals and are quoted in USD (`Asset::Other("USD")`), the same as Reflector.

## Testnet setup and what is simulated

- Blend's own testnet pool can't be activated without about 100k BLND and 100k USDC in its backstop, and Blend's
  faucet only gives small amounts. So `deploy/` launches a **private copy of Blend v2 on testnet**: the official v2
  contract code (already uploaded to testnet), with test BLND and USDC that we issue. It follows the same steps as
  Blend's own `blend-utils` mock script.
- **Every collateral token is a mock** issued for the demo ("m" + ticker, for example mTSLA). Their **prices are real**:
  the relayer reads Yahoo Finance's public chart endpoint, an unofficial source that is fine for a testnet demo and not
  for securing real loans. Production would use a licensed feed, or the tokenizer's own signed prices.
- The **T-bill fund token (NVTB) is a mock** with the same allowlist and clawback flags as real fund tokens (for example
  BENJI or WTGXX), which are not on testnet. Its **NAV publisher is a script** standing in for the issuer.
- Seed lenders and one demo loan per pool are created by the deploy script so utilization and rates are not all zero.

## Known limits

- **Liquidations:** whoever receives a permissioned token in a Blend liquidation auction must be allowlisted by the
  issuer. The demo allowlists one keeper account but ships no keeper bot.
- **One publisher per feed.** Production should require signed prices from the asset's issuer or administrator, or two
  sources that agree within a band.
- **Market hours in the app are approximate**: main NYSE and CME holidays only.
- The contracts are not audited. Testnet only.

## Visual design

- **Quality bar:** a judge sees in ten seconds why loans freeze when markets close, then borrows against Tesla in under a
  minute, on a phone.
- **Type:** Mona Sans (self-hosted, variable). The width axis does the work: expanded and heavy (112–118%, 750–800) for
  headlines and prices, normal width for running text. Tabular figures only in number columns.
- **Colour** (tokens in `app/src/styles.css`, contrast on white): text `#111a33` 17.2:1, muted `#46506b` 8.0:1, faint
  `#5d6680` 5.7:1, accent cobalt `#2448d8` 7.0:1 (the main action and the carried-price line only), open `#08795a`
  5.4:1, carried `#8f5200` 6.2:1 (a status colour), stopped `#b42318` 6.6:1. On the dark week-clock board `#0f1730`:
  text 15.0:1, muted 8.0:1, open bars 9.3:1, NAV dots 7.8:1, stale hatch 7.0:1.
- **The one bold element:** the week clock, a dark departures board showing when each market trades and where a plain
  feed would be over 24 hours old (hatched). Live totals sit in a sentence under it, not in stat tiles.
- **The one highlight:** the "carry stroke" under *without selling them*, flat then sloping down like a carried price.
- **Shape and space:** radii 8 / 12 / 20; spacing 4 to 96 on one scale.
- **Motion:** the clock's bars draw in once on load; buttons press to 97%; the action switcher's thumb slides; toasts
  rise 12px. All removed under `prefers-reduced-motion`. The header is a translucent layer that turns solid under
  `prefers-reduced-transparency`.
