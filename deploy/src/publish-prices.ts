// Price relayer for the market feeds. Run on a schedule (GitHub Actions; loops every 5 minutes).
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
  let failures = 0;
  const prints: (PrintArg & { code: string; note: string })[] = [];
  for (const m of markets) {
    const q = quotes.get(m.yahoo!);
    if (!q) continue;
    // Yahoo reports 0 or junk for halted or delisted symbols: never publish that.
    if (!(Number.isFinite(q.price) && q.price > 0 && Number.isFinite(q.time))) {
      console.warn(`  ${m.code.padEnd(8)} skipped: bad quote ${q.price}`);
      continue;
    }
    let last: NavRecord | undefined;
    try {
      last = await view<NavRecord | undefined>(d.contracts.navOracle, 'latest_nav', addr(m.token));
    } catch (e: any) {
      console.warn(`  ${m.code.padEnd(8)} skipped: could not read the feed (${e.message ?? e})`);
      failures++;
      continue;
    }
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
  let published = 0;
  for (let i = 0; i < prints.length; i += PRINTS_PER_TX) {
    const chunk = prints.slice(i, i + PRINTS_PER_TX);
    chunk.forEach((p) => console.log(`  ${p.code.padEnd(8)} ${(Number(p.nav) / 1e14).toFixed(4)}${p.note}`));
    try {
      await send(
        publisher,
        [invoke(d.contracts.navOracle, 'publish_batch', addr(publisher.publicKey()), printsScVal(chunk))],
        `publish ${chunk.length} prices`,
      );
      published += chunk.length;
    } catch (e: any) {
      // Keep going: one failed batch should not hold back the other markets.
      console.error(`  batch failed: ${e.message ?? e}`);
      failures++;
    }
  }
  console.log(`Published ${published} of ${markets.length} market prices.`);
  if (failures) throw new Error(`${failures} step(s) failed; see above.`);
}

// One pass by default. With LOOP_MINUTES set (the GitHub workflow), repeat every
// INTERVAL_SECONDS until the time is up: GitHub starts scheduled runs late or skips them,
// so one long run that publishes every few minutes keeps prices fresh. A failed pass is
// logged and retried on the next one.
async function loop() {
  const minutes = Number(process.env.LOOP_MINUTES ?? 0);
  if (!(minutes > 0)) return main();
  const interval = Number(process.env.INTERVAL_SECONDS ?? 300) * 1000;
  const end = Date.now() + minutes * 60_000;
  let failedPasses = 0;
  for (let pass = 1; ; pass++) {
    console.log(`--- pass ${pass}, ${new Date().toISOString()}`);
    try {
      await main();
    } catch (e: any) {
      failedPasses++;
      console.error('pass failed:', e.message ?? e);
    }
    if (Date.now() + interval > end) break;
    await new Promise((r) => setTimeout(r, interval));
  }
  console.log(`Loop finished, ${failedPasses} failed pass(es).`);
}

loop().catch((e) => {
  console.error('publish-prices failed:', e.message ?? e);
  process.exit(1);
});
