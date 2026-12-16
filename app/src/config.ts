import deployment from '../../deployments/testnet.json';
import { Asset, Networks } from '@stellar/stellar-sdk';

export const D = deployment as unknown as Omit<typeof deployment, 'markets'> & {
  contracts: typeof deployment.contracts & { faucet?: string };
  accounts: typeof deployment.accounts & { assetIssuer?: string };
  markets?: Market[];
};
export const RPC_URL = deployment.rpcUrl;
export const HORIZON_URL = 'https://horizon-testnet.stellar.org';
export const PASSPHRASE = Networks.TESTNET;
export const NETWORK = { rpc: RPC_URL, passphrase: PASSPHRASE };
export const FAUCET = D.contracts.faucet;

export type MarketKind = 'fund' | 'stock' | 'etf' | 'metal' | 'commodity';

export interface Market {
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
  drip?: number;
  tx: Record<string, string>;
}

/** Markets with a live pool, the T-bill fund first. */
export const MARKETS: Market[] = (D.markets ?? []).filter((m) => m.pool);

export const USDC_ASSET = new Asset('USDC', D.accounts.admin);
export const USDC_DRIP = 1_000;

/** The classic Stellar asset behind a market's token. */
export const assetOf = (m: Market) =>
  new Asset(m.code, m.kind === 'fund' ? D.tokens.issuer : D.accounts.assetIssuer!);

export const KIND_LABEL: Record<MarketKind, string> = {
  fund: 'T-bill fund',
  stock: 'Stock',
  etf: 'ETF',
  metal: 'Metal',
  commodity: 'Commodity',
};

export const explorer = {
  contract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
  account: (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`,
  tx: (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
};
