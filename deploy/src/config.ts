// Everything a deployment produces, and the settings it is created with.

import { ReserveConfigV2 } from '@blend-capital/blend-sdk';
import type { DeployedMarket } from './markets.js';

/** Blend v2 contract code already uploaded to testnet by the Blend team (blend-utils testnet.contracts.json). */
export const BLEND_WASM = {
  poolFactory: '31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9',
  backstop: 'c1f4502a757e25c611f5a159bc1ab0eef64085adac6c68123dca66e87faffbc2',
  lendingPool: 'a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e',
  emitter: '438a5528cff17ede6fe515f095c43c5f15727af17d006971485e52462e7e7b89',
};

/** Blend's comet (weighted AMM) factory on testnet, used for the BLND:USDC backstop LP token. */
export const COMET_FACTORY = 'CDX2TKELFKHP2MWISDCXWWZ73CL7F57GHYRJAWJWNOTLNJNNM7XLT4JY';

export const FUND_CODE = 'NVTB'; // Navline Test T-Bill fund (mock)
export const TOKEN_DECIMALS = 7;
export const PRICE_DECIMALS = 14;
export const ONE_TOKEN = 10n ** BigInt(TOKEN_DECIMALS);
export const ONE_USD = 10n ** BigInt(PRICE_DECIMALS);

/** The mock fund's starting NAV and declared yield. */
export const START_NAV = 108_320_000_000_000n; // 1.0832 USD per share
export const FUND_APY_BPS = 420; // 4.20% a year

/** Oracle risk settings for the fund feed. See ORACLE.md. */
export const NAV_PARAMS = {
  max_jump_bps: 50,
  max_apy_bps: 1_000,
  grace_secs: 26 * 3600,
  stale_haircut_bps_per_day: 50,
  max_carry_secs: 4 * 86_400,
};

const I128_MAX = (1n << 127n) - 1n;

/** USDC: lent out, not used as collateral. */
export const USDC_RESERVE = new ReserveConfigV2(
  0, // index
  TOKEN_DECIMALS,
  0, // c_factor: not collateral
  950_0000, // l_factor
  800_0000, // target utilization 80%
  950_0000, // max utilization
  20_0000, // r_base 2%
  40_0000, // r_one 4%
  200_0000, // r_two 20%
  1_000_0000, // r_three 100%
  100, // reactivity
  I128_MAX,
  true,
);

/** Fund shares: collateral only. l_factor 0 turns off borrowing them. */
export const FUND_RESERVE = new ReserveConfigV2(
  1,
  TOKEN_DECIMALS,
  850_0000, // c_factor 85%
  0, // l_factor: not borrowable
  500_0000,
  600_0000,
  1_000,
  1_000,
  1_000,
  1_000,
  0,
  10_000_000n * ONE_TOKEN, // supply cap: 10M shares
  true,
);

export const POOL = {
  name: 'Navline T-Bill Credit',
  backstopTakeRate: 0.1e7,
  maxPositions: 4,
  minCollateral: 0n,
};

/** Seed amounts for the demo. */
export const SEED = {
  lenderUsdc: 250_000n * ONE_TOKEN,
  borrowerShares: 50_000n * ONE_TOKEN,
  demoCollateral: 10_000n * ONE_TOKEN,
  demoBorrow: 5_000n * ONE_TOKEN,
};

export interface Deployment {
  network: 'testnet';
  deployedAt: string;
  rpcUrl: string;
  accounts: Record<'admin' | 'issuer' | 'lender' | 'borrower' | 'keeper', string> & { assetIssuer?: string };
  tokens: { usdc: string; blnd: string; fund: string; fundCode: string; issuer: string };
  contracts: {
    navOracle: string;
    navOracleWasm: string;
    comet: string;
    emitter: string;
    backstop: string;
    poolFactory: string;
    pool: string;
    faucet?: string;
    faucetWasm?: string;
  };
  transactions: Record<string, string>;
  /** Every listed market, the T-bill fund first. Written by add-markets. */
  markets?: DeployedMarket[];
}

export type Secrets = Record<'admin' | 'issuer' | 'lender' | 'borrower' | 'keeper', string> & { assetIssuer?: string };

/** Ledgers between two faucet claims of the same token by one account (~1 hour). */
export const FAUCET_COOLDOWN_LEDGERS = 720;
