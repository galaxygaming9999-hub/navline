// Small helpers for sending transactions to Stellar testnet from scripts.

import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RPC_URL = process.env.STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org';
export const PASSPHRASE = Networks.TESTNET;
export const server = new rpc.Server(RPC_URL);

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEPLOYMENT_FILE = resolve(ROOT, 'deployments', 'testnet.json');
export const SECRETS_FILE = resolve(ROOT, '.secrets', 'testnet.json');

export type Op = xdr.Operation | string;

export interface SendResult {
  hash: string;
  returnValue?: xdr.ScVal;
}

const toOp = (op: Op): xdr.Operation =>
  typeof op === 'string' ? xdr.Operation.fromXDR(op, 'base64') : op;

const SOROBAN_OPS = new Set(['invokeHostFunction', 'extendFootprintTtl', 'restoreFootprint']);
const isSoroban = (op: xdr.Operation): boolean => SOROBAN_OPS.has(Operation.fromXDRObject(op).type);

/**
 * Build, sign and submit one transaction, then wait for it to land.
 * A transaction may hold any number of classic operations, or exactly one Soroban operation.
 */
export async function send(source: Keypair, ops: Op[], label: string, extraSigners: Keypair[] = []): Promise<SendResult> {
  const operations = ops.map(toOp);
  const account = await server.getAccount(source.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: (Number(BASE_FEE) * 100).toString(),
    networkPassphrase: PASSPHRASE,
  }).setTimeout(120);
  operations.forEach((op) => builder.addOperation(op));
  let tx = builder.build();

  if (operations.some(isSoroban)) {
    try {
      tx = await server.prepareTransaction(tx);
    } catch (e) {
      throw new Error(`${label}: simulation failed: ${(e as Error).message ?? e}`);
    }
  }
  tx.sign(source, ...extraSigners);

  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') {
    throw new Error(`${label}: rejected: ${sent.errorResult?.toXDR('base64')}`);
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (result.status !== 'SUCCESS') {
    throw new Error(`${label}: failed (${result.status}) tx ${sent.hash}`);
  }
  console.log(`  ok  ${label}  ${sent.hash}`);
  return { hash: sent.hash, returnValue: (result as rpc.Api.GetSuccessfulTransactionResponse).returnValue };
}

/** Call a contract function. */
export function invoke(contractId: string, method: string, ...args: xdr.ScVal[]): xdr.Operation {
  return new Contract(contractId).call(method, ...args);
}

/** Simulate a read-only contract call and return its native result. */
export async function view<T = unknown>(contractId: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
  // Simulation does not need the source account to exist.
  const source = new Account(Keypair.random().publicKey(), '0');
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(invoke(contractId, method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  return scValToNative(sim.result!.retval) as T;
}

export const addr = (a: string): xdr.ScVal => new Address(a).toScVal();

export async function fund(publicKey: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok && res.status !== 400) throw new Error(`friendbot failed for ${publicKey}: ${res.status}`);
}

export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

export const exists = existsSync;

export function upload(wasm: Buffer): xdr.Operation {
  return Operation.uploadContractWasm({ wasm });
}
