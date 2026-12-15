import { D, FUND_CODE, explorer } from '../config';
import { num, pct, usd } from '../lib/format';
import type { PoolState } from '../lib/useMarket';

const STATUS = ['Active', 'Active', 'On ice', 'On ice', 'Frozen', 'Frozen', 'Setup'];

export function PoolPanel({ p }: { p: PoolState }) {
  return (
    <section className="card pool">
      <header className="card-head">
        <h2>Pool</h2>
        <span className={`chip ${p.status <= 1 ? 'chip-fresh' : 'chip-expired'}`}>{STATUS[p.status]}</span>
      </header>
      <div className="stats">
        <Stat label="USDC supplied" value={usd(p.usdcSupplied, 0)} />
        <Stat label="USDC borrowed" value={usd(p.usdcBorrowed, 0)} />
        <Stat label="Utilization" value={pct(p.utilization, 1)} />
        <Stat label="Borrow APR" value={pct(p.borrowApr)} />
        <Stat label={`${FUND_CODE} posted`} value={num(p.fundCollateral, 0)} />
        <Stat label="Max loan-to-value" value={pct(p.fundCFactor * p.usdcLFactor, 1)} hint={`${pct(p.fundCFactor, 0)} collateral × ${pct(p.usdcLFactor, 0)} liability factor`} />
      </div>
      <p className="note">
        An isolated Blend v2 pool: lenders supply USDC, borrowers post fund shares. Shares can't be borrowed.{' '}
        <a href={explorer.contract(D.contracts.pool)} target="_blank" rel="noreferrer">
          Pool contract ↗
        </a>
      </p>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <div className="label">{label}</div>
      <div className="mono value">{value}</div>
    </div>
  );
}
