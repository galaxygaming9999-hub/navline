// Prints the live state of a deployment: oracle quote, pool status and the demo borrower's position.
import { DEPLOYMENT_FILE, addr, readJson, view } from './chain.js';
import type { Deployment } from './config.js';

const d = readJson<Deployment>(DEPLOYMENT_FILE);
const fmt = (v: bigint, dec: number) => (Number(v) / 10 ** dec).toLocaleString('en-US', { maximumFractionDigits: 6 });

const quote = await view<any>(d.contracts.navOracle, 'quote', addr(d.tokens.fund));
const config = await view<any>(d.contracts.pool, 'get_config');
const pos = await view<any>(d.contracts.pool, 'get_positions', addr(d.accounts.borrower));
const statusNames = ['admin active', 'active', 'admin on-ice', 'on-ice', 'admin frozen', 'frozen', 'setup'];
const feedStatus = ['fresh', 'carried', 'expired', 'paused', 'no data'];

console.log(`Oracle ${d.contracts.navOracle}`);
console.log(`  ${d.tokens.fundCode} price ${fmt(quote.price, 14)} USD  (NAV ${fmt(quote.nav, 14)}, ${feedStatus[quote.status]}, age ${quote.age_secs}s, haircut ${quote.haircut_bps} bps)`);
console.log(`Pool ${d.contracts.pool}  status: ${statusNames[config.status]}`);
console.log(`Demo borrower ${d.accounts.borrower}`);
console.log(`  collateral (b-tokens by reserve index):`, Object.fromEntries(Object.entries(pos.collateral).map(([k, v]: any) => [k, fmt(BigInt(v), 7)])));
console.log(`  debt (d-tokens by reserve index):     `, Object.fromEntries(Object.entries(pos.liabilities).map(([k, v]: any) => [k, fmt(BigInt(v), 7)])));
