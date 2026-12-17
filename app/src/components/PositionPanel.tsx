import { useState } from 'react';
import { Contract, Operation, xdr } from '@stellar/stellar-sdk';
import { PoolContractV2, RequestType } from '@blend-capital/blend-sdk';
import { D, FAUCET, USDC_ASSET, USDC_DRIP, assetOf, explorer, type Market } from '../config';
import { addr, submit, toUnits } from '../lib/chain';
import { num, usd } from '../lib/format';
import type { MarketState, UserState } from '../lib/useMarket';
import type { Wallet } from '../lib/wallet';

type Action = 'deposit' | 'borrow' | 'repay' | 'withdraw';
type Run = (label: string, fn: () => Promise<string | void>, ok: string) => Promise<void>;

interface Props {
  m: Market;
  wallet: Wallet;
  user?: UserState;
  state: MarketState;
  onDone: () => Promise<void>;
  notify: (msg: string, hash?: string, kind?: 'ok' | 'err') => void;
}

const claimOp = (to: string, tokens: string[]) =>
  new Contract(FAUCET!).call('claim', addr(to), xdr.ScVal.scvVec(tokens.map(addr)));

export function PositionPanel({ m, wallet, user, state, onDone, notify }: Props) {
  const [busy, setBusy] = useState<string>();

  const run: Run = async (label, fn, okMsg) => {
    setBusy(label);
    try {
      const hash = await fn();
      notify(okMsg, hash || undefined);
      await onDone();
    } catch (e: any) {
      notify(e?.message ?? String(e), undefined, 'err');
    } finally {
      setBusy(undefined);
    }
  };

  if (!user) {
    return (
      <section className="panel position">
        <h2>Your position</h2>
        <p className="muted">Loading your wallet and position…</p>
      </section>
    );
  }

  const b = user.balances;
  const asset = assetOf(m);
  const steps = {
    funded: b.exists,
    trust: !!user.token && !!user.usdc,
    tokens: (user.token?.balance ?? 0) > 0 || user.collateral > 0,
  };
  const ready = steps.funded && steps.trust && steps.tokens;
  const claimTokens = () => {
    const list = [m.token, ...(user.canClaimUsdc ? [D.tokens.usdc] : [])];
    return run(
      'claim',
      () => submit(wallet, [claimOp(wallet.address, list)]),
      `Received ${num(m.drip ?? 0, 0)} ${m.code}${user.canClaimUsdc ? ` and ${num(USDC_DRIP, 0)} USDC` : ''}.`,
    );
  };

  return (
    <section className="panel position">
      <header className="panel-head">
        <h2>Your position</h2>
        <a className="muted" href={explorer.account(wallet.address)} target="_blank" rel="noreferrer">
          {wallet.kind === 'demo' ? 'Demo wallet' : 'Wallet'} on stellar.expert
        </a>
      </header>

      {!ready && (
        <ol className="steps">
          <Step done={steps.funded} title="Fund the account with test XLM">
            <button
              disabled={!!busy}
              onClick={() =>
                run(
                  'fund',
                  async () => {
                    const r = await fetch(`https://friendbot.stellar.org?addr=${wallet.address}`);
                    if (!r.ok) throw new Error('Friendbot did not respond. Try again in a minute.');
                  },
                  'Account funded with test XLM.',
                )
              }
            >
              Fund with friendbot
            </button>
          </Step>
          <Step done={steps.trust} title={`Add USDC and ${m.code} to your wallet`} locked={!steps.funded}>
            <p className="small">Stellar accounts hold a token only after adding a trustline for it.</p>
            <button
              disabled={!!busy || !steps.funded}
              onClick={() =>
                run(
                  'trust',
                  () =>
                    submit(wallet, [
                      ...(user.usdc ? [] : [Operation.changeTrust({ asset: USDC_ASSET })]),
                      ...(user.token ? [] : [Operation.changeTrust({ asset })]),
                    ]),
                  'Trustlines added.',
                )
              }
            >
              Add trustlines
            </button>
          </Step>
          <Step done={steps.tokens} title={`Get ${num(m.drip ?? 0, 0)} test ${m.code}`} locked={!steps.trust}>
            <p className="small">
              {m.kind === 'fund'
                ? 'The faucet contract stands in for the fund issuer: it adds you to the holder allowlist and mints test shares.'
                : `The faucet contract mints about $10,000 of mock ${m.ticker}${user.canClaimUsdc ? ', plus 1,000 USDC for interest' : ''}.`}
            </p>
            <button disabled={!!busy || !steps.trust || !FAUCET || !user.canClaimToken} onClick={claimTokens}>
              {user.canClaimToken ? 'Get test tokens' : 'Claimed in the last hour'}
            </button>
          </Step>
        </ol>
      )}

      <Summary m={m} user={user} />
      {ready && <Actions m={m} user={user} state={state} wallet={wallet} busy={busy} run={run} />}
      {ready && user.canClaimToken && FAUCET && (
        <button className="link more" disabled={!!busy} onClick={claimTokens}>
          Get {num(m.drip ?? 0, 0)} more test {m.code}
        </button>
      )}
    </section>
  );
}

function Step({ done, title, locked, children }: { done: boolean; title: string; locked?: boolean; children: React.ReactNode }) {
  return (
    <li className={done ? 'done' : locked ? 'locked' : 'todo'}>
      <span className="step-title">{title}</span>
      {!done && !locked && <div className="step-body">{children}</div>}
    </li>
  );
}

export function Health({ h }: { h: number | null }) {
  if (h === null) return <span className="health ok">No debt</span>;
  const cls = h >= 1.5 ? 'ok' : h >= 1.15 ? 'warn' : 'bad';
  const fill = Math.max(0, Math.min(1, (h - 1) / 2)); // 1.0 empty, 3.0+ full
  return (
    <span className={`health ${cls}`}>
      <b>{h.toFixed(2)}</b>
      <span className="bar">
        <span style={{ width: `${fill * 100}%` }} />
      </span>
    </span>
  );
}

function Summary({ m, user }: { m: Market; user: UserState }) {
  const rows: [string, React.ReactNode][] = [
    [`${m.code} in wallet`, num(user.token?.balance ?? 0, 4)],
    [
      'Posted as collateral',
      <>
        {num(user.collateral, 4)} <em>{usd(user.collateralUsd)}</em>
      </>,
    ],
    ['USDC borrowed', num(user.debt)],
    ['Available to borrow', `${num(user.availableUsdc)} USDC`],
    ['USDC in wallet', num(user.usdc?.balance ?? 0)],
  ];
  return (
    <dl className="summary">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
      <div>
        <dt>Health</dt>
        <dd>
          {user.priceOk || user.debt === 0 ? <Health h={user.health} /> : <span className="health bad">Price unavailable</span>}
        </dd>
      </div>
    </dl>
  );
}

function Actions({ m, user, state, wallet, busy, run }: { m: Market; user: UserState; state: MarketState; wallet: Wallet; busy?: string; run: Run }) {
  const [tab, setTab] = useState<Action>('deposit');
  const [amount, setAmount] = useState('');
  const value = Number(amount) || 0;
  const perToken = state.quote.price * state.cFactor; // borrowing power per posted token
  const effDebt = user.effectiveDebtUsd;
  const maxFor: Record<Action, number> = {
    deposit: user.token?.balance ?? 0,
    borrow: Math.max(0, user.availableUsdc * 0.995),
    repay: Math.min(user.usdc?.balance ?? 0, user.debt * 1.0005),
    withdraw: !user.priceOk && user.debt > 0 ? 0 : effDebt > 0 ? (perToken > 0 ? Math.max(0, user.collateral - (effDebt * 1.005) / perToken) : 0) : user.collateral,
  };

  // Health after the action, with the same factors Blend applies.
  const nextColl = user.borrowLimitUsd + (tab === 'deposit' ? value : tab === 'withdraw' ? -value : 0) * perToken;
  const nextDebt = effDebt + (tab === 'borrow' ? value : tab === 'repay' ? -Math.min(value, user.debt) : 0) / state.usdcLFactor;
  const nextHealth = nextDebt > 1e-9 ? nextColl / nextDebt : null;

  const unit = tab === 'deposit' || tab === 'withdraw' ? m.code : 'USDC';
  const verbs: Record<Action, string> = {
    deposit: `Post ${m.code}`,
    borrow: 'Borrow USDC',
    repay: 'Repay USDC',
    withdraw: `Withdraw ${m.code}`,
  };
  const done: Record<Action, string> = { deposit: 'Posted', borrow: 'Borrowed', repay: 'Repaid', withdraw: 'Withdrew' };
  const tooMuch = value > maxFor[tab] + 1e-7;

  const go = () => {
    const req = {
      deposit: { request_type: RequestType.SupplyCollateral, address: m.token },
      withdraw: { request_type: RequestType.WithdrawCollateral, address: m.token },
      borrow: { request_type: RequestType.Borrow, address: D.tokens.usdc },
      repay: { request_type: RequestType.Repay, address: D.tokens.usdc },
    }[tab];
    const pool = new PoolContractV2(m.pool!);
    return run(
      tab,
      () =>
        submit(wallet, [
          pool.submit({ from: wallet.address, spender: wallet.address, to: wallet.address, requests: [{ ...req, amount: toUnits(value) }] }),
        ]),
      // Repay max sends a little extra for accruing interest; Blend refunds it, so report what was owed.
      `${done[tab]} ${num(tab === 'repay' ? Math.min(value, user.debt) : value, 4)} ${unit}.`,
    ).then(() => setAmount(''));
  };

  return (
    <div className="actions">
      <div className="seg" role="tablist" aria-label="Action" style={{ ['--i' as string]: (Object.keys(verbs) as Action[]).indexOf(tab) }}>
        {(Object.keys(verbs) as Action[]).map((a) => (
          <button key={a} role="tab" aria-selected={tab === a} className={tab === a ? 'on' : ''} onClick={() => (setTab(a), setAmount(''))}>
            {a[0].toUpperCase() + a.slice(1)}
          </button>
        ))}
      </div>
      <label className="amount">
        <span className="sr-only">Amount in {unit}</span>
        <input aria-label={`Amount in ${unit}`} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => {
            const next = cleanAmount(e.target.value);
            if (next !== null) setAmount(next);
          }} />
        <span className="unit">{unit}</span>
        <button className="link" onClick={() => setAmount(floorTo(maxFor[tab], 4))}>
          Max {num(Number(floorTo(maxFor[tab], 2)), 2)}
        </button>
      </label>
      <p className="preview">
        Health after: <Health h={value > 0 ? nextHealth : user.health} />
      </p>
      <button className="primary wide" disabled={!!busy || value <= 0 || tooMuch || toUnits(value) === 0n} onClick={go}>
        {busy === tab ? 'Waiting for signature and network…' : tooMuch ? 'More than you can ' + tab : verbs[tab]}
      </button>
    </div>
  );
}

/** Keeps digits and one decimal point; a comma typed as the decimal separator counts as a point. */
function cleanAmount(raw: string): string | null {
  let v = raw.trim();
  // Ignore keystrokes that aren't part of a plain number ("1e3", "-5", "$"), rather than
  // silently turning them into a different amount.
  if (/[^0-9.,\s]/.test(v)) return null;
  if (!v.includes('.') && /^\d*,\d*$/.test(v)) v = v.replace(',', '.');
  v = v.replace(/[^0-9.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 7);
  return v;
}

/** Rounds down, so a Max amount never exceeds what the chain will accept. */
function floorTo(x: number, places: number): string {
  const f = 10 ** places;
  return (Math.floor(x * f + 1e-9) / f).toFixed(places);
}
