// Two ways to sign: a real wallet through Stellar Wallets Kit, or a throwaway
// testnet key kept in this browser (so anyone can try the app without installing anything).

import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils';
import { Networks } from '@creit.tech/stellar-wallets-kit/types';
import { PASSPHRASE } from '../config';

export interface Wallet {
  kind: 'demo' | 'extension';
  address: string;
  sign(txXdr: string): Promise<string>;
}

const DEMO_KEY = 'navline.demoSecret';
let kitReady = false;

function initKit() {
  if (kitReady) return;
  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
  kitReady = true;
}

export async function connectExtension(): Promise<Wallet> {
  initKit();
  const { address } = await StellarWalletsKit.authModal();
  return {
    kind: 'extension',
    address,
    async sign(txXdr) {
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(txXdr, { networkPassphrase: PASSPHRASE, address });
      return signedTxXdr;
    },
  };
}

function demoFrom(kp: Keypair): Wallet {
  return {
    kind: 'demo',
    address: kp.publicKey(),
    async sign(txXdr) {
      const tx = TransactionBuilder.fromXDR(txXdr, PASSPHRASE);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

/** The demo wallet saved in this browser, if any. */
export function savedDemoWallet(): Wallet | undefined {
  const s = localStorage.getItem(DEMO_KEY);
  return s ? demoFrom(Keypair.fromSecret(s)) : undefined;
}

/** Create a new testnet-only key in this browser and fund it with friendbot. */
export async function createDemoWallet(): Promise<Wallet> {
  const kp = Keypair.random();
  const res = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error('Friendbot could not fund the demo wallet. Try again in a minute.');
  localStorage.setItem(DEMO_KEY, kp.secret());
  return demoFrom(kp);
}

export function forgetDemoWallet() {
  localStorage.removeItem(DEMO_KEY);
}

export async function disconnect(w: Wallet) {
  if (w.kind === 'extension') await StellarWalletsKit.disconnect().catch(() => {});
}
