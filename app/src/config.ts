import deployment from '../../deployments/testnet.json';
import { Networks } from '@stellar/stellar-sdk';

export const D = deployment;
export const RPC_URL = deployment.rpcUrl;
export const HORIZON_URL = 'https://horizon-testnet.stellar.org';
export const PASSPHRASE = Networks.TESTNET;
export const NETWORK = { rpc: RPC_URL, passphrase: PASSPHRASE };

export const TOKEN_DECIMALS = 7;
export const PRICE_DECIMALS = 14;
export const FUND_CODE = deployment.tokens.fundCode;

export const explorer = {
  contract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
  account: (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`,
  tx: (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
};
