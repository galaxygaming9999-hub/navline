// Price relayer for the market feeds. Run on a schedule (GitHub Actions, every 30 minutes).
//
// For each market it reads the latest regular-session price and publishes it only if it is
// newer than the price on chain. While a market is closed nothing new is published, so the
// oracle carries the last price and applies its haircut: that is the behaviour on show.
//
// If a price moves further than the feed's jump guard allows (a big overnight gap), the relayer
// publishes the edge of the allowed band instead, so the feed walks to the real price over
// the next runs rather than stalling.
//
// Signs with NAVLINE_ISSUER_SECRET, or the issuer key in .secrets/testnet.json.

import { Keypair } from '@stellar/stellar-sdk';
import { DEPLOYMENT_FILE, SECRETS_FILE, addr, exists, invoke, readJson, send, view } from './chain.js';
import type { Deployment, Secrets } from './config.js';
import { PROFILES, type ProfileName } from './markets.js';
import { fetchQuotes, toOracle } from './prices.js';
import { printsScVal, type PrintArg } from './scval.js';

const PRINTS_PER_TX = 8;
const MAX_CARRY_SECS = 4 * 86_400;

interface NavRecord {
  nav: bigint;
  nav_time: bigint;
}

async function main() {
  const d = readJson<Deployment>(DEPLOYMENT_FILE);
  const secret = process.env.NAVLINE_ISSUER_SECRET ?? (exists(SECRETS_FILE) ? readJson<Secrets>(SECRETS_FILE).issuer : undefined);
  if (!secret) throw new Error('Set NAVLINE_ISSUER_SECRET or deploy first.');
  const publisher = Keypair.fromSecret(secret);

  const markets = (d.markets ?? []).filter((m) => m.yahoo);
  const { quotes, failed } = await fetchQuotes(markets.map((m) => m.yahoo!));
  if (failed.length) console.warn(`No price for: ${failed.join(', ')}`);

  const now = Math.floor(Date.now() / 1000);
  const prints: (PrintArg & { code: string; note: string })[] = [];
  for (const m of markets) {
    const q = quotes.get(m.yahoo!);
    if (!q) continue;
    const last = await view<NavRecord | undefined>(d.contracts.navOracle, 'latest_nav', addr(m.token));
    const lastTime = last ? Number(last.nav_time) : 0;
    const navTime = Math.min(q.time, now - 5);
    if (navTime <= lastTime) continue; // market closed since the last print
    if (now - navTime > MAX_CARRY_SECS) continue; // too old to publish

    let nav = toOracle(q.price);
    let note = '';
    if (last) {
      // Keep inside the jump guard, with a small margin.
      const jump = BigInt(Math.floor(PROFILES[m.profile as ProfileName].maxJumpBps * 0.98));
      const hi = (last.nav * (10_000n + jump)) / 10_000n;
      const lo = (last.nav * (10_000n - jump)) / 10_000n;
      if (nav > hi || nav < lo) {
        note = ` (gap: clamped from ${q.price})`;
        nav = nav > hi ? hi : lo;
      }
    }
    prints.push({ code: m.code, asset: m.token, nav, apy_bps: 0, nav_time: navTime, note });
  }

  if (!prints.length) {
    console.log('Nothing to publish: no market has traded since the last run.');
    return;
  }
  for (let i = 0; i < prints.length; i += PRINTS_PER_TX) {
    const chunk = prints.slice(i, i + PRINTS_PER_TX);
    chunk.forEach((p) => console.log(`  ${p.code.padEnd(8)} ${(Number(p.nav) / 1e14).toFixed(4)}${p.note}`));
    await send(
      publisher,
      [invoke(d.contracts.navOracle, 'publish_batch', addr(publisher.publicKey()), printsScVal(chunk))],
      `publish ${chunk.length} prices`,
    );
  }
  console.log(`Published ${prints.length} of ${markets.length} market prices.`);
}

main().catch((e) => {
  console.error('publish-prices failed:', e.message ?? e);
  process.exit(1);
});
