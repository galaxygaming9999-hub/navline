// Reads every market's feed straight from the oracle's storage in one RPC call, then prices
// it with the same math the contract uses (lib/nav.ts).

import { Address, scValToNative, xdr } from '@stellar/stellar-sdk';
import { D } from '../config';
import { server } from './chain';
import { priceAt, type NavParams, type NavRecord, type Status } from './nav';

export interface Feed {
  params: NavParams;
  record?: NavRecord;
  paused: boolean;
}

export interface Quote {
  status: Status | 'paused' | 'nodata';
  /** The price Blend gets now, or 0 when it gets none. */
  price: number;
  /** The last published price. */
  last: number;
  haircutBps: number;
  ageSecs: number;
}

const key = (variant: string, asset: string) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(D.contracts.navOracle).toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant), new Address(asset).toScVal()]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

export async function loadFeeds(tokens: string[]): Promise<Map<string, Feed>> {
  const keys = tokens.flatMap((t) => [key('Feed', t), key('Latest', t)]);
  const raw = new Map<string, any>();
  for (let i = 0; i < keys.length; i += 180) {
    const res = await server.getLedgerEntries(...keys.slice(i, i + 180));
    for (const e of res.entries) {
      if (e.key.type !== 'contractData' || e.val.type !== 'contractData') continue;
      const [variant, asset] = scValToNative(e.key.contractData.key) as [string, string];
      raw.set(`${variant}:${asset}`, scValToNative(e.val.contractData.val));
    }
  }
  const out = new Map<string, Feed>();
  for (const t of tokens) {
    const f = raw.get(`Feed:${t}`);
    if (!f || !Array.isArray(f.kind) || f.kind[0] !== 'Nav') continue;
    const p = f.kind[1];
    const r = raw.get(`Latest:${t}`);
    out.set(t, {
      paused: !!f.paused,
      params: {
        max_jump_bps: Number(p.max_jump_bps),
        max_apy_bps: Number(p.max_apy_bps),
        grace_secs: Number(p.grace_secs),
        stale_haircut_bps_per_day: Number(p.stale_haircut_bps_per_day),
        max_carry_secs: Number(p.max_carry_secs),
      },
      record: r ? { nav: Number(r.nav) / 1e14, apy_bps: Number(r.apy_bps), nav_time: Number(r.nav_time) } : undefined,
    });
  }
  return out;
}

export function quoteOf(f: Feed | undefined, now = Date.now() / 1000): Quote {
  if (!f?.record) return { status: 'nodata', price: 0, last: 0, haircutBps: 0, ageSecs: 0 };
  const q = priceAt(f.params, f.record, now);
  const base = { last: f.record.nav, haircutBps: q.haircut, ageSecs: Math.max(0, now - f.record.nav_time) };
  if (f.paused) return { ...base, status: 'paused', price: 0 };
  return { ...base, status: q.status, price: q.price ?? 0 };
}
