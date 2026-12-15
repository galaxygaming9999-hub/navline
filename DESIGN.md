# Navline: design

Borrow USDC against tokenized fund shares (money-market and T-bill funds) on Stellar without selling them.

## The problem

1. Over $5B of tokenized funds sits on Stellar, and almost none of it can be used as collateral.
2. A fund token has no market price. Its value is the **NAV** the issuer publishes, usually once per business day.
3. Blend, Stellar's main lending protocol, refuses any oracle price older than 24 hours
   (`blend-contracts-v2/pool/src/pool/pool.rs`, `load_price`). A daily NAV goes stale every weekend and holiday,
   so a pool that reads it directly would freeze borrowing, withdrawals and liquidations two days in seven.
4. Fund tokens are permissioned (`AUTH_REQUIRED`, clawback). A pool, and anyone who receives the token
   in a liquidation, has to be on the issuer's allowlist.

## What Navline is

| Piece | What it does |
|---|---|
| `contracts/nav-oracle` | A SEP-40 price feed that Blend can read directly. It stores the NAV the issuer signs and carries it forward safely between prints. |
| Blend v2 pool (`deploy/`) | A lending pool running Blend's audited v2 code, with the fund token as collateral and USDC to borrow. |
| Mock fund token | A testnet stand-in for a tokenized money-market fund: a Stellar asset with `AUTH_REQUIRED` and clawback set, like real fund tokens. |
| `app/` | The borrower web app: connect a wallet, deposit shares, see your borrow limit and health, borrow and repay. |

## How the NAV oracle keeps a daily price fresh safely

For each fund the issuer's publisher signs `publish(asset, nav, apy_bps, nav_time)`. Between prints, `lastprice` returns:

```
age        = now - nav_time
accrued    = nav * (1 + apy_bps * age / 1 year)                 // yield accrues the way the fund does
haircut    = stale_haircut_bps_per_day * max(0, age - grace) / 1 day
price      = accrued * (1 - haircut)                            // older prices count for less collateral
timestamp  = now                                                // so Blend's 24h check passes
None if age > max_carry or the feed is paused                   // hard circuit breaker
```

- **Grace period** (default 26h) covers normal daily publishing, so a fresh print carries no haircut.
- **Haircut after grace** (for example 50 bps a day) values an unattended price more conservatively the longer it sits,
  which protects lenders over long weekends.
- **Max carry** (for example 4 days) stops the feed entirely. Blend then blocks new borrowing against it.
- **Jump guard**: a new print that moves more than `max_jump_bps` from the carried price is rejected. Only the admin can
  push it through with `force_publish`. This defends against a compromised or fat-fingered publisher.
- **APY cap**: the declared accrual rate can't exceed `max_apy_bps`.
- **Pause**: the admin or the publisher can pause a feed at any time.
- **Fixed feeds** cover pegged assets like USDC (always 1.00).

Prices use 14 decimals and are quoted in USD (`Asset::Other("USD")`), the same as Reflector.

## Testnet setup and what is simulated

- Blend's own testnet pool can't be activated without about 100k BLND and 100k USDC in its backstop,
  and Blend's faucet only gives small amounts. So `deploy/` launches a **private copy of Blend v2 on testnet**:
  the official v2 contract code (already uploaded to testnet), with test BLND and USDC that we issue.
  It follows the same steps as Blend's own `blend-utils` mock script.
- The **fund token is a mock**. Real fund tokens (for example BENJI or WTGXX) are not on testnet.
- The **NAV publisher is a script** standing in for the fund issuer.

## Known limits

- **Liquidations:** whoever receives fund shares in a Blend liquidation auction must be allowlisted by the issuer.
  The demo allowlists one keeper account. A production version needs issuer-approved liquidators.
- The oracle is not audited. Testnet only.
