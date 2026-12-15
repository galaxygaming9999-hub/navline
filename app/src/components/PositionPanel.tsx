import { useEffect, useState } from 'react';
import { Operation } from '@stellar/stellar-sdk';
import { PoolContractV2, RequestType } from '@blend-capital/blend-sdk';
import { D, FUND_CODE, explorer } from '../config';
import { FUND_ASSET, USDC_ASSET, submit, toUnits } from '../lib/chain';
import { num, usd } from '../lib/format';
import type { OracleState, PoolState, UserState } from '../lib/useMarket';
import type { Wallet } from '../lib/wallet';

type Action = 'deposit' | 'borrow' | 'repay' | 'withdraw';

interface Props {
  wallet: Wallet;
  user?: UserState;
  pool: PoolState;
  oracle: OracleState;
  onDone: () => Promise<void>;
  notify: (msg: string, hash?: string, kind?: 'ok' | 'err') => void;
}

const pool = new PoolContractV2(D.contracts.pool);

export function PositionPanel({ wallet, user, pool: p, oracle, onDone, notify }: Props) {
  const [busy, setBusy] = useState<string>();
  const [faucet, setFaucet] = useState<{ enabled: boolean; shares?: string }>();

  useEffect(() => {
    fetch('/api/faucet')
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then(setFaucet)
      .catch(() => setFaucet({ enabled: false }));
  }, []);

  const run = async (label: string, fn: () => Promise<string | void>, okMsg: string) => {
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
      <section className="card position">
        <header className="card-head">
          <h2>Your position</h2>
        </header>
        <p className="note">
          {oracle.status === 'expired' || oracle.status === 'paused'
            ? 'Positions can’t be valued while the NAV feed is down.'
            : 'Loading your position…'}
        </p>
      </section>
    );
  }

  const b = user.balances;
  const steps = {
    funded: b.exists,
    trust: !!b.fund && !!b.usdc,
    allowlisted: !!b.fund?.authorized,
    hasShares: (b.fund?.balance ?? 0) > 0 || user.collateral > 0,
  };
  const ready = steps.funded && steps.trust && steps.allowlisted && steps.hasShares;

  return (
    <section className="card position">
      <header className="card-head">
        <h2>Your position</h2>
        <a className="muted" href={explorer.account(wallet.address)} target="_blank" rel="noreferrer">
          {wallet.kind === 'demo' ? 'Demo wallet' : 'Wallet'} ↗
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
                    if (!r.ok) throw new Error('Friendbot failed. Try again shortly.');
                  },
                  'Account funded with test XLM.',
                )
              }
            >
              Fund with friendbot
            </button>
          </Step>
          <Step done={steps.trust} title={`Add USDC and ${FUND_CODE} trustlines`} locked={!steps.funded}>
            <button
              disabled={!!busy || !steps.funded}
              onClick={() =>
                run(
                  'trust',
                  () =>
                    submit(wallet, [
                      ...(b.usdc ? [] : [Operation.changeTrust({ asset: USDC_ASSET })]),
                      ...(b.fund ? [] : [Operation.changeTrust({ asset: FUND_ASSET })]),
                    ]),
                  'Trustlines added.',
                )
              }
            >
              Add trustlines
            </button>
          </Step>
          <Step
            done={steps.allowlisted && steps.hasShares}
            title={`Get allowlisted and receive ${faucet?.shares ?? ''} test shares`}
            locked={!steps.trust}
          >
            {faucet?.enabled ? (
              <button
                disabled={!!busy || !steps.trust}
                onClick={() =>
                  run(
                    'faucet',
                    async () => {
                      const r = await fetch('/api/faucet', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ address: wallet.address }),
                      });
                      const j = await r.json();
                      if (!r.ok) throw new Error(j.error ?? 'Faucet failed');
                      return j.hashes?.[0];
                    },
                    'You are allowlisted and received test fund shares.',
                  )
                }
              >
                Request test shares
              </button>
            ) : (
              <p className="note small">
                Real fund issuers allowlist each holder. In this demo the issuer’s key lives with whoever deployed the
                environment, so the faucet only runs locally after <code>npm run deploy</code>. See the README.
              </p>
            )}
          </Step>
        </ol>
      )}

      <Summary user={user} />
      {ready && <Actions user={user} p={p} oracle={oracle} wallet={wallet} busy={busy} run={run} />}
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

function Health({ h }: { h: number | null }) {
  if (h === null) return <span className="health ok">No debt</span>;
  const cls = h >= 1.5 ? 'ok' : h >= 1.15 ? 'warn' : 'bad';
  // Bar maps health 1.0 → empty, 3.0+ → full.
  const fill = Math.max(0, Math.min(1, (h - 1) / 2));
  return (
    <span className={`health ${cls}`}>
      <span className="mono">{h.toFixed(2)}</span>
      <span className="bar">
        <span style={{ width: `${fill * 100}%` }} />
      </span>
    </span>
  );
}

function Summary({ user }: { user: UserState }) {
  return (
    <div className="summary">
      <div className="row">
        <span>Shares in wallet</span>
        <b className="mono">{num(user.balances.fund?.balance ?? 0)} {FUND_CODE}</b>
      </div>
      <div className="row">
        <span>Posted as collateral</span>
        <b className="mono">
          {num(user.collateral)} {FUND_CODE} <em>({usd(user.collateralUsd)})</em>
        </b>
      </div>
      <div className="row">
        <span>USDC borrowed</span>
        <b className="mono">{num(user.debt)} USDC</b>
      </div>
      <div className="row">
        <span>Available to borrow</span>
        <b className="mono">{num(user.availableUsdc)} USDC</b>
      </div>
      <div className="row">
        <span>USDC in wallet</span>
        <b className="mono">{num(user.balances.usdc?.balance ?? 0)} USDC</b>
      </div>
      <div className="row">
        <span>Health</span>
        <Health h={user.health} />
      </div>
    </div>
  );
}

function Actions({
  user,
  p,
  oracle,
  wallet,
  busy,
  run,
}: {
  user: UserState;
  p: PoolState;
  oracle: OracleState;
  wallet: Wallet;
  busy?: string;
  run: (label: string, fn: () => Promise<string | void>, ok: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<Action>('deposit');
  const [amount, setAmount] = useState('');
  const value = Number(amount) || 0;

  const perShare = oracle.price * p.fundCFactor; // effective USD per posted share
  const effDebt = user.effectiveDebtUsd;
  const maxFor: Record<Action, number> = {
    deposit: user.balances.fund?.balance ?? 0,
    borrow: Math.max(0, user.availableUsdc * 0.995),
    repay: Math.min(user.balances.usdc?.balance ?? 0, user.debt * 1.0005),
    withdraw: effDebt > 0 ? Math.max(0, user.collateral - (effDebt * 1.005) / perShare) : user.collateral,
  };

  // Health after the action, using the same factors Blend applies.
  const nextColl = user.borrowLimitUsd + (tab === 'deposit' ? value : tab === 'withdraw' ? -value : 0) * perShare;
  const nextDebt = effDebt + (tab === 'borrow' ? value : tab === 'repay' ? -Math.min(value, user.debt) : 0) / p.usdcLFactor;
  const nextHealth = nextDebt > 1e-9 ? nextColl / nextDebt : null;

  const submitAction = () => {
    const units = toUnits(value);
    const req = {
      deposit: { request_type: RequestType.SupplyCollateral, address: D.tokens.fund },
      withdraw: { request_type: RequestType.WithdrawCollateral, address: D.tokens.fund },
      borrow: { request_type: RequestType.Borrow, address: D.tokens.usdc },
      repay: { request_type: RequestType.Repay, address: D.tokens.usdc },
    }[tab];
    const unit = tab === 'deposit' || tab === 'withdraw' ? FUND_CODE : 'USDC';
    return run(
      tab,
      () =>
        submit(wallet, [
          pool.submit({
            from: wallet.address,
            spender: wallet.address,
            to: wallet.address,
            requests: [{ ...req, amount: units }],
          }),
        ]),
      `${tab[0].toUpperCase() + tab.slice(1)} ${num(value)} ${unit}: done.`,
    ).then(() => setAmount(''));
  };

  const unit = tab === 'deposit' || tab === 'withdraw' ? FUND_CODE : 'USDC';
  const tooMuch = value > maxFor[tab] + 1e-7;
  const verbs: Record<Action, string> = {
    deposit: 'Post shares',
    borrow: 'Borrow USDC',
    repay: 'Repay USDC',
    withdraw: 'Withdraw shares',
  };

  return (
    <div className="actions">
      <div className="tabs" role="tablist">
        {(Object.keys(verbs) as Action[]).map((a) => (
          <button
            key={a}
            role="tab"
            aria-selected={tab === a}
            className={tab === a ? 'active' : ''}
            onClick={() => {
              setTab(a);
              setAmount('');
            }}
          >
            {a[0].toUpperCase() + a.slice(1)}
          </button>
        ))}
      </div>
      <label className="amount">
        <input
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
        />
        <span className="unit">{unit}</span>
        <button className="link" onClick={() => setAmount(maxFor[tab].toFixed(4))}>
          Max {num(maxFor[tab])}
        </button>
      </label>
      <div className="preview">
        Health after: <Health h={value > 0 ? nextHealth : user.health} />
      </div>
      <button className="primary" disabled={!!busy || value <= 0 || tooMuch} onClick={submitAction}>
        {busy === tab ? 'Waiting for signature and network…' : tooMuch ? 'Amount too high' : verbs[tab]}
      </button>
    </div>
  );
}
