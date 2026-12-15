# Navline

**Borrow USDC against tokenized T-bill fund shares on Stellar, without selling them.**

Navline lets holders of tokenized money-market and T-bill funds post their shares as collateral in a
[Blend](https://blend.capital) lending pool and borrow USDC, while the shares keep earning. The core piece is a
**NAV oracle** that makes a once-a-day fund price safe for a lending protocol to use around the clock.

Built for **Stellar Hacks: Full Orbit**. Everything here was written during the hackathon (from 14 Dec 2026).

## Who it's for

- **Fund holders** (treasuries, DAOs, crypto-native businesses) who park cash in tokenized T-bill funds and need
  short-term liquidity without redeeming, which takes a business day and stops their yield.
- **Fund issuers** who want their token to be useful in DeFi, so it's more attractive to hold.
- **USDC lenders** who want to lend against high-quality, low-volatility collateral.

## The problem

More than $5B of tokenized funds sits on Stellar, and almost none of it can be borrowed against. One reason is technical:

1. A fund token has no market price. Its value is the **NAV** the issuer publishes, usually **once per business day**.
2. Blend refuses any oracle price older than **24 hours**
   ([`pool.rs`, `load_price`](https://github.com/blend-capital/blend-contracts-v2/blob/main/pool/src/pool/pool.rs)).
3. So a daily NAV goes stale every weekend and holiday. A pool reading it directly would **freeze borrowing,
   withdrawals and liquidations two days out of seven.**

Fund tokens are also **permissioned**: the pool, and anyone who receives shares, must be on the issuer's allowlist.

## How Navline solves it

The **NAV oracle** (`contracts/nav-oracle`) is a SEP-40 price feed that Blend reads directly. The issuer signs one NAV
per day; between prints the oracle quotes:

```
age      = now - nav_time
price    = NAV × (1 + yield × age)                      accrues like the fund does
         × (1 − haircut_per_day × max(0, age − grace))  older prices count for less
stamped  = now                                          so Blend's 24h check passes
no price if age > max_carry, or the feed is paused      hard circuit breaker
```

| Guard | Setting in the demo | Why |
|---|---|---|
| Grace period | 26 h | A normal daily print carries no haircut |
| Staleness haircut | 50 bps per day after grace | Over a long weekend collateral is valued more cautiously |
| Max carry | 4 days | After that, no price, so Blend blocks new borrowing |
| Jump guard | 0.5% vs. the expected NAV | A compromised or mistyped print is rejected; only the admin can force one through |
| Yield cap | 10% a year | The publisher can't inflate accrual |
| Pause | Issuer or admin | Instant stop if something is wrong with the fund |

The app's NAV panel draws this as a chart: the Navline price over the next days next to a plain daily feed, which Blend
starts rejecting after 24 hours.

The **lending pool** is an isolated Blend v2 pool: lenders supply USDC; borrowers post fund shares (85% collateral
factor, so a max loan-to-value of 80.75% with USDC's 95% liability factor). Fund shares have a liability factor of 0,
so they can't be borrowed.

## What's real, what's simulated

| | Status |
|---|---|
| NAV oracle contract | **Real**, deployed on testnet, 21 unit tests |
| Lending pool | **Real Blend v2 code.** It runs the official v2 wasm already on testnet, as a **private Blend instance** (own factory, backstop and emitter). Blend's shared testnet pool needs about 100k BLND + 100k USDC in its backstop to activate, more than its faucet gives. This follows Blend's own `blend-utils` mock setup. |
| USDC and BLND | **Test tokens** issued by the deploy script |
| Fund token `NVTB` | **Mock.** A Stellar asset with `AUTH_REQUIRED`, `AUTH_REVOCABLE` and clawback set, like real fund tokens (for example BENJI or WTGXX), which aren't on testnet |
| Daily NAV | **A script** standing in for the issuer (`npm run publish-nav`). A GitHub Action runs it on weekdays only, like a real fund. |
| Allowlisting | The local faucet acts as the issuer's onboarding desk |
| Liquidations | **Not demoed.** Liquidators must be allowlisted to receive fund shares; the deploy allowlists one `keeper` account, but no keeper bot is included |

## Live on testnet

| | ID |
|---|---|
| Lending pool | [`CD3QUXY636D7VEAYCRSV7NDYDOHKOQLFZNZIP6KDHA44KHOQGFP72XWZ`](https://stellar.expert/explorer/testnet/contract/CD3QUXY636D7VEAYCRSV7NDYDOHKOQLFZNZIP6KDHA44KHOQGFP72XWZ) |
| NAV oracle | [`CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K`](https://stellar.expert/explorer/testnet/contract/CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K) |
| NVTB fund token | [`CD743F7VU64M3D7X2XFZF25O3OIQ6I5W2BGTZJD2NKYTEK4PVNW6C5V6`](https://stellar.expert/explorer/testnet/contract/CD743F7VU64M3D7X2XFZF25O3OIQ6I5W2BGTZJD2NKYTEK4PVNW6C5V6) |
| Backstop | [`CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH`](https://stellar.expert/explorer/testnet/contract/CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH) |
| Oracle wasm hash | `ff7991d22cc88b31303df3e743b63e7c78c2be3bc5be04dbd721299486b9fece`: the sha256 of [`deployments/nav_oracle.wasm`](deployments/nav_oracle.wasm) |

Transactions to check:

- [Fund issuer sets require-auth and clawback](https://stellar.expert/explorer/testnet/tx/6ab89d9b056ab8f8b2d86ea8d2eca944bb061250e7ff88a8dc8e3e86a8c466e2)
- [First NAV published](https://stellar.expert/explorer/testnet/tx/79661d9676e2648cf052a35572343085c5411f2803cfe5d52002bc3bd5e6b02f)
- [Issuer allowlists the pool](https://stellar.expert/explorer/testnet/tx/be92f997fb13f2e3146c380dcfe85de616487293b09fa4f3e02a048efafebea2)
- [Pool activated](https://stellar.expert/explorer/testnet/tx/0b003e662af76a7fc0273d705059b2235ab4843291569e750c3addccad8c7845)
- [Lender supplies 250,000 USDC](https://stellar.expert/explorer/testnet/tx/8c4bd8eeb863761cc5a4f26e05dbdf7318847cc5ba1247bee137ade3dbd9f703)
- [Borrower posts 10,000 NVTB and borrows 5,000 USDC](https://stellar.expert/explorer/testnet/tx/3f088cb267817c8ef66cd03f5e1bcb3a6d99879fdaf11c4934a99d9bbbe650e1)

All IDs and hashes are in [`deployments/testnet.json`](deployments/testnet.json). `npm run status` prints the live state.

## How to run

**You need:** Node.js 22.12 or later. To rebuild the contract you also need Rust with the `wasm32v1-none` target and
Stellar CLI 30.0.1; without them the demo uses the committed wasm.

```bash
npm install
npm run demo
```

`npm run demo` deploys **your own** complete environment to testnet (about 3 minutes, about 35 transactions, all
accounts funded by friendbot), then starts the app at http://localhost:5173. Your keys are written to
`.secrets/testnet.json` (git-ignored) and the new IDs to `deployments/testnet.json`.

In the app, click **Try with a demo wallet**. It walks you through funding, trustlines and the issuer allowlist (the
local faucet stands in for the issuer), then you can post shares, borrow, repay and withdraw. A Stellar wallet set to
testnet works too (Varial/Freighter, xBull, Albedo and others through Stellar Wallets Kit).

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Start the app on the existing deployment |
| `npm run deploy` | Build the contract and deploy a fresh environment |
| `npm run publish-nav` | Publish today's NAV as the issuer |
| `npm run status` | Print the oracle quote, pool status and the demo loan |
| `cargo test` | Run the oracle's 21 unit tests |

No environment variables are needed. `STELLAR_RPC_URL` overrides the testnet RPC, and `NAVLINE_ISSUER_SECRET` lets CI
publish NAV.

> Running `npm run dev` without deploying shows the committed deployment read-only: pool, oracle and chart all work,
> but the faucet is off because the issuer key isn't in the repo, so you can't get shares to borrow with.

> On Windows, Cargo can fail to run build scripts in very deep folders (the 260-character path limit). Setting
> `CARGO_TARGET_DIR` to a short path fixes it.

## Project layout

```
contracts/nav-oracle/   Soroban SEP-40 NAV oracle (Rust): lib.rs, math.rs, types.rs, test.rs
deploy/                 TypeScript scripts: deploy, publish-nav, status
app/                    React + Vite borrower app; server/faucet.ts is the local issuer faucet
deployments/            Public deployment record and the deployed oracle wasm
DESIGN.md               Design notes and the full pricing rules
```

## Limits and next steps

- **Not audited.** Testnet only.
- **Liquidations need issuer-approved keepers.** Next: a keeper bot and an issuer-side liquidator allowlist flow.
- **The NAV publisher is one key.** Next: signed NAV attestations from the fund administrator, or a second
  independent source that must agree within a band.
- **One fund, one pool.** The oracle already supports many feeds; the next step is pools for real tokenized funds on
  mainnet with the issuers' cooperation.
