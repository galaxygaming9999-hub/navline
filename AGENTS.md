# Running and checking Navline

Instructions for judges and coding agents. The README has the full story.

## Run the app

Hosted: https://galaxygaming9999-hub.github.io/navline/ (rebuilt from `main` on every push).

Locally:

Requirements: Node.js >= 22.12. No keys, no environment variables, no deploy needed.

```bash
npm install
npm run dev         # serves http://localhost:5173 against the live testnet deployment
```

In the app, click "Try with a demo wallet", open any of the 31 markets and follow the steps. Test tokens come from the
on-chain faucet contract.

## Verify

```bash
npm run status      # every market: live oracle price, feed state, pool status, demo loan (read-only)
cargo test          # oracle and faucet unit tests (needs Rust)
```

- The deployed wasm files are `deployments/nav_oracle.wasm` and `deployments/faucet.wasm`; their sha256 hashes equal
  `contracts.navOracleWasm` and `contracts.faucetWasm` in `deployments/testnet.json`.
- Contract IDs and transaction hashes are in `deployments/testnet.json` and the README.

## Deploy your own (optional)

`npm run deploy` builds both contracts and deploys a full environment with all markets (~400 transactions, about
40 minutes, accounts funded by friendbot). It is resumable: if it stops, run `npm run add-markets` to continue.

## What is mocked

Every collateral token (mTSLA, mGOLD, NVTB, …), the test USDC/BLND, and the T-bill fund's daily NAV (a script). Market
prices are real (Yahoo Finance, copied on chain every 30 minutes). The pools run Blend v2's official wasm as a private
instance on testnet. See "What's real, what's simulated" in the README.
