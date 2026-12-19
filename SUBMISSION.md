# DoraHacks submission: Navline

Text to paste into the BUIDL form for Stellar Hacks: Full Orbit. Each section matches a field.

---

## Name

Navline

## Tagline (one line)

Borrow USDC against tokenized stocks, gold and T-bill funds on Stellar, even when their markets are closed.

## Links

- **DoraHacks build (submitted 19 Dec 2026):** https://dorahacks.io/build/55568
- **Launch post on X:** https://x.com/Jameel69420/status/2134404839555924400
- **Demo video:** https://youtu.be/nrrYv4uU-Kw
- **Live app:** https://galaxygaming9999-hub.github.io/navline/ (click "Try with a demo wallet"; no install, no wallet extension)
- **Code:** https://github.com/galaxygaming9999-hub/navline
- **Deployment record:** https://github.com/galaxygaming9999-hub/navline/blob/main/deployments/testnet.json

## Description

### The problem

Tokenized real-world assets are arriving on Stellar: stocks, ETFs, gold, money-market funds. Almost none of them can be
used as collateral, because of time.

US stocks trade 6.5 hours a weekday. Metals and oil stop for the weekend. A tokenized fund has no market at all, only a
NAV its issuer publishes once a business day. Blend, Stellar's lending protocol, rejects any price older than 24 hours.
So a pool fed these prices **freezes every weekend and holiday**: no new loans, no withdrawals, no liquidations, exactly
when nobody can trade the asset anywhere else either.

Pretending Friday's price is still fresh isn't safe either: the real price can gap when trading resumes.

### What Navline does

Navline is a SEP-40 price oracle that Blend reads directly, plus 31 isolated Blend v2 lending pools that use it.

Between real prices, the oracle **carries** the last one:

- Full value through a normal overnight close (20 hours; 26 hours for the T-bill fund).
- After that, a haircut that grows each day the market stays shut, sized per asset class: 0.5% a day for a T-bill fund,
  1% for gold, up to 3% for high-volatility stocks like Tesla. Over a normal weekend a stock reaches Monday's open about
  4% down, which covers a typical opening gap.
- A fund's yield keeps accruing while it waits for the next NAV.
- **Hard stop after 4 days** without a price (or if the feed is paused): Blend gets no price and new borrowing stops.
- A **jump guard** rejects a price that moves too far from the last one, against a compromised or mistyped publisher.

Each asset gets **its own pool**, so a crash in one market can't reach lenders in another.

### Try it in a minute

1. Open the live app and click **Try with a demo wallet** (a throwaway testnet key, funded by friendbot).
2. The home page shows the **week clock**: when each market trades, and hatched, where a plain price feed would be over
   24 hours old and Blend would freeze.
3. Pick a market, for example Tesla. Follow the steps: add trustlines, get test tokens from the on-chain faucet, post
   them as collateral, borrow USDC, repay, withdraw. Every step is a real testnet transaction.
4. The market page's chart shows Navline's price against a plain feed: where the plain feed dies, and what Navline's
   price will be at the next open.

Works on a phone. Freighter, xBull, Albedo and other Stellar wallets work too.

### What's real and what's simulated

- **Real:** the oracle and faucet contracts (Rust, 30 unit tests); 31 pools running Blend v2's official wasm; stock,
  ETF and commodity prices (copied from Yahoo Finance's public chart data every 5 minutes by a relayer running in GitHub
  Actions, only when they change).
- **Simulated:** the collateral tokens (`mTSLA`, `mGOLD`, …) are mock assets, since real tokenized stocks aren't on
  testnet. The T-bill fund `NVTB` is a mock with require-auth, revocable and clawback flags like real fund tokens; a
  script stands in for its issuer and publishes a daily NAV.
- The pools run as a private Blend instance (own factory, backstop and emitter), because activating Blend's shared
  testnet pool needs about 100k BLND + 100k USDC. This follows Blend's own `blend-utils` mock setup.
- **Not included:** a liquidation keeper bot. Not audited; testnet only.

### Who it's for

- Holders of tokenized assets who need cash without selling (selling realizes gains and gives up the position; redeeming
  a fund takes a business day).
- Tokenizers and fund issuers, whose tokens become more useful once they can be borrowed against.
- USDC lenders, who earn interest against real-world collateral in pools whose risks are kept apart.

### Next

Prices signed by the tokenizer or fund administrator (or two sources that must agree within a band); a keeper bot with
issuer-approved liquidators for permissioned tokens; pools for real tokenized assets on mainnet with their issuers.

### Built with

Soroban (Rust) · Blend v2 · SEP-40 · stellar-sdk 17 · Blend SDK 4 · Stellar Wallets Kit · React + Vite · GitHub
Actions. All code written during the hackathon, from 14 Dec 2026.

---

## Testnet deployment evidence

Everything below can be checked on stellar.expert. All contract IDs and transaction hashes are in
[`deployments/testnet.json`](deployments/testnet.json); `npm run status` prints the live state with no keys needed.

### Contracts

| | ID |
|---|---|
| Navline oracle (SEP-40) | [`CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K`](https://stellar.expert/explorer/testnet/contract/CDJEEXQETCRAQWTCOSNDFEEEACEL4VF43D2WYHWDK4EIAHK2LVZLC42K) |
| Faucet | [`CDGUBCDCLYNMKTD7OBGTG5QVJYR4CEQ47XFA7WG6XY6UBNHURNJSUW6S`](https://stellar.expert/explorer/testnet/contract/CDGUBCDCLYNMKTD7OBGTG5QVJYR4CEQ47XFA7WG6XY6UBNHURNJSUW6S) |
| Blend backstop | [`CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH`](https://stellar.expert/explorer/testnet/contract/CB5UGH5CEBV4XNZELVRPNFVIQLO7TLWIGQP4GUP5F2MCUAPIYDUFMDGH) |
| Blend pool factory | [`CBCIABBVKCS33P3I5IK5O5BMEUE574E3NULZHCFDPMLOFANHHAGPYHH4`](https://stellar.expert/explorer/testnet/contract/CBCIABBVKCS33P3I5IK5O5BMEUE574E3NULZHCFDPMLOFANHHAGPYHH4) |
| Tesla pool | [`CCTILBRDGFYT4DZYTBI5KP6GHCD6O2OL3IRBWUHGFBNTARLQSVNQFZ52`](https://stellar.expert/explorer/testnet/contract/CCTILBRDGFYT4DZYTBI5KP6GHCD6O2OL3IRBWUHGFBNTARLQSVNQFZ52) |
| Gold pool | [`CD3IVUHWYS2HYWG2HDJGQTIK4UVRHB22GPBWRYVIAMJGNJNRKXEPUIK4`](https://stellar.expert/explorer/testnet/contract/CD3IVUHWYS2HYWG2HDJGQTIK4UVRHB22GPBWRYVIAMJGNJNRKXEPUIK4) |
| T-bill fund pool | [`CD3QUXY636D7VEAYCRSV7NDYDOHKOQLFZNZIP6KDHA44KHOQGFP72XWZ`](https://stellar.expert/explorer/testnet/contract/CD3QUXY636D7VEAYCRSV7NDYDOHKOQLFZNZIP6KDHA44KHOQGFP72XWZ) |

The other 28 pools are linked in the [README](README.md#live-on-testnet). The deployed wasm files are committed in
[`deployments/`](deployments/), with their sha256 hashes in the README.

### Transactions

- [Demo loan against mock Tesla](https://stellar.expert/explorer/testnet/tx/31c9a6eccad3f0d9cca73816001ebec6186b3aa22c4bd05e913d4bbc4e692fa3)
- [Demo loan against mock gold](https://stellar.expert/explorer/testnet/tx/af626e4f1623ba68ac51c7fe169efdde95f1d8f74d0f05a55b11d70d5e8434f3)
- [Demo loan against the T-bill fund](https://stellar.expert/explorer/testnet/tx/3f088cb267817c8ef66cd03f5e1bcb3a6d99879fdaf11c4934a99d9bbbe650e1)
- [Oracle upgraded in place to add batch publishing](https://stellar.expert/explorer/testnet/tx/f53b6437483cb45e2ad9b804d1e00d31dafc20e8d3a9fa8d04fa763ae9ad5f39)
- [Relayer publishing a batch of market prices (17 Dec, 21:39 UTC)](https://stellar.expert/explorer/testnet/tx/f32e008e769ebca206618f3b02e1192784168e788190cce3f2873ef6f3d29b7f)
- [Fund issuer sets require-auth and clawback](https://stellar.expert/explorer/testnet/tx/6ab89d9b056ab8f8b2d86ea8d2eca944bb061250e7ff88a8dc8e3e86a8c466e2)
- [Faucet contract made admin of the mock USDC](https://stellar.expert/explorer/testnet/tx/bc75008793a84429ecf0fdd35c3bc1fb920990c4bcea89a621f8e63bdc4c0728)
- The price publisher's account, with every relayer transaction:
  [`GCQA4HDJ…ACBFV`](https://stellar.expert/explorer/testnet/account/GCQA4HDJN44ALAFT23RMXBWES4K4OQQ22HNPRTW3VL2EVP7CKKSACBFV)
- The relayer's runs on GitHub Actions:
  [Publish market prices](https://github.com/galaxygaming9999-hub/navline/actions/workflows/publish-prices.yml)

### The carry, observed live (Saturday 19 Dec 2026, 20:59 UTC)

`npm run status`, the day after US markets closed for the weekend. All 31 pools are active. The stock and commodity
feeds are in "carried" mode, about 24 hours after their last trade, and their haircut has just started to grow. A plain
feed would already be past Blend's 24-hour limit and the pools would be frozen.

```
Market    Price (USD)     Feed      Age      Haircut   Pool
NVTB      1.0838          fresh     20.8 h   0.00%     active
mTSLA     391.3634        carried   24.0 h   0.50%     active
mNVDA     140.7399        carried   24.0 h   0.34%     active
mSPY      725.5117        carried   24.0 h   0.25%     active
mTLT      80.2034         carried   24.0 h   0.17%     active
mGOLD     3,670.3224      carried   23.0 h   0.13%     active
mOIL      80.7906         carried   23.0 h   0.32%     active
… (31 markets; full output from `npm run status`)
```

The haircut matches each class's daily rate: Tesla 3% a day × 4 hours past its 20-hour grace = 0.50%; Nvidia 2% × 4 h
≈ 0.34%; gold 1% × 3 h = 0.13%.

---

## How to run

The live app needs nothing installed. To run it locally (Node.js 22.12 or later):

```bash
git clone https://github.com/galaxygaming9999-hub/navline
cd navline
npm install
npm run dev
```

Open http://localhost:5173 and click **Try with a demo wallet**. It uses the live testnet deployment and the on-chain
faucet, so no keys or setup are needed.

| Command | What it does |
|---|---|
| `npm run status` | Print every market's live price, feed state, pool and demo loan (read-only) |
| `cargo test` | Run the 30 oracle and faucet unit tests (needs Rust) |
| `npm run deploy` | Deploy a complete environment of your own on testnet (about 40 minutes) |

---

## Demo video

https://youtu.be/nrrYv4uU-Kw (2:33, narrated and captioned; every transaction in it is real, on testnet, recorded on
Saturday 19 Dec with US markets closed). The file is also in [`launch/video/`](launch/video/); script in
[`DEMO.md`](DEMO.md).

## Media

Launch carousel (six slides, 1080×1350): [`launch/png/`](launch/png/).
