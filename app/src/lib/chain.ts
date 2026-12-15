import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { D, HORIZON_URL, PASSPHRASE, RPC_URL } from '../config';
import type { Wallet } from './wallet';

export const server = new rpc.Server(RPC_URL);
export const horizon = new Horizon.Server(HORIZON_URL);

export const FUND_ASSET = new Asset(D.tokens.fundCode, D.tokens.issuer);
export const USDC_ASSET = new Asset('USDC', D.accounts.admin);

export const addr = (a: string) => new Address(a).toScVal();

/** Read-only contract call via simulation. */
export async function view<T>(contractId: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
    fee: BASE_FEE,
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result!.retval) as T;
}

/** Build, simulate (for contract calls), sign with the wallet, submit and wait. Returns the tx hash. */
export async function submit(wallet: Wallet, ops: (xdr.Operation | string)[]): Promise<string> {
  const account = await server.getAccount(wallet.address);
  const builder = new TransactionBuilder(account, {
    fee: (Number(BASE_FEE) * 100).toString(),
    networkPassphrase: PASSPHRASE,
  }).setTimeout(120);
  for (const op of ops) builder.addOperation(typeof op === 'string' ? xdr.Operation.fromXDR(op, 'base64') : op);
  let tx = builder.build();
  const soroban = ops.some((op) => typeof op === 'string' || Operation.fromXDRObject(op).type === 'invokeHostFunction');
  if (soroban) {
    try {
      tx = await server.prepareTransaction(tx);
    } catch (e: any) {
      throw new Error(friendlyError(e?.message ?? String(e)));
    }
  }
  const signed = await wallet.sign(tx.toXDR());
  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signed, PASSPHRASE));
  if (sent.status === 'ERROR') throw new Error('The network rejected the transaction.');
  const res = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (res.status !== 'SUCCESS') throw new Error(`Transaction failed (${res.status}).`);
  return sent.hash;
}

/** Turn common Blend and token errors into plain words. */
function friendlyError(msg: string): string {
  // Codes from blend-contracts-v2/pool/src/errors.rs
  const blend: Record<string, string> = {
    '1205': 'Not enough collateral: this would push your health below 1.',
    '1206': 'The pool is not active right now.',
    '1207': 'The pool does not have enough USDC left to lend.',
    '1210': 'The price feed is too old, so the pool is blocking this action.',
    '1220': 'The pool has reached its deposit cap for this asset.',
  };
  // Blend unwraps the oracle price; a missing price (feed expired or paused) traps the contract.
  if (msg.includes('UnreachableCodeReached')) {
    return 'The NAV feed is expired or paused, so the pool is blocking actions that need a price.';
  }
  for (const [code, text] of Object.entries(blend)) if (msg.includes(`Error(Contract, #${code})`)) return text;
  if (msg.includes('trustline entry is missing')) return 'Your wallet is missing a trustline for this token.';
  if (msg.includes('not authorized')) return 'Your wallet is not on the fund issuer allowlist yet.';
  if (msg.includes('resulting balance is not within the allowed range')) return 'Not enough balance for this amount.';
  return msg.length > 220 ? msg.slice(0, 220) + '…' : msg;
}

export interface Balances {
  exists: boolean;
  xlm: number;
  fund?: { balance: number; authorized: boolean };
  usdc?: { balance: number };
}

export async function loadBalances(address: string): Promise<Balances> {
  try {
    const acc = await horizon.loadAccount(address);
    const out: Balances = { exists: true, xlm: 0 };
    for (const b of acc.balances as any[]) {
      if (b.asset_type === 'native') out.xlm = Number(b.balance);
      else if (b.asset_code === FUND_ASSET.code && b.asset_issuer === FUND_ASSET.issuer)
        out.fund = { balance: Number(b.balance), authorized: !!b.is_authorized };
      else if (b.asset_code === USDC_ASSET.code && b.asset_issuer === USDC_ASSET.issuer) out.usdc = { balance: Number(b.balance) };
    }
    return out;
  } catch (e: any) {
    if (e?.response?.status === 404) return { exists: false, xlm: 0 };
    throw e;
  }
}

export const toUnits = (amount: number, decimals = 7) => BigInt(Math.round(amount * 10 ** decimals));
export const i128 = (v: bigint) => nativeToScVal(v, { type: 'i128' });
