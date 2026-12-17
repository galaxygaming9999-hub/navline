// Everything the markets board shows: every feed (one RPC call) and every pool.

import { useCallback, useEffect, useState } from 'react';
import { PoolV2 } from '@blend-capital/blend-sdk';
import { D, MARKETS, NETWORK, type Market } from '../config';
import { loadFeeds, type Feed } from './oracle';

export interface PoolSummary {
  status: number;
  supplied: number;
  borrowed: number;
  utilization: number;
  borrowApr: number;
  supplyApr: number;
  /** Collateral posted, in tokens. */
  collateral: number;
  /** USDC left to borrow. */
  liquidity: number;
}

export function summarize(p: PoolV2, m: Market): PoolSummary {
  const usdc = p.reserves.get(D.tokens.usdc)!;
  const coll = p.reserves.get(m.token);
  return {
    status: p.metadata.status,
    supplied: usdc.totalSupplyFloat(),
    borrowed: usdc.totalLiabilitiesFloat(),
    utilization: usdc.getUtilizationFloat(),
    borrowApr: usdc.borrowApr,
    supplyApr: usdc.supplyApr,
    collateral: coll ? coll.totalSupplyFloat() : 0,
    liquidity: Math.max(0, usdc.totalSupplyFloat() * ((usdc.config.max_util ?? 1e7) / 1e7) - usdc.totalLiabilitiesFloat()),
  };
}

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.allSettled(items.slice(i, i + size).map(fn))));
  return out;
}

export function useBoard() {
  const [feeds, setFeeds] = useState<Map<string, Feed>>();
  const [pools, setPools] = useState<Map<string, PoolSummary>>(new Map());
  const [error, setError] = useState<string>();

  const loadFeedsNow = useCallback(async () => {
    try {
      setFeeds(await loadFeeds(MARKETS.map((m) => m.token)));
      setError(undefined);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }, []);

  const loadPoolsNow = useCallback(async () => {
    const res = await inBatches(MARKETS, 8, async (m) => [m.code, summarize(await PoolV2.load(NETWORK, m.pool!), m)] as const);
    setPools((prev) => {
      const next = new Map(prev);
      for (const r of res) if (r.status === 'fulfilled') next.set(r.value[0], r.value[1]);
      return next;
    });
  }, []);

  useEffect(() => {
    loadFeedsNow();
    loadPoolsNow();
    const a = setInterval(loadFeedsNow, 30_000);
    const b = setInterval(loadPoolsNow, 90_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [loadFeedsNow, loadPoolsNow]);

  return { feeds, pools, error };
}
