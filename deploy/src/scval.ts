import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';

export interface NavParams {
  publisher: string;
  max_jump_bps: number;
  max_apy_bps: number;
  grace_secs: number;
  stale_haircut_bps_per_day: number;
  max_carry_secs: number;
}

const entry = (key: string, val: xdr.ScVal) =>
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });

/** Encode the oracle's NavParams struct. Soroban struct maps must have keys in sorted order. */
export function navParamsScVal(p: NavParams): xdr.ScVal {
  const fields: [string, xdr.ScVal][] = [
    ['grace_secs', nativeToScVal(p.grace_secs, { type: 'u64' })],
    ['max_apy_bps', nativeToScVal(p.max_apy_bps, { type: 'u32' })],
    ['max_carry_secs', nativeToScVal(p.max_carry_secs, { type: 'u64' })],
    ['max_jump_bps', nativeToScVal(p.max_jump_bps, { type: 'u32' })],
    ['publisher', new Address(p.publisher).toScVal()],
    ['stale_haircut_bps_per_day', nativeToScVal(p.stale_haircut_bps_per_day, { type: 'u32' })],
  ];
  fields.sort(([a], [b]) => (a < b ? -1 : 1));
  return xdr.ScVal.scvMap(fields.map(([k, v]) => entry(k, v)));
}

export interface PrintArg {
  asset: string;
  nav: bigint;
  apy_bps: number;
  nav_time: number;
}

/** Encode one oracle `Print` struct (keys sorted). */
export function printScVal(p: PrintArg): xdr.ScVal {
  return xdr.ScVal.scvMap([
    entry('apy_bps', nativeToScVal(p.apy_bps, { type: 'u32' })),
    entry('asset', new Address(p.asset).toScVal()),
    entry('nav', nativeToScVal(p.nav, { type: 'i128' })),
    entry('nav_time', nativeToScVal(p.nav_time, { type: 'u64' })),
  ]);
}

export const printsScVal = (prints: PrintArg[]): xdr.ScVal => xdr.ScVal.scvVec(prints.map(printScVal));
