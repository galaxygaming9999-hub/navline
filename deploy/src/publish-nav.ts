// Stands in for the fund issuer's daily NAV job: grows the last NAV by the declared yield
// and publishes it to the oracle.
//
// The issuer key comes from .secrets/testnet.json, or from NAVLINE_ISSUER_SECRET (for CI).
// Usage: npm run publish-nav

import { Keypair, nativeToScVal } from '@stellar/stellar-sdk';
import { DEPLOYMENT_FILE, SECRETS_FILE, addr, exists, invoke, readJson, send, view } from './chain.js';
import { FUND_APY_BPS, type Deployment, type Secrets } from './config.js';

const YEAR = 365 * 86_400;

const d = readJson<Deployment>(DEPLOYMENT_FILE);
const secret = process.env.NAVLINE_ISSUER_SECRET ?? (exists(SECRETS_FILE) ? readJson<Secrets>(SECRETS_FILE).issuer : undefined);
if (!secret) throw new Error('No issuer key: set NAVLINE_ISSUER_SECRET or run npm run deploy first.');
const issuer = Keypair.fromSecret(secret);

const last = await view<{ nav: bigint; apy_bps: number; nav_time: bigint } | undefined>(
  d.contracts.navOracle,
  'latest_nav',
  addr(d.tokens.fund),
);
if (!last) throw new Error('The feed has no NAV yet.');

const now = BigInt(Math.floor(Date.now() / 1000) - 30);
const elapsed = now - BigInt(last.nav_time);
// The fund's NAV grows at its yield. This is exactly what the oracle expects, so the jump guard passes.
const nav = BigInt(last.nav) + (BigInt(last.nav) * BigInt(last.apy_bps) * elapsed) / (10_000n * BigInt(YEAR));

const res = await send(
  issuer,
  [
    invoke(
      d.contracts.navOracle,
      'publish',
      addr(d.tokens.fund),
      nativeToScVal(nav, { type: 'i128' }),
      nativeToScVal(FUND_APY_BPS, { type: 'u32' }),
      nativeToScVal(now, { type: 'u64' }),
    ),
  ],
  `publish NAV ${(Number(nav) / 1e14).toFixed(6)}`,
);
console.log(`https://stellar.expert/explorer/testnet/tx/${res.hash}`);
