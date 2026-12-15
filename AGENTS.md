# Running and checking Navline

Instructions for judges and coding agents. The README has the full story.

## Run the demo

Requirements: Node.js >= 22.12. Optional: Rust (`wasm32v1-none` target) and Stellar CLI 30.0.1 to rebuild the contract.

```bash
npm install
npm run demo        # deploys your own testnet environment (~3 min), then serves http://localhost:5173
```

No secrets or environment variables are needed: every account is created and funded with friendbot.
In the app, use "Try with a demo wallet" and follow the steps.

## Verify

```bash
cargo test          # 21 oracle unit tests
npm run status      # live oracle quote, pool status and the demo loan from deployments/testnet.json
```

- The deployed oracle wasm is `deployments/nav_oracle.wasm`; its sha256 equals `contracts.navOracleWasm` in
  `deployments/testnet.json`.
- Contract IDs and transaction hashes are in `deployments/testnet.json` and the README.

## What is mocked

The NVTB fund token, the issuer's daily NAV (a script) and the test USDC/BLND. The Blend pool runs Blend v2's
official wasm as a private instance on testnet. See "What's real, what's simulated" in the README.
