// The markets Navline lists: one isolated Blend pool per asset, priced by the oracle.
//
// Every asset here is a MOCK token on testnet ("m" + ticker), issued by the deploy script.
// Only its price is real: a relayer copies the latest market price on chain while the market
// is open, and the oracle carries the last price, with a haircut, while it is closed.

import { ReserveConfigV2 } from '@blend-capital/blend-sdk';
import { ONE_TOKEN, TOKEN_DECIMALS } from './config.js';

export type MarketKind = 'fund' | 'stock' | 'etf' | 'metal' | 'commodity';

/** Collateral and oracle settings shared by assets with similar risk. */
export interface RiskProfile {
  label: string;
  /** Blend collateral factor, as a fraction. Max loan-to-value = cFactor × USDC's 0.95. */
  cFactor: number;
  /** Largest move one print may make against the last price, in basis points. */
  maxJumpBps: number;
  /** Hours a price stays at full value: covers a weekday overnight close. */
  graceHours: number;
  /** Haircut added per day once the grace period has passed, in basis points. */
  haircutBpsPerDay: number;
  /** USDC the seed lender supplies to each pool with this profile. */
  lenderUsdc: number;
}

export const PROFILES = {
  bigTech: { label: 'Large-cap stock', cFactor: 0.65, maxJumpBps: 1500, graceHours: 20, haircutBpsPerDay: 200, lenderUsdc: 200_000 },
  stock: { label: 'Stock', cFactor: 0.6, maxJumpBps: 1500, graceHours: 20, haircutBpsPerDay: 200, lenderUsdc: 100_000 },
  volatile: { label: 'High-volatility stock', cFactor: 0.5, maxJumpBps: 2000, graceHours: 20, haircutBpsPerDay: 300, lenderUsdc: 100_000 },
  indexEtf: { label: 'Index ETF', cFactor: 0.75, maxJumpBps: 1000, graceHours: 20, haircutBpsPerDay: 150, lenderUsdc: 250_000 },
  bondEtf: { label: 'Bond ETF', cFactor: 0.75, maxJumpBps: 800, graceHours: 20, haircutBpsPerDay: 100, lenderUsdc: 150_000 },
  gold: { label: 'Gold', cFactor: 0.8, maxJumpBps: 800, graceHours: 20, haircutBpsPerDay: 100, lenderUsdc: 250_000 },
  metal: { label: 'Precious metal', cFactor: 0.65, maxJumpBps: 1200, graceHours: 20, haircutBpsPerDay: 200, lenderUsdc: 100_000 },
  energy: { label: 'Commodity', cFactor: 0.55, maxJumpBps: 1500, graceHours: 20, haircutBpsPerDay: 250, lenderUsdc: 100_000 },
} satisfies Record<string, RiskProfile>;

export type ProfileName = keyof typeof PROFILES;

export interface MarketSpec {
  /** Stellar asset code of the mock token. */
  code: string;
  ticker: string;
  name: string;
  kind: MarketKind;
  profile: ProfileName;
  /** Yahoo Finance symbol the relayer reads. */
  yahoo: string;
  /** What the price is, shown in the app. */
  priceNote?: string;
}

const stock = (ticker: string, name: string, profile: ProfileName = 'stock'): MarketSpec => ({
  code: `m${ticker.replace(/[^A-Z]/g, '')}`,
  ticker,
  name,
  kind: 'stock',
  profile,
  yahoo: ticker,
});

export const MARKETS: MarketSpec[] = [
  stock('TSLA', 'Tesla', 'volatile'),
  stock('NVDA', 'Nvidia', 'bigTech'),
  stock('AAPL', 'Apple', 'bigTech'),
  stock('MSFT', 'Microsoft', 'bigTech'),
  stock('AMZN', 'Amazon', 'bigTech'),
  stock('GOOGL', 'Alphabet', 'bigTech'),
  stock('META', 'Meta', 'bigTech'),
  stock('AVGO', 'Broadcom', 'bigTech'),
  stock('NFLX', 'Netflix'),
  stock('AMD', 'AMD', 'volatile'),
  stock('PLTR', 'Palantir', 'volatile'),
  stock('COIN', 'Coinbase', 'volatile'),
  stock('MSTR', 'Strategy', 'volatile'),
  stock('HOOD', 'Robinhood', 'volatile'),
  stock('UBER', 'Uber'),
  stock('JPM', 'JPMorgan Chase'),
  stock('V', 'Visa'),
  stock('WMT', 'Walmart'),
  stock('KO', 'Coca-Cola'),
  stock('DIS', 'Disney'),
  { code: 'mSPY', ticker: 'SPY', name: 'S&P 500 ETF', kind: 'etf', profile: 'indexEtf', yahoo: 'SPY' },
  { code: 'mQQQ', ticker: 'QQQ', name: 'Nasdaq-100 ETF', kind: 'etf', profile: 'indexEtf', yahoo: 'QQQ' },
  { code: 'mIWM', ticker: 'IWM', name: 'Russell 2000 ETF', kind: 'etf', profile: 'indexEtf', yahoo: 'IWM' },
  { code: 'mTLT', ticker: 'TLT', name: '20+ Year Treasury ETF', kind: 'etf', profile: 'bondEtf', yahoo: 'TLT' },
  { code: 'mGOLD', ticker: 'XAU', name: 'Gold', kind: 'metal', profile: 'gold', yahoo: 'GC=F', priceNote: 'per troy ounce, COMEX front-month future' },
  { code: 'mSILVER', ticker: 'XAG', name: 'Silver', kind: 'metal', profile: 'metal', yahoo: 'SI=F', priceNote: 'per troy ounce, COMEX future' },
  { code: 'mPLAT', ticker: 'XPT', name: 'Platinum', kind: 'metal', profile: 'metal', yahoo: 'PL=F', priceNote: 'per troy ounce, NYMEX future' },
  { code: 'mPALL', ticker: 'XPD', name: 'Palladium', kind: 'metal', profile: 'metal', yahoo: 'PA=F', priceNote: 'per troy ounce, NYMEX future' },
  { code: 'mCOPPER', ticker: 'HG', name: 'Copper', kind: 'commodity', profile: 'energy', yahoo: 'HG=F', priceNote: 'per pound, COMEX future' },
  { code: 'mOIL', ticker: 'WTI', name: 'Crude oil (WTI)', kind: 'commodity', profile: 'energy', yahoo: 'CL=F', priceNote: 'per barrel, NYMEX future' },
];

/** The USDC reserve every pool lends out. Same settings as the T-bill pool. */
export const MARKET_USDC_RESERVE = (): ReserveConfigV2 =>
  new ReserveConfigV2(0, TOKEN_DECIMALS, 0, 950_0000, 800_0000, 950_0000, 20_0000, 40_0000, 200_0000, 1_000_0000, 100, (1n << 127n) - 1n, true);

/** The collateral reserve for a market: collateral only (l_factor 0). */
export const marketCollateralReserve = (p: RiskProfile, supplyCapTokens: bigint): ReserveConfigV2 =>
  new ReserveConfigV2(1, TOKEN_DECIMALS, Math.round(p.cFactor * 1e7), 0, 500_0000, 600_0000, 1_000, 1_000, 1_000, 1_000, 0, supplyCapTokens * ONE_TOKEN, true);

/** Oracle params for a market feed. Market prices do not accrue. */
export const marketNavParams = (p: RiskProfile, publisher: string) => ({
  publisher,
  max_jump_bps: p.maxJumpBps,
  max_apy_bps: 0,
  grace_secs: p.graceHours * 3600,
  stale_haircut_bps_per_day: p.haircutBpsPerDay,
  max_carry_secs: 4 * 86_400,
});

/** A market as recorded in deployments/testnet.json, for the app and the relayer. */
export interface DeployedMarket {
  code: string;
  ticker: string;
  name: string;
  kind: MarketKind;
  profile: string;
  riskLabel: string;
  cFactor: number;
  yahoo?: string;
  priceNote?: string;
  token: string;
  pool?: string;
  /** Amount the faucet mints per claim, in whole tokens. */
  drip?: number;
  tx: Record<string, string>;
}
