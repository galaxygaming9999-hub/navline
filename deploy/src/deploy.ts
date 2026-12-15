// Deploys a complete Navline environment to Stellar testnet:
// test tokens, a private Blend v2 instance (official Blend code), the NAV oracle,
// an isolated lending pool, seed liquidity and one demo loan.
//
// Usage: npm run deploy            (from the repo root)

import {
  Address,
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  Keypair,
  Operation,
  StrKey,
  hash,
  nativeToScVal,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import {
  BackstopContractV2,
  EmitterContract,
  PoolContractV2,
  PoolFactoryContractV2,
  RequestType,
} from '@blend-capital/blend-sdk';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEPLOYMENT_FILE,
  PASSPHRASE,
  ROOT,
  RPC_URL,
  SECRETS_FILE,
  addr,
  fund,
  invoke,
  send,
  upload,
  view,
  writeJson,
} from './chain.js';
import {
  BLEND_WASM,
  COMET_FACTORY,
  Deployment,
  FUND_APY_BPS,
  FUND_CODE,
  FUND_RESERVE,
  NAV_PARAMS,
  ONE_TOKEN,
  ONE_USD,
  POOL,
  SEED,
  START_NAV,
  Secrets,
  USDC_RESERVE,
} from './config.js';
import { navParamsScVal } from './scval.js';

const i128 = (v: bigint) => nativeToScVal(v, { type: 'i128' });
const u32 = (v: number) => nativeToScVal(v, { type: 'u32' });
const u64 = (v: number | bigint) => nativeToScVal(v, { type: 'u64' });

/** The address a contract will get when `deployer` creates it with `salt`. */
function contractIdFor(deployer: string, salt: Buffer): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(PASSPHRASE)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

const returnedAddress = (rv?: xdr.ScVal): string => Address.fromScVal(rv!).toString();

async function main() {
  const tx: Record<string, string> = {};
  const keys = {
    admin: Keypair.random(),
    issuer: Keypair.random(),
    lender: Keypair.random(),
    borrower: Keypair.random(),
    keeper: Keypair.random(),
  };
  const { admin, issuer, lender, borrower, keeper } = keys;
  // Save secrets first so a failed run can still be inspected. This file is git-ignored.
  writeJson(SECRETS_FILE, Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.secret()])) as Secrets);

  console.log('1/9 Funding accounts with friendbot');
  await Promise.all(Object.values(keys).map((k) => fund(k.publicKey())));

  console.log('2/9 Issuing test tokens');
  // Real fund tokens are permissioned: holders must be allowlisted and the issuer can claw back.
  tx.issuerFlags = (
    await send(
      issuer,
      [Operation.setOptions({ setFlags: (AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag) as any })],
      'fund issuer: require auth + clawback',
    )
  ).hash;
  const USDC = new Asset('USDC', admin.publicKey());
  const BLND = new Asset('BLND', admin.publicKey());
  const FUND = new Asset(FUND_CODE, issuer.publicKey());
  for (const [asset, owner] of [
    [USDC, admin],
    [BLND, admin],
    [FUND, issuer],
  ] as const) {
    await send(owner, [Operation.createStellarAssetContract({ asset })], `deploy ${asset.code} token contract`);
  }
  const usdc = USDC.contractId(PASSPHRASE);
  const blnd = BLND.contractId(PASSPHRASE);
  const fundToken = FUND.contractId(PASSPHRASE);

  console.log('3/9 Opening and allowlisting holder trustlines');
  await send(lender, [Operation.changeTrust({ asset: USDC })], 'lender trusts USDC');
  for (const k of [borrower, keeper]) {
    await send(k, [Operation.changeTrust({ asset: USDC }), Operation.changeTrust({ asset: FUND })], 'holder trusts USDC + fund');
  }
  tx.allowlist = (
    await send(
      issuer,
      [borrower, keeper].map((k) =>
        Operation.setTrustLineFlags({ trustor: k.publicKey(), asset: FUND, flags: { authorized: true } }),
      ),
      'issuer allowlists borrower + keeper',
    )
  ).hash;

  console.log('4/9 Creating the BLND:USDC backstop LP (comet)');
  const cometRes = await send(
    admin,
    [
      invoke(
        COMET_FACTORY,
        'new_c_pool',
        nativeToScVal(randomBytes(32)),
        addr(admin.publicKey()),
        nativeToScVal([addr(blnd), addr(usdc)]),
        nativeToScVal([i128(8_000_000n), i128(2_000_000n)]),
        nativeToScVal([i128(1_000n * ONE_TOKEN), i128(25n * ONE_TOKEN)]),
        i128(30_000n),
      ),
    ],
    'create comet pool',
  );
  const comet = returnedAddress(cometRes.returnValue);

  console.log('5/9 Deploying Blend v2 (factory, backstop, emitter) from the official testnet code');
  const backstopSalt = randomBytes(32);
  const backstopAddr = contractIdFor(admin.publicKey(), backstopSalt);
  const emitterRes = await send(
    admin,
    [
      Operation.createCustomContract({
        address: new Address(admin.publicKey()),
        wasmHash: Buffer.from(BLEND_WASM.emitter, 'hex'),
        salt: randomBytes(32),
      }),
    ],
    'deploy emitter',
  );
  const emitter = returnedAddress(emitterRes.returnValue);
  await send(
    admin,
    [new EmitterContract(emitter).initialize({ blnd_token: blnd, backstop: backstopAddr, backstop_token: comet })],
    'initialize emitter',
  );
  const factoryRes = await send(
    admin,
    [
      PoolFactoryContractV2.deploy(
        admin.publicKey(),
        BLEND_WASM.poolFactory,
        { backstop: backstopAddr, blnd_id: blnd, pool_hash: Buffer.from(BLEND_WASM.lendingPool, 'hex') },
        randomBytes(32),
      ),
    ],
    'deploy pool factory',
  );
  const poolFactory = returnedAddress(factoryRes.returnValue);
  const backstopRes = await send(
    admin,
    [
      BackstopContractV2.deploy(
        admin.publicKey(),
        BLEND_WASM.backstop,
        {
          backstop_token: comet,
          emitter,
          usdc_token: usdc,
          blnd_token: blnd,
          pool_factory: poolFactory,
          drop_list: [],
        },
        backstopSalt,
      ),
    ],
    'deploy backstop',
  );
  const backstop = returnedAddress(backstopRes.returnValue);
  if (backstop !== backstopAddr) throw new Error(`backstop address mismatch: ${backstop} != ${backstopAddr}`);

  console.log('6/9 Deploying the NAV oracle');
  // A fresh local build if there is one, otherwise the wasm that is deployed on testnet today.
  const built = resolve(ROOT, 'wasm', 'nav_oracle.wasm');
  const wasm = readFileSync(existsSync(built) ? built : resolve(ROOT, 'deployments', 'nav_oracle.wasm'));
  const uploadRes = await send(admin, [upload(wasm)], 'upload nav-oracle wasm');
  const navOracleWasm = Buffer.from(scValToNative(uploadRes.returnValue!) as Uint8Array).toString('hex');
  const oracleRes = await send(
    admin,
    [
      Operation.createCustomContract({
        address: new Address(admin.publicKey()),
        wasmHash: Buffer.from(navOracleWasm, 'hex'),
        salt: randomBytes(32),
        constructorArgs: [addr(admin.publicKey())],
      }),
    ],
    'deploy nav-oracle',
  );
  const navOracle = returnedAddress(oracleRes.returnValue);
  await send(admin, [invoke(navOracle, 'set_fixed_feed', addr(usdc), i128(ONE_USD))], 'oracle: USDC fixed at 1.00');
  await send(
    admin,
    [invoke(navOracle, 'set_nav_feed', addr(fundToken), navParamsScVal({ ...NAV_PARAMS, publisher: issuer.publicKey() }))],
    'oracle: fund NAV feed',
  );
  const navTime = Math.floor(Date.now() / 1000) - 30;
  tx.firstNav = (
    await send(
      issuer,
      [invoke(navOracle, 'publish', addr(fundToken), i128(START_NAV), u32(FUND_APY_BPS), u64(navTime))],
      'issuer publishes first NAV',
    )
  ).hash;

  console.log('7/9 Creating the lending pool');
  const poolRes = await send(
    admin,
    [
      new PoolFactoryContractV2(poolFactory).deployPool({
        admin: admin.publicKey(),
        name: POOL.name,
        salt: randomBytes(32),
        oracle: navOracle,
        min_collateral: POOL.minCollateral,
        backstop_take_rate: POOL.backstopTakeRate,
        max_positions: POOL.maxPositions,
      }),
    ],
    'deploy pool',
  );
  const pool = returnedAddress(poolRes.returnValue);
  const poolC = new PoolContractV2(pool);
  for (const [asset, metadata, name] of [
    [usdc, USDC_RESERVE, 'USDC'],
    [fundToken, FUND_RESERVE, FUND_CODE],
  ] as const) {
    await send(admin, [poolC.queueSetReserve({ asset, metadata })], `queue ${name} reserve`);
    await send(admin, [poolC.setReserve(asset)], `set ${name} reserve`);
  }
  // The pool must be allowlisted by the fund issuer to hold shares.
  tx.allowlistPool = (
    await send(issuer, [invoke(fundToken, 'set_authorized', addr(pool), nativeToScVal(true))], 'issuer allowlists pool')
  ).hash;

  console.log('8/9 Funding the backstop and activating the pool');
  const lpSupply = await view<bigint>(comet, 'get_total_supply');
  const lpOut = lpSupply * 600n; // ~600k BLND + 15k USDC of backstop, well above Blend's threshold
  await send(
    admin,
    [
      invoke(
        comet,
        'join_pool',
        i128(lpOut),
        nativeToScVal([i128(1_000_000n * ONE_TOKEN), i128(100_000n * ONE_TOKEN)]),
        addr(admin.publicKey()),
      ),
    ],
    'mint backstop LP',
  );
  tx.backstopDeposit = (
    await send(
      admin,
      [new BackstopContractV2(backstop).deposit({ from: admin.publicKey(), pool_address: pool, amount: lpOut })],
      'deposit backstop',
    )
  ).hash;
  tx.activatePool = (await send(admin, [poolC.setStatus(0)], 'activate pool')).hash;

  console.log('9/9 Seeding liquidity and a demo loan');
  await send(
    admin,
    [Operation.payment({ destination: lender.publicKey(), asset: USDC, amount: (SEED.lenderUsdc / ONE_TOKEN).toString() })],
    'mint USDC to lender',
  );
  await send(
    issuer,
    [Operation.payment({ destination: borrower.publicKey(), asset: FUND, amount: (SEED.borrowerShares / ONE_TOKEN).toString() })],
    `issue ${FUND_CODE} shares to borrower`,
  );
  tx.lenderSupply = (
    await send(
      lender,
      [
        poolC.submit({
          from: lender.publicKey(),
          spender: lender.publicKey(),
          to: lender.publicKey(),
          requests: [{ request_type: RequestType.Supply, address: usdc, amount: SEED.lenderUsdc }],
        }),
      ],
      'lender supplies USDC',
    )
  ).hash;
  tx.demoBorrow = (
    await send(
      borrower,
      [
        poolC.submit({
          from: borrower.publicKey(),
          spender: borrower.publicKey(),
          to: borrower.publicKey(),
          requests: [
            { request_type: RequestType.SupplyCollateral, address: fundToken, amount: SEED.demoCollateral },
            { request_type: RequestType.Borrow, address: usdc, amount: SEED.demoBorrow },
          ],
        }),
      ],
      'borrower posts shares and borrows USDC',
    )
  ).hash;

  const deployment: Deployment = {
    network: 'testnet',
    deployedAt: new Date().toISOString(),
    rpcUrl: RPC_URL,
    accounts: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.publicKey()])) as Deployment['accounts'],
    tokens: { usdc, blnd, fund: fundToken, fundCode: FUND_CODE, issuer: issuer.publicKey() },
    contracts: { navOracle, navOracleWasm, comet, emitter, backstop, poolFactory, pool },
    transactions: tx,
  };
  writeJson(DEPLOYMENT_FILE, deployment);
  console.log(`\nDone. Wrote ${DEPLOYMENT_FILE}`);
  console.log(`Pool:   https://stellar.expert/explorer/testnet/contract/${pool}`);
  console.log(`Oracle: https://stellar.expert/explorer/testnet/contract/${navOracle}`);
}

main().catch((e) => {
  console.error('\nDeploy failed:', e.message ?? e);
  process.exit(1);
});
