// Prints the live state of every market: the oracle's quote, the pool's status and the
// demo borrower's loan. Reads only; needs no keys.
import { DEPLOYMENT_FILE, addr, readJson, view } from './chain.js';
import type { Deployment } from './config.js';

const d = readJson<Deployment>(DEPLOYMENT_FILE);
const statusNames = ['admin active', 'active', 'admin on-ice', 'on-ice', 'admin frozen', 'frozen', 'setup'];
const feedStatus = ['fresh', 'carried', 'expired', 'paused', 'no data'];
const n = (v: bigint | number, dec: number, digits = 2) =>
  (Number(v) / 10 ** dec).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const markets = d.markets ?? [
  { code: d.tokens.fundCode, name: 'Navline T-Bill Fund', token: d.tokens.fund, pool: d.contracts.pool },
];

console.log(`Oracle ${d.contracts.navOracle}`);
if (d.contracts.faucet) console.log(`Faucet ${d.contracts.faucet}`);
console.log(`Demo borrower ${d.accounts.borrower}\n`);
console.log(['Market', 'Price (USD)', 'Feed', 'Age', 'Haircut', 'Pool', 'Demo collateral', 'Demo debt (USDC)'].map((h, i) => h.padEnd(i ? 16 : 10)).join(''));

for (const m of markets) {
  if (!m.pool) continue;
  const [q, cfg, pos] = await Promise.all([
    view<any>(d.contracts.navOracle, 'quote', addr(m.token)),
    view<any>(m.pool, 'get_config'),
    view<any>(m.pool, 'get_positions', addr(d.accounts.borrower)),
  ]);
  // Reserve 0 is USDC, reserve 1 the collateral. Positions are in b/d-tokens, close to units for a young pool.
  const coll = pos.collateral['1'] ?? pos.collateral[1] ?? 0n;
  const debt = pos.liabilities['0'] ?? pos.liabilities[0] ?? 0n;
  console.log(
    [
      m.code,
      n(q.price, 14, 4),
      feedStatus[q.status],
      `${(Number(q.age_secs) / 3600).toFixed(1)} h`,
      `${(Number(q.haircut_bps) / 100).toFixed(2)}%`,
      statusNames[cfg.status],
      n(BigInt(coll), 7),
      n(BigInt(debt), 7),
    ]
      .map((c, i) => String(c).padEnd(i ? 16 : 10))
      .join(''),
  );
}
