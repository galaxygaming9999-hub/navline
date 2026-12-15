import { useCallback, useEffect, useState } from 'react';
import { xdr } from '@stellar/stellar-sdk';
import { PoolV2, PositionsEstimate, type Pool, type PoolOracle } from '@blend-capital/blend-sdk';
import { D, NETWORK } from '../config';
import { addr, loadBalances, view, type Balances } from './chain';
import type { NavParams, NavRecord } from './nav';

const STATUS = ['fresh', 'carried', 'expired', 'paused', 'nodata'] as const;
export type FeedStatus = (typeof STATUS)[number];

export interface OracleState {
  status: FeedStatus;
  price: number; // what Blend sees now, USD per share
  nav: number;
  accrued: number;
  haircutBps: number;
  ageSecs: number;
  params: NavParams;
  record?: NavRecord;
  history: { price: number; time: number }[];
}

export interface PoolState {
  status: number;
  usdcSupplied: number;
  usdcBorrowed: number;
  utilization: number;
  borrowApr: number;
  supplyApr: number;
  fundCollateral: number;
  fundCFactor: number;
  usdcLFactor: number;
}

export interface UserState {
  balances: Balances;
  collateral: number; // fund shares posted
  debt: number; // USDC owed
  collateralUsd: number;
  borrowLimitUsd: number; // effective collateral (after c_factor)
  effectiveDebtUsd: number; // debt / l_factor
  availableUsdc: number;
  health: number | null; // null when there is no debt
}

const n14 = (v: bigint | number) => Number(v) / 1e14;
const stellarAsset = (a: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Stellar'), addr(a)]);

async function loadOracle(): Promise<OracleState> {
  const [quote, feed, record, prices] = await Promise.all([
    view<any>(D.contracts.navOracle, 'quote', addr(D.tokens.fund)),
    view<any>(D.contracts.navOracle, 'feed', addr(D.tokens.fund)),
    view<any>(D.contracts.navOracle, 'latest_nav', addr(D.tokens.fund)),
    view<any[] | undefined>(D.contracts.navOracle, 'prices', stellarAsset(D.tokens.fund), xdr.ScVal.scvU32(30)),
  ]);
  const p = Array.isArray(feed.kind) ? feed.kind[1] : feed.kind.Nav ?? feed.kind;
  const params: NavParams = {
    max_jump_bps: Number(p.max_jump_bps),
    max_apy_bps: Number(p.max_apy_bps),
    grace_secs: Number(p.grace_secs),
    stale_haircut_bps_per_day: Number(p.stale_haircut_bps_per_day),
    max_carry_secs: Number(p.max_carry_secs),
  };
  return {
    status: STATUS[Number(quote.status)] ?? 'nodata',
    price: n14(quote.price),
    nav: n14(quote.nav),
    accrued: n14(quote.accrued),
    haircutBps: Number(quote.haircut_bps),
    ageSecs: Number(quote.age_secs),
    params,
    record: record
      ? { nav: n14(record.nav), apy_bps: Number(record.apy_bps), nav_time: Number(record.nav_time) }
      : undefined,
    history: (prices ?? []).map((h: any) => ({ price: n14(h.price), time: Number(h.timestamp) })).reverse(),
  };
}

function poolState(pool: Pool, status: number): PoolState {
  const usdc = pool.reserves.get(D.tokens.usdc)!;
  const fund = pool.reserves.get(D.tokens.fund)!;
  return {
    status,
    usdcSupplied: usdc.totalSupplyFloat(),
    usdcBorrowed: usdc.totalLiabilitiesFloat(),
    utilization: usdc.getUtilizationFloat(),
    borrowApr: usdc.borrowApr,
    supplyApr: usdc.supplyApr,
    fundCollateral: fund.totalSupplyFloat(),
    fundCFactor: fund.getCollateralFactor(),
    usdcLFactor: 1 / usdc.getLiabilityFactor(), // SDK returns the inverse
  };
}

async function loadUser(pool: Pool, oracle: PoolOracle, address: string): Promise<UserState> {
  const [balances, user] = await Promise.all([loadBalances(address), pool.loadUser(address)]);
  const usdc = pool.reserves.get(D.tokens.usdc)!;
  const fund = pool.reserves.get(D.tokens.fund)!;
  const est = PositionsEstimate.build(pool, oracle, user.positions);
  const collateral = user.getCollateralFloat(fund);
  const debt = user.getLiabilitiesFloat(usdc);
  const fundPrice = Number(oracle.getPrice(D.tokens.fund) ?? 0n) / 10 ** oracle.decimals;
  const headroom = Math.max(0, est.totalEffectiveCollateral - est.totalEffectiveLiabilities);
  return {
    balances,
    collateral,
    debt,
    collateralUsd: collateral * fundPrice,
    borrowLimitUsd: est.totalEffectiveCollateral,
    effectiveDebtUsd: est.totalEffectiveLiabilities,
    // The SDK liability factor is 1 / l_factor, so effective headroom / factor = USDC.
    availableUsdc: Math.min(headroom / usdc.getLiabilityFactor(), usdc.totalSupplyFloat() - usdc.totalLiabilitiesFloat()),
    health: est.totalEffectiveLiabilities > 0 ? est.totalEffectiveCollateral / est.totalEffectiveLiabilities : null,
  };
}

export function useMarket(address?: string) {
  const [oracle, setOracle] = useState<OracleState>();
  const [pool, setPool] = useState<PoolState>();
  const [user, setUser] = useState<UserState>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [o, p, cfg] = await Promise.all([
        loadOracle(),
        PoolV2.load(NETWORK, D.contracts.pool),
        view<any>(D.contracts.pool, 'get_config'),
      ]);
      setOracle(o);
      setPool(poolState(p, Number(cfg.status)));
      if (address) {
        // The pool's oracle load fails when the feed returns no price; position values then can't be computed.
        const po = await p.loadOracle().catch(() => undefined);
        setUser(po ? await loadUser(p, po, address) : undefined);
      } else setUser(undefined);
      setError(undefined);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 20_000);
    return () => clearInterval(id);
  }, [refresh]);

  return { oracle, pool, user, error, loading, refresh };
}
