# Navline

**Borrow dollars against tokenized stocks, ETFs, gold and T-bill funds on Stellar, without selling them.**

Navline runs **31 isolated lending pools** on Stellar testnet: Tesla, Nvidia, Apple, the S&P 500, gold, silver, oil, a
T-bill fund and more. Post the asset, borrow USDC, keep your position. Every pool runs Blend v2's audited code. The core
piece is an **oracle that keeps real-world prices usable while their markets are closed**, so loans don't freeze every
night and weekend.

**Try it: https://galaxygaming9999-hub.github.io/navline/**. Click "Try with a demo wallet", pick a market, and the
faucet gives you test tokens. No install or wallet extension needed.

**Demo video (2½ min): https://youtu.be/nrrYv4uU-Kw**

Built for **Stellar Hacks: Full Orbit**. Everything here was written during the hackathon (from 14 Dec 2026).

## Who it's for

- **Holders of tokenized assets** (stocks, ETFs, gold, money-market funds) who need cash for a while and don't want to
  sell: selling realizes gains, gives up the position and, for funds, takes a business day.
- **Tokenizers and fund issuers**, whose tokens become more useful, and more worth holding, once they can be borrowed against.
- **USDC lenders**, who earn interest against diversified real-world collateral in pools whose risks are kept apart.

## The problem

Tokenized real-world assets are arriving on Stellar, and almost none of them can be used as collateral. The blocker is
time:

1. **Real-world markets close.** US stocks trade 6.5 hours a weekday. Metals and oil stop for the weekend. A tokenized
   fund has no market at all: its price is the **NAV** its issuer publishes once a business day.
2. **Blend rejects any price older than 24 hours**
   ([`pool.rs`, `load_price`](https://github.com/blend-capital/blend-contracts-v2/blob/main/pool/src/pool/pool.rs)).
   Fed directly, every one of these assets goes stale each weekend and holiday, and the pool **freezes borrowing,
   repaying collateral and liquidations** exactly while the market is shut.
3. **Pretending the old price is fresh is no answer**: the real price can gap when trading resumes.

## How Navline solves it

The **oracle** (`contracts/nav-oracle`) is a SEP-40 price feed that Blend reads directly. A publisher signs each price
(`publish`, or `publish_batch` for many feeds in one transaction). Between prices the oracle quotes:

```
age      = now - time of last price
price    = last × (1 + yield × age)                    a fund's yield accrues; markets use 0
         × (1 − haircut_per_day × max(0, age − grace))  the longer the market is shut, the less it counts for
stamped  = now                                          so Blend's 24h check passes
no price if age > 4 days, or the feed is paused         hard stop: Blend blocks new borrowing
```

Each asset class gets its own settings (`deploy/src/markets.ts`):

| Asset class | Max loan-to-value | Full value for | Then haircut per day | Jump guard |
|---|---|---|---|---|
| T-bill fund (NAV) | 81% | 26 h | 0.5% | 0.5% |
| Gold | 76% | 20 h | 1% | 8% |
| Index and bond ETFs | 71% | 20 h | 1.5% / 1% | 10% / 8% |
| Large-cap stocks | 62% | 20 h | 2% | 15% |
| Other stocks | 57% | 20 h | 2% | 15% |
| Silver, platinum, palladium | 62% | 20 h | 2% | 12% |
| High-volatility stocks (TSLA, AMD, PLTR, COIN, MSTR, HOOD) | 48% | 20 h | 3% | 20% |
| Copper and oil | 52% | 20 h | 2.5% | 15% |

- 20 hours covers a weekday overnight close, so an open market's price is never discounted. Over a normal weekend a
  stock reaches Monday's open about 4% down, which covers a typical opening gap.
- The **jump guard** rejects a price that moves too far from the last one (a compromised or mistyped publisher); only the
  oracle admin can force one through. When a real market gaps further, the relayer publishes the edge of the band so the
  feed catches up over the next runs instead of stalling.
- **One pool per asset**, so a crash in one market can't reach lenders in another.

The app shows all of it: the market board says which markets are open, and each market's chart shows where a plain feed
would freeze the pool and what Navline's price will be when trading resumes.

## What's real, what's simulated

| | Status |
|---|---|
| Oracle and faucet contracts | **Real**, deployed on testnet. 25 + 5 unit tests |
| 31 lending pools | **Real Blend v2 code**: the official v2 wasm already on testnet, run as a **private Blend instance** (own factory, backstop and emitter), because Blend's shared testnet pool needs about 100k BLND + 100k USDC to activate. This follows Blend's own `blend-utils` mock setup. |
| Stock, ETF and commodity **prices** | **Real.** A relayer (`npm run publish-prices`, run by a GitHub Action that publishes every 5 minutes) copies the latest regular-session price on chain, and only when it has changed, so closed markets show the carry live. Source: Yahoo Finance's public chart endpoint, fine for a testnet demo, not for real loans. |
| Collateral **tokens** (`mTSLA`, `mGOLD`, …) | **Mocks** issued for the demo. Real tokenized stocks aren't on Stellar testnet. |
| T-bill fund `NVTB` | **Mock**, with `AUTH_REQUIRED`, `AUTH_REVOCABLE` and clawback like real fund tokens (for example BENJI or WTGXX). Its daily NAV is published by a script standing in for the issuer (a GitHub Action on weekdays). |
| Test tokens for users | An on-chain **faucet contract** is the admin of every mock token: it mints about $10k of any asset and 1,000 USDC to anyone, once an hour per token, and allowlists NVTB holders. No server or key needed. |
| Seed liquidity | The deploy script supplies USDC to every pool and opens one demo loan in each, so rates and utilization aren't all zero. |
| Liquidations | **Not demoed.** No keeper bot is included. |

## Live on testnet

| | ID |
|---|---|
| Oracle | [`CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K`](https://stellar.expert/explorer/testnet/contract/CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K) |
| Faucet | [`CDGUBCDCLYNMKTD7OBGTG5QVJYR4CEQ47XFA7WG6XY6UBNHURNJSUW6S`](https://stellar.expert/explorer/testnet/contract/CDGUBCDCLYNMKTD7OBGTG5QVJYR4CEQ47XFA7WG6XY6UBNHURNJSUW6S) |
| Blend backstop | [`CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH`](https://stellar.expert/explorer/testnet/contract/CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH) |
| Oracle wasm | `c7ef10710ffcaccc56161a62407c499455c9d644a9ff9da3ebeb6609dd404d3e`: sha256 of [`deployments/nav_oracle.wasm`](deployments/nav_oracle.wasm) |
| Faucet wasm | `5b68d68571ae4d644c06b98f4858a469d85225efc6f090f8f0d5718c85397422`: sha256 of [`deployments/faucet.wasm`](deployments/faucet.wasm) |

Transactions to check:

- [Oracle upgraded in place to add batch publishing](https://stellar.expert/explorer/testnet/tx/f53b6437483cb45e2ad9b804d1e00d31dafc20e8d3a9fa8d04fa763ae9ad5f39)
- [Demo loan against mock Tesla](https://stellar.expert/explorer/testnet/tx/31c9a6eccad3f0d9cca73816001ebec6186b3aa22c4bd05e913d4bbc4e692fa3)
- [Demo loan against mock gold](https://stellar.expert/explorer/testnet/tx/af626e4f1623ba68ac51c7fe169efdde95f1d8f74d0f05a55b11d70d5e8434f3)
- [Demo loan against the T-bill fund](https://stellar.expert/explorer/testnet/tx/3f088cb267817c8ef66cd03f5e1bcb3a6d99879fdaf11c4934a99d9bbbe650e1)
- [Fund issuer sets require-auth and clawback](https://stellar.expert/explorer/testnet/tx/6ab89d9b056ab8f8b2d86ea8d2eca944bb061250e7ff88a8dc8e3e86a8c466e2)

All 31 markets:

| Market | Token | Risk settings | Max LTV | Pool |
|---|---|---|---|---|
| Navline T-Bill Fund | `NVTB` | Tokenized T-bill fund | 81% | [pool](https://stellar.expert/explorer/testnet/contract/CD3QUXY636D7VEAYCRSV7NDYDOHKOQLFZNZIP6KDHA44KHOQGFP72XWZ) |
| Tesla | `mTSLA` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CCTILBRDGFYT4DZYTBI5KP6GHCD6O2OL3IRBWUHGFBNTARLQSVNQFZ52) |
| Nvidia | `mNVDA` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CAKYAKABO5EIP2KE23WKLW6HP2LCJUJ5WREVGYXCNRVWXZBQ2XXUJIDO) |
| Apple | `mAAPL` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CCXRTP6FYFRJHIK4BQ5YKQCU6H5BTFGZKQM5YKTEGKFXSMDW5TSOI277) |
| Microsoft | `mMSFT` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CCBYFHI676W3XWLAKFKRSFYL6QFIZBFISITKCGF5KDMAOTSYVC33MSDA) |
| Amazon | `mAMZN` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CAA3Y5X7Y3BC6Z74N3G3BI5VZCY3ZAVV5X3DSQTEGC4BLRCB2CBCHPOH) |
| Alphabet | `mGOOGL` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CDDAHC67E4LJHUBGUPK2YOHLEXJDFKG2VIZ6YNXKQQUJIPKGOWROLYMU) |
| Meta | `mMETA` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CAKHLNQTSFP27V5CIRFGDHTB4JUNJV6MCLFEYH4IB2N7ZILYWOGWA2RD) |
| Broadcom | `mAVGO` | Large-cap stock | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CCT4IZ3DFPZPHKUH3PUAR4EZBUZPWFQG5KX5MKKTKJIBGUGASKFUX7IE) |
| Netflix | `mNFLX` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CCWSSATXADW5F5O2B2FKAEZIDZKXHEI3WG3ER7M5YFV5FO65RIJPCV3S) |
| AMD | `mAMD` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CBH754RZL2BXB6PADJ6TE3YWHTVDSK5R3PU6B2GKW3YGUCYQE37LADTC) |
| Palantir | `mPLTR` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CAB6SV32BJU5XHBWTXD5TGXJDRWM2MGEARO7GQCYNFDJ5XOTYTDOTHIE) |
| Coinbase | `mCOIN` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CCI6COZNONQVVDYAQ62SXM6TXUP6UW5DSS6O6SFTUMNH2Y7KL25SGJVT) |
| Strategy | `mMSTR` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CD7DLYOCUBB2DCWFAHLR5YXUDCZ7OU2ZH53IACXXOWMYKCOYUJ4LDLGS) |
| Robinhood | `mHOOD` | High-volatility stock | 48% | [pool](https://stellar.expert/explorer/testnet/contract/CB2VIUPU5YS6RTKDSS7QSRDXUOAE43MVDDNFHT4M3NBR6ZHUIONKU7RM) |
| Uber | `mUBER` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CBTVXNE6W5DUPWHDLULSTIOGOE7DK76DPVVEGMPVY5FDT4Z4BI4P3QAU) |
| JPMorgan Chase | `mJPM` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CCNP7OLCXCIDPKBOEEVM3IP5P3RWTFRTAK3NR62TKURT2X5JWIUTAR47) |
| Visa | `mV` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CAIQBCQEXGWE7RES3CJ4CIHEJUDH4SSGCTBGG3VGWHJMCCAHJVHVDNLT) |
| Walmart | `mWMT` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CD2X6HOCS365CHXPZUZPNGHL6OPTH37G7LLTC42KIBRLFCQ3XDBSS3RV) |
| Coca-Cola | `mKO` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CAFDKSZFJ5IQLTJHTAVZMVGSNQUY4WXADEO4S7PK3YC2QGUTOZGKTKQ2) |
| Disney | `mDIS` | Stock | 57% | [pool](https://stellar.expert/explorer/testnet/contract/CB3FTBAXZ4VAL5P5SDMOBYY2IZMCL76VOALOOEOWJ4SYZXNGGXHNSGMC) |
| S&P 500 ETF | `mSPY` | Index ETF | 71% | [pool](https://stellar.expert/explorer/testnet/contract/CD4OWE3WH3EIFY67SAXOSXB6UA75IGOA7P75XEOHA22C3SEDDVYKN4H5) |
| Nasdaq-100 ETF | `mQQQ` | Index ETF | 71% | [pool](https://stellar.expert/explorer/testnet/contract/CCA2IHN76IZIF4XM2LSHC32IYC2KOXD3J2QBJBTWHE5LS72NJ4L5WYZ5) |
| Russell 2000 ETF | `mIWM` | Index ETF | 71% | [pool](https://stellar.expert/explorer/testnet/contract/CAWRMX3FHCKX77EGQASDNCCTSSMZ33IGMNU7LVWYLUYMLSJTUFUXJMC2) |
| 20+ Year Treasury ETF | `mTLT` | Bond ETF | 71% | [pool](https://stellar.expert/explorer/testnet/contract/CCY6BM7ANNZUYDNYJT4IWOUYMNJBSUAOIVU3HXLBJ6HACFNAQ2E76ZCU) |
| Gold | `mGOLD` | Gold | 76% | [pool](https://stellar.expert/explorer/testnet/contract/CD3IVUHWYS2HYWG2HDJGQTIK4UVRHB22GPBWRYVIAMJGNJNRKXEPUIK4) |
| Silver | `mSILVER` | Precious metal | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CDWRRC73S2RIBWM3NBCA7HP2PBD6UXKTJ6EF4ZJZ4FRCGUZOKIA2VJCX) |
| Platinum | `mPLAT` | Precious metal | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CB7RFU5KWLZDFXW63PME6KJJM2VWYYIAZ445FLJJK3VICHZDDCMUMVEU) |
| Palladium | `mPALL` | Precious metal | 62% | [pool](https://stellar.expert/explorer/testnet/contract/CCFD5SMRBRURNYD24CSJVJL2YKNDITCJH6II5UP6DHLS4WTI2EN3KH6H) |
| Copper | `mCOPPER` | Commodity | 52% | [pool](https://stellar.expert/explorer/testnet/contract/CAVREBX54J6D4RLBQAPLDK46LK5VSDI7IGYZ2AYIGJ3EXDL32ZP3IDH4) |
| Crude oil (WTI) | `mOIL` | Commodity | 52% | [pool](https://stellar.expert/explorer/testnet/contract/CBCG5VPNFIQMTF5KWQIICZJHQRHBY3H6MOCLP5QC6EAC2BWQR7LQODTH) |
Every contract ID and transaction hash is in [`deployments/testnet.json`](deployments/testnet.json).
`npm run status` prints each market's live price, feed state, pool status and demo loan.

## How to run

**You need:** Node.js 22.12 or later. Nothing else: the app uses the live testnet deployment and the on-chain faucet.

```bash
npm install
npm run dev
```

Open http://localhost:5173 and click **Try with a demo wallet** (a throwaway testnet key kept in your browser, funded
by friendbot). Pick any market, then follow the steps: add trustlines, get test tokens from the faucet, post them,
borrow USDC, repay and withdraw. A Stellar wallet set to testnet works too (Freighter, xBull, Albedo and others through
Stellar Wallets Kit).

Other commands:

| Command | What it does |
|---|---|
| `npm run status` | Print every market's live state (read-only, no keys) |
| `cargo test` | Run the oracle and faucet unit tests (needs Rust) |
| `npm run deploy` | Deploy your own complete environment: build both contracts, the core deploy, then all 30 markets (about 40 minutes, ~400 transactions, all accounts funded by friendbot). Needs Rust with `wasm32v1-none` and Stellar CLI 30.0.1, or uses the committed wasm. |
| `npm run add-markets` | Add the markets and faucet to an existing deployment. Resumable: re-run after a failure and it continues. |
| `npm run publish-prices` | Run the price relayer once (signs as the price publisher) |
| `npm run publish-nav` | Publish today's NAV for the T-bill fund (signs as the fund issuer) |

Deploying writes your keys to `.secrets/testnet.json` (git-ignored) and your contract IDs to `deployments/testnet.json`.
`STELLAR_RPC_URL` overrides the testnet RPC; `NAVLINE_ISSUER_SECRET` lets CI sign prices.

> On Windows, Cargo can fail to run build scripts in very deep folders (the 260-character path limit). Setting
> `CARGO_TARGET_DIR` to a short path fixes it.

## Project layout

```
contracts/nav-oracle/   SEP-40 oracle with weekend carry, haircut, jump guard and batch publishing (Rust)
contracts/faucet/       Testnet faucet: mints mock tokens, allowlists fund holders (Rust)
deploy/                 TypeScript: deploy, add-markets, publish-prices, publish-nav, status
deploy/src/markets.ts   The 30 markets and their risk settings
app/                    React + Vite app: market board and a page per market
deployments/            Public deployment record and the deployed wasm files
ORACLE.md               How the oracle works: the problem, the full pricing rules, limits
DESIGN.md               Visual design system: colours, type, components
```

## Limits and next steps

- **Not audited.** Testnet only.
- **Liquidations** need a keeper bot, and for permissioned tokens, issuer-approved liquidators.
- **One publisher per feed.** Next: prices signed by the tokenizer or fund administrator, or two independent sources
  that must agree within a band.
- **Real tokens.** The oracle and pools work for any Stellar asset; the next step is pools for real tokenized stocks,
  gold and funds on mainnet with their issuers.
