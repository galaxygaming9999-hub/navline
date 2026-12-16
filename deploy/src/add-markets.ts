// Adds the stock, ETF and commodity markets to an existing Navline deployment, and the
// on-chain test-token faucet.
//
//   - upgrades the oracle in place (same address) to the build in wasm/ or deployments/
//   - issues one mock token per market and gives each its own isolated Blend pool
//   - publishes a first real price for every market
//   - seeds each pool with USDC and a demo loan
//   - deploys the faucet and makes it the admin of USDC, NVTB and every mock token
//
// Every step is recorded in deployments/testnet.json as it lands, so re-running after a
// failure continues where it stopped. Usage: npm run add-markets (after npm run deploy).

import { Asset, Address, Keypair, Operation, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { BackstopContractV2, PoolContractV2, PoolFactoryContractV2, RequestType } from '@blend-capital/blend-sdk';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEPLOYMENT_FILE, PASSPHRASE, ROOT, SECRETS_FILE, addr, fund, invoke, readJson, send, upload, view, writeJson } from './chain.js';
import { Deployment, FAUCET_COOLDOWN_LEDGERS, FUND_CODE, ONE_TOKEN, POOL, Secrets } from './config.js';
import {
  DeployedMarket,
  MARKETS,
  MARKET_USDC_RESERVE,
  MarketSpec,
  PROFILES,
  marketCollateralReserve,
  marketNavParams,
} from './markets.js';
import { fetchQuotes, toOracle } from './prices.js';
import { navParamsScVal, printsScVal } from './scval.js';

const i128 = (v: bigint) => nativeToScVal(v, { type: 'i128' });
const u32 = (v: number) => nativeToScVal(v, { type: 'u32' });
const returnedAddress = (rv?: xdr.ScVal): string => Address.fromScVal(rv!).toString();
const tokens = (n: number | bigint) => BigInt(Math.round(Number(n))) * ONE_TOKEN;
const PRINTS_PER_TX = 8;

const d = readJson<Deployment>(DEPLOYMENT_FILE);
const secrets = readJson<Secrets>(SECRETS_FILE);
const save = () => writeJson(DEPLOYMENT_FILE, d);

/** Run `fn` once: its result is stored under `key` in `store` and skipped on later runs. */
async function once(store: Record<string, string>, key: string, fn: () => Promise<string>): Promise<string> {
  if (store[key]) return store[key];
  store[key] = await fn();
  save();
  return store[key];
}

const wasmFile = (name: string) => {
  const built = resolve(ROOT, 'wasm', name);
  return existsSync(built) ? built : resolve(ROOT, 'deployments', name);
};
const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

/** About $10k of an asset, rounded to a friendly number. */
function dripFor(price: number): number {
  const raw = 10_000 / price;
  if (raw >= 100) return Math.round(raw / 10) * 10;
  if (raw >= 10) return Math.round(raw);
  return Math.max(1, Math.round(raw));
}

async function main() {
  if (!d.contracts.pool) throw new Error('Run npm run deploy first.');
  const admin = Keypair.fromSecret(secrets.admin);
  const issuer = Keypair.fromSecret(secrets.issuer);
  const lender = Keypair.fromSecret(secrets.lender);
  const borrower = Keypair.fromSecret(secrets.borrower);
  const tx = d.transactions;
  const USDC = new Asset('USDC', admin.publicKey());
  const usdc = d.tokens.usdc;

  // The mock-asset issuer has no auth flags: anyone may hold the tokens.
  if (!secrets.assetIssuer) {
    secrets.assetIssuer = Keypair.random().secret();
    writeJson(SECRETS_FILE, secrets);
  }
  const assetIssuer = Keypair.fromSecret(secrets.assetIssuer);
  d.accounts.assetIssuer = assetIssuer.publicKey();
  save();

  console.log('1/9 Upgrading the oracle in place');
  const oracleWasm = readFileSync(wasmFile('nav_oracle.wasm'));
  const oracleHash = sha256(oracleWasm);
  if (d.contracts.navOracleWasm !== oracleHash) {
    await send(admin, [upload(oracleWasm)], 'upload new nav-oracle wasm');
    tx.oracleUpgrade = (
      await send(admin, [invoke(d.contracts.navOracle, 'upgrade', nativeToScVal(Buffer.from(oracleHash, 'hex')))], 'upgrade oracle')
    ).hash;
    d.contracts.navOracleWasm = oracleHash;
    save();
  }
  copyFileSync(wasmFile('nav_oracle.wasm'), resolve(ROOT, 'deployments', 'nav_oracle.wasm'));

  console.log('2/9 Fetching reference prices');
  const { quotes, failed } = await fetchQuotes(MARKETS.map((m) => m.yahoo));
  if (failed.length) throw new Error(`No price for: ${failed.join(', ')}`);

  // The T-bill fund is market #1, on the pool from the original deploy.
  if (!d.markets) {
    d.markets = [
      {
        code: FUND_CODE,
        ticker: 'NVTB',
        name: 'Navline T-Bill Fund',
        kind: 'fund',
        profile: 'fund',
        riskLabel: 'Tokenized T-bill fund',
        cFactor: 0.85,
        priceNote: 'NAV per share, published daily by the issuer',
        token: d.tokens.fund,
        pool: d.contracts.pool,
        drip: 5_000,
        tx: { demoBorrow: tx.demoBorrow },
      },
    ];
  }
  const byCode = new Map(d.markets.map((m) => [m.code, m]));
  const deployed: { spec: MarketSpec; m: DeployedMarket; price: number }[] = [];
  for (const spec of MARKETS) {
    const p = PROFILES[spec.profile];
    let m = byCode.get(spec.code);
    if (!m) {
      m = {
        code: spec.code,
        ticker: spec.ticker,
        name: spec.name,
        kind: spec.kind,
        profile: spec.profile,
        riskLabel: p.label,
        cFactor: p.cFactor,
        yahoo: spec.yahoo,
        priceNote: spec.priceNote,
        token: new Asset(spec.code, assetIssuer.publicKey()).contractId(PASSPHRASE),
        drip: dripFor(quotes.get(spec.yahoo)!.price),
        tx: {},
      };
      d.markets.push(m);
      byCode.set(m.code, m);
    }
    deployed.push({ spec, m, price: quotes.get(spec.yahoo)!.price });
  }
  save();

  console.log(`3/9 Issuing ${deployed.length} mock tokens`);
  await once(tx, 'assetIssuerFunded', async () => {
    await fund(assetIssuer.publicKey());
    return 'friendbot';
  });
  for (const { m } of deployed) {
    await once(m.tx, 'token', async () =>
      (
        await send(
          assetIssuer,
          [Operation.createStellarAssetContract({ asset: new Asset(m.code, assetIssuer.publicKey()) })],
          `deploy ${m.code} token contract`,
        )
      ).hash,
    );
  }
  await once(tx, 'borrowerTrustsMarkets', async () =>
    (
      await send(
        borrower,
        deployed.map(({ m }) => Operation.changeTrust({ asset: new Asset(m.code, assetIssuer.publicKey()) })),
        'demo borrower trusts every mock token',
      )
    ).hash,
  );

  console.log('4/9 Adding oracle feeds and first prices');
  for (const { spec, m } of deployed) {
    await once(m.tx, 'feed', async () =>
      (
        await send(
          admin,
          [invoke(d.contracts.navOracle, 'set_nav_feed', addr(m.token), navParamsScVal(marketNavParams(PROFILES[spec.profile], issuer.publicKey())))],
          `oracle: ${m.code} feed`,
        )
      ).hash,
    );
  }
  const unpriced = [];
  for (const x of deployed) {
    if (!x.m.tx.firstPrice) unpriced.push(x);
  }
  for (let i = 0; i < unpriced.length; i += PRINTS_PER_TX) {
    const chunk = unpriced.slice(i, i + PRINTS_PER_TX);
    const now = Math.floor(Date.now() / 1000);
    const prints = chunk.map(({ spec, m }) => {
      const q = quotes.get(spec.yahoo)!;
      return { asset: m.token, nav: toOracle(q.price), apy_bps: 0, nav_time: Math.min(q.time, now - 5) };
    });
    const hash = (
      await send(issuer, [invoke(d.contracts.navOracle, 'publish_batch', addr(issuer.publicKey()), printsScVal(prints))], `publish first prices: ${chunk.map((c) => c.m.code).join(' ')}`)
    ).hash;
    chunk.forEach(({ m }) => (m.tx.firstPrice = hash));
    save();
  }

  console.log('5/9 Minting seed balances');
  const totalLend = deployed.reduce((s, { spec }) => s + PROFILES[spec.profile].lenderUsdc, 0);
  await once(tx, 'marketsLenderUsdc', async () =>
    (
      await send(
        admin,
        [Operation.payment({ destination: lender.publicKey(), asset: USDC, amount: totalLend.toString() })],
        `mint ${totalLend.toLocaleString()} USDC to lender`,
      )
    ).hash,
  );
  // Demo collateral: $20k-$80k of each asset, varied so pools show different utilization.
  const collateralTokens = (i: number, price: number) => Math.max(1, Math.round((20_000 + ((i * 37) % 7) * 10_000) / price));
  await once(tx, 'borrowerMarketTokens', async () =>
    (
      await send(
        assetIssuer,
        deployed.map(({ m, price }, i) =>
          Operation.payment({
            destination: borrower.publicKey(),
            asset: new Asset(m.code, assetIssuer.publicKey()),
            amount: collateralTokens(i, price).toString(),
          }),
        ),
        'issue demo collateral to borrower',
      )
    ).hash,
  );

  console.log('6/9 Minting backstop LP for every pool');
  // Each pool gets the same backstop as the T-bill pool, well above Blend's activation threshold.
  const lpPerPool = BigInt(tx.lpPerPool ?? 0) || (await view<bigint>(d.contracts.comet, 'get_total_supply')) * 600n / 601n;
  tx.lpPerPool = lpPerPool.toString();
  save();
  await once(tx, 'marketsBackstopLp', async () =>
    (
      await send(
        admin,
        [
          invoke(
            d.contracts.comet,
            'join_pool',
            i128(lpPerPool * BigInt(deployed.length)),
            nativeToScVal([i128(40_000_000n * ONE_TOKEN), i128(2_000_000n * ONE_TOKEN)]),
            addr(admin.publicKey()),
          ),
        ],
        'mint backstop LP for all market pools',
      )
    ).hash,
  );

  console.log(`7/9 Creating ${deployed.length} isolated pools`);
  const factory = new PoolFactoryContractV2(d.contracts.poolFactory);
  for (const [i, { spec, m, price }] of deployed.entries()) {
    const p = PROFILES[spec.profile];
    if (!m.pool) {
      const res = await send(
        admin,
        [
          factory.deployPool({
            admin: admin.publicKey(),
            name: `Navline ${spec.ticker}`,
            salt: randomBytes(32),
            oracle: d.contracts.navOracle,
            min_collateral: POOL.minCollateral,
            backstop_take_rate: POOL.backstopTakeRate,
            max_positions: POOL.maxPositions,
          }),
        ],
        `deploy ${m.code} pool`,
      );
      m.pool = returnedAddress(res.returnValue);
      m.tx.pool = res.hash;
      save();
    }
    const pool = new PoolContractV2(m.pool);
    // Supply cap: about $50M of the asset.
    const cap = BigInt(Math.max(1000, Math.round(50_000_000 / price)));
    for (const [key, asset, metadata] of [
      ['usdcReserve', usdc, MARKET_USDC_RESERVE()],
      ['assetReserve', m.token, marketCollateralReserve(p, cap)],
    ] as const) {
      await once(m.tx, `${key}Queued`, async () => (await send(admin, [pool.queueSetReserve({ asset, metadata })], `${m.code}: queue ${key}`)).hash);
      await once(m.tx, key, async () => (await send(admin, [pool.setReserve(asset)], `${m.code}: set ${key}`)).hash);
    }
    await once(m.tx, 'backstop', async () =>
      (
        await send(
          admin,
          [new BackstopContractV2(d.contracts.backstop).deposit({ from: admin.publicKey(), pool_address: m.pool!, amount: lpPerPool })],
          `${m.code}: backstop deposit`,
        )
      ).hash,
    );
    await once(m.tx, 'activate', async () => (await send(admin, [pool.setStatus(0)], `${m.code}: activate`)).hash);
    await once(m.tx, 'lenderSupply', async () =>
      (
        await send(
          lender,
          [
            pool.submit({
              from: lender.publicKey(),
              spender: lender.publicKey(),
              to: lender.publicKey(),
              requests: [{ request_type: RequestType.Supply, address: usdc, amount: tokens(p.lenderUsdc) }],
            }),
          ],
          `${m.code}: lender supplies ${p.lenderUsdc.toLocaleString()} USDC`,
        )
      ).hash,
    );
    await once(m.tx, 'demoBorrow', async () => {
      const coll = collateralTokens(i, price);
      // Borrow 30-70% of the limit, capped at 60% of the pool's USDC.
      const f = 0.3 + (((i * 53) % 9) / 8) * 0.4;
      const borrow = Math.floor(Math.min(coll * price * p.cFactor * 0.95 * f, p.lenderUsdc * 0.6));
      return (
        await send(
          borrower,
          [
            pool.submit({
              from: borrower.publicKey(),
              spender: borrower.publicKey(),
              to: borrower.publicKey(),
              requests: [
                { request_type: RequestType.SupplyCollateral, address: m.token, amount: tokens(coll) },
                { request_type: RequestType.Borrow, address: usdc, amount: tokens(borrow) },
              ],
            }),
          ],
          `${m.code}: demo loan, ${coll} ${m.code} -> ${borrow.toLocaleString()} USDC`,
        )
      ).hash;
    });
  }

  console.log('8/9 Deploying the faucet');
  const faucetWasm = readFileSync(wasmFile('faucet.wasm'));
  if (!d.contracts.faucet) {
    const up = await send(admin, [upload(faucetWasm)], 'upload faucet wasm');
    const hash = Buffer.from(scValToNative(up.returnValue!) as Uint8Array).toString('hex');
    const res = await send(
      admin,
      [
        Operation.createCustomContract({
          address: new Address(admin.publicKey()),
          wasmHash: Buffer.from(hash, 'hex'),
          salt: randomBytes(32),
          constructorArgs: [addr(admin.publicKey()), u32(FAUCET_COOLDOWN_LEDGERS)],
        }),
      ],
      'deploy faucet',
    );
    d.contracts.faucet = returnedAddress(res.returnValue);
    d.contracts.faucetWasm = hash;
    tx.faucet = res.hash;
    save();
  }
  copyFileSync(wasmFile('faucet.wasm'), resolve(ROOT, 'deployments', 'faucet.wasm'));
  const faucet = d.contracts.faucet;

  console.log('9/9 Handing token admin to the faucet');
  const handovers: { key: string; owner: Keypair; token: string; drip: number; label: string; store: Record<string, string> }[] = [
    { key: 'faucet', owner: admin, token: usdc, drip: 1_000, label: 'USDC', store: tx },
    ...d.markets.map((m) => ({
      key: 'faucet',
      owner: m.kind === 'fund' ? issuer : assetIssuer,
      token: m.token,
      drip: m.drip!,
      label: m.code,
      store: m.tx,
    })),
  ];
  for (const h of handovers) {
    const k = h.store === tx ? 'faucetUsdc' : h.key;
    await once(h.store, `${k}Drip`, async () =>
      (await send(admin, [invoke(faucet, 'set_drip', addr(h.token), i128(tokens(h.drip)))], `faucet drips ${h.drip} ${h.label}`)).hash,
    );
    await once(h.store, `${k}Admin`, async () =>
      (await send(h.owner, [invoke(h.token, 'set_admin', addr(faucet))], `${h.label} admin -> faucet`)).hash,
    );
  }

  d.deployedAt = new Date().toISOString();
  save();
  console.log(`\nDone: ${d.markets.length} markets. Wrote ${DEPLOYMENT_FILE}`);
}

main().catch((e) => {
  console.error('\nadd-markets failed:', e.message ?? e);
  console.error('Fix the cause and run it again: finished steps are skipped.');
  process.exit(1);
});
