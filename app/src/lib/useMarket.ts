// One market's pool, price history and (with a wallet) the user's position.

import { useCallback, useEffect, useRef, useState } from 'react';
import { xdr } from '@stellar/stellar-sdk';
import { PoolV2, PositionsEstimate } from '@blend-capital/blend-sdk';
import { D, FAUCET, NETWORK, USDC_ASSET, assetOf, type Market } from '../config';
import { addr, lineKey, loadBalances, view, type Balance, type Balances } from './chain';
import { loadFeeds, quoteOf, type Feed, type Quote } from './oracle';
import { summarize, type PoolSummary } from './useBoard';

export interface UserState {
  balances: Balances;
  token?: Balance;
  usdc?: Balance;
  /** Tokens posted as collateral. */
  collateral: number;
  /** USDC owed. */
  debt: number;
  collateralUsd: number;
  /** Collateral value after the collateral factor. */
  borrowLimitUsd: number;
  /** Debt after the liability factor. */
  effectiveDebtUsd: number;
  availableUsdc: number;
  health: number | null;
  /** False when the oracle has no usable price, so the pool would refuse borrows and withdrawals. */
  priceOk: boolean;
  canClaimToken: boolean;
  canClaimUsdc: boolean;
}

export interface MarketState {
  feed?: Feed;
  quote: Quote;
  history: { price: number; time: number }[];
  pool?: PoolSummary;
  cFactor: number;
  usdcLFactor: number;
}

const stellarAsset = (a: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Stellar'), addr(a)]);

export function useMarket(m: Market, address?: string) {
  const [state, setState] = useState<MarketState>();
  const [user, setUser] = useState<UserState>();
  const [error, setError] = useState<string>();
  // Only the newest refresh may write state, so a slow response for another market or from
  // before a transaction never overwrites fresher data.
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++seq.current;
    const stale = () => id !== seq.current;
    try {
      const [feeds, p, prices] = await Promise.all([
        loadFeeds([m.token]),
        PoolV2.load(NETWORK, m.pool!),
        view<any[] | undefined>(D.contracts.navOracle, 'prices', stellarAsset(m.token), xdr.ScVal.scvU32(30)).catch(() => undefined),
      ]);
      if (stale()) return;
      const feed = feeds.get(m.token);
      const usdcRes = p.reserves.get(D.tokens.usdc)!;
      const coll = p.reserves.get(m.token)!;
      setState({
        feed,
        quote: quoteOf(feed),
        history: (prices ?? []).map((h: any) => ({ price: Number(h.price) / 1e14, time: Number(h.timestamp) })).reverse(),
        pool: summarize(p, m),
        cFactor: coll.getCollateralFactor(),
        usdcLFactor: 1 / usdcRes.getLiabilityFactor(), // the SDK returns the inverse
      });

      if (!address) return setUser(undefined);
      const [balances, u, oracle, claimToken, claimUsdc] = await Promise.all([
        loadBalances(address),
        p.loadUser(address),
        p.loadOracle().catch(() => undefined),
        FAUCET ? view<boolean>(FAUCET, 'can_claim', addr(address), addr(m.token)).catch(() => true) : Promise.resolve(false),
        FAUCET ? view<boolean>(FAUCET, 'can_claim', addr(address), addr(D.tokens.usdc)).catch(() => true) : Promise.resolve(false),
      ]);
      if (stale()) return;
      const collateral = u.getCollateralFloat(coll);
      const debt = u.getLiabilitiesFloat(usdcRes);
      let borrowLimitUsd = 0;
      let effectiveDebtUsd = 0;
      let price = 0;
      if (oracle) {
        const est = PositionsEstimate.build(p, oracle, u.positions);
        borrowLimitUsd = est.totalEffectiveCollateral;
        effectiveDebtUsd = est.totalEffectiveLiabilities;
        price = Number(oracle.getPrice(m.token) ?? 0n) / 10 ** oracle.decimals;
      }
      const headroom = Math.max(0, borrowLimitUsd - effectiveDebtUsd);
      // Blend stops borrowing at the reserve's max utilization, not at 100%.
      const maxUtil = (usdcRes.config.max_util ?? 1e7) / 1e7;
      const liquidity = Math.max(0, usdcRes.totalSupplyFloat() * maxUtil - usdcRes.totalLiabilitiesFloat());
      setUser({
        balances,
        token: balances.lines.get(lineKey(assetOf(m))),
        usdc: balances.lines.get(lineKey(USDC_ASSET)),
        collateral,
        debt,
        collateralUsd: collateral * price,
        borrowLimitUsd,
        effectiveDebtUsd,
        availableUsdc: oracle ? Math.min(headroom / usdcRes.getLiabilityFactor(), liquidity) : 0,
        priceOk: !!oracle,
        health: effectiveDebtUsd > 0 ? borrowLimitUsd / effectiveDebtUsd : null,
        canClaimToken: claimToken,
        canClaimUsdc: claimUsdc,
      });
      setError(undefined);
    } catch (e: any) {
      if (stale()) return;
      setError(e?.message ?? String(e));
    }
  }, [m, address]);

  useEffect(() => {
    setState(undefined);
    setUser(undefined);
    refresh();
    const id = setInterval(refresh, 20_000);
    return () => clearInterval(id);
  }, [refresh]);

  return { state, user, error, refresh };
}
