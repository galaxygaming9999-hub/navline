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
