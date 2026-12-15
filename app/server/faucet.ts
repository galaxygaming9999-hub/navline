// Test-share faucet for local runs. Stands in for the fund issuer's onboarding desk:
// allowlists a wallet's fund trustline and sends it shares, plus a little USDC for interest.
// It only works where `npm run deploy` has written .secrets/testnet.json.

import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Connect } from 'vite';

const ROOT = resolve(__dirname, '..', '..');
const SECRETS = resolve(ROOT, '.secrets', 'testnet.json');
const DEPLOYMENT = resolve(ROOT, 'deployments', 'testnet.json');
const SHARES = '5000';
const USDC_FOR_INTEREST = '100';

const horizon = new Horizon.Server('https://horizon-testnet.stellar.org');
const served = new Set<string>();

interface Keys {
  admin: Keypair;
  issuer: Keypair;
  fund: Asset;
  usdc: Asset;
}

function loadKeys(): Keys | undefined {
  if (!existsSync(SECRETS) || !existsSync(DEPLOYMENT)) return undefined;
  const s = JSON.parse(readFileSync(SECRETS, 'utf8'));
  const d = JSON.parse(readFileSync(DEPLOYMENT, 'utf8'));
  const admin = Keypair.fromSecret(s.admin);
  const issuer = Keypair.fromSecret(s.issuer);
  // Only serve the deployment these keys belong to.
  if (issuer.publicKey() !== d.tokens.issuer) return undefined;
  return {
    admin,
    issuer,
    fund: new Asset(d.tokens.fundCode, issuer.publicKey()),
    usdc: new Asset('USDC', admin.publicKey()),
  };
}

async function submit(source: Keypair, ops: ReturnType<typeof Operation.payment>[]): Promise<string> {
  const account = await horizon.loadAccount(source.publicKey());
  const builder = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).setTimeout(60);
  ops.forEach((op) => builder.addOperation(op));
  const tx = builder.build();
  tx.sign(source);
  const res = await horizon.submitTransaction(tx);
  return res.hash;
}

async function serve(address: string, keys: Keys): Promise<{ hashes: string[] }> {
  const account = await horizon.loadAccount(address);
  const has = (a: Asset) =>
    account.balances.some(
      (b) => 'asset_code' in b && b.asset_code === a.code && 'asset_issuer' in b && b.asset_issuer === a.issuer,
    );
  if (!has(keys.fund) || !has(keys.usdc)) {
    throw new Error('Add the USDC and fund-share trustlines first.');
  }
  const hashes = [
    await submit(keys.issuer, [
      Operation.setTrustLineFlags({ trustor: address, asset: keys.fund, flags: { authorized: true } }) as any,
      Operation.payment({ destination: address, asset: keys.fund, amount: SHARES }),
    ]),
    await submit(keys.admin, [Operation.payment({ destination: address, asset: keys.usdc, amount: USDC_FOR_INTEREST })]),
  ];
  return { hashes };
}

const json = (res: any, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

export function faucetMiddleware(): Connect.NextHandleFunction {
  return async (req, res, next) => {
    if (!req.url?.startsWith('/api/faucet')) return next();
    const keys = loadKeys();
    if (req.method === 'GET') return json(res, 200, { enabled: !!keys, shares: SHARES });
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
    if (!keys) return json(res, 503, { error: 'Faucet is off: run `npm run deploy` to create your own environment.' });

    let body = '';
    for await (const chunk of req) body += chunk;
    const address = (() => {
      try {
        return String(JSON.parse(body).address ?? '');
      } catch {
        return '';
      }
    })();
    if (!StrKey.isValidEd25519PublicKey(address)) return json(res, 400, { error: 'Not a Stellar account address.' });
    if (served.has(address)) return json(res, 429, { error: 'This wallet already got test shares.' });

    try {
      const out = await serve(address, keys);
      served.add(address);
      json(res, 200, out);
    } catch (e: any) {
      const detail = e?.response?.data?.extras?.result_codes;
      json(res, 400, { error: e?.message ?? 'Faucet failed', detail });
    }
  };
}
