// Client-side copy of the oracle's pricing math (contracts/nav-oracle/src/math.rs),
// used to draw what the feed will quote over the coming days. The contract is the source of truth.

export const DAY = 86_400;
const YEAR = 365 * DAY;
const BPS = 10_000;

export interface NavParams {
  max_jump_bps: number;
  max_apy_bps: number;
  grace_secs: number;
  stale_haircut_bps_per_day: number;
  max_carry_secs: number;
}

export interface NavRecord {
  nav: number; // USD per share
  apy_bps: number;
  nav_time: number;
}

export type Status = 'fresh' | 'carried' | 'expired';

export function haircutBps(p: NavParams, age: number): number {
  if (age <= p.grace_secs) return 0;
  return Math.min(BPS, Math.ceil(((age - p.grace_secs) * p.stale_haircut_bps_per_day) / DAY));
}

export function priceAt(p: NavParams, r: NavRecord, t: number): { price: number | null; status: Status; haircut: number } {
  const age = Math.max(0, t - r.nav_time);
  const accrued = r.nav * (1 + (r.apy_bps * age) / (BPS * YEAR));
  const haircut = haircutBps(p, age);
  if (age > p.max_carry_secs || haircut >= BPS) return { price: null, status: 'expired', haircut };
  return { price: (accrued * (BPS - haircut)) / BPS, status: haircut > 0 ? 'carried' : 'fresh', haircut };
}
