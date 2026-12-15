import { useMemo, useState } from 'react';
import { D, FUND_CODE, explorer } from '../config';
import { DAY, priceAt } from '../lib/nav';
import { dateTime, duration, num } from '../lib/format';
import type { OracleState } from '../lib/useMarket';

const STATUS_TEXT: Record<OracleState['status'], { label: string; note: string }> = {
  fresh: { label: 'Fresh', note: 'Within the grace period. Full value.' },
  carried: { label: 'Carried', note: 'Past the grace period. A small haircut lowers the collateral value.' },
  expired: { label: 'Expired', note: 'No new NAV for too long. Blend blocks borrowing until the issuer publishes.' },
  paused: { label: 'Paused', note: 'Paused by the issuer or admin. Blend blocks borrowing.' },
  nodata: { label: 'No data', note: 'No NAV published yet.' },
};

export function OraclePanel({ o }: { o: OracleState }) {
  const s = STATUS_TEXT[o.status];
  return (
    <section className="card oracle">
      <header className="card-head">
        <h2>NAV feed</h2>
        <span className={`chip chip-${o.status}`}>{s.label}</span>
      </header>

      <div className="oracle-price">
        <div>
          <div className="label">Price Blend uses now</div>
          <div className="big mono">${num(o.price, 4)}</div>
          <div className="sub">per {FUND_CODE} share</div>
        </div>
        <dl className="facts">
          <dt>Last NAV</dt>
          <dd className="mono">${num(o.nav, 4)}</dd>
          <dt>Accrued since</dt>
          <dd className="mono">${num(o.accrued, 6)}</dd>
          <dt>Age</dt>
          <dd>{duration(o.ageSecs)}</dd>
          <dt>Haircut</dt>
          <dd>{o.haircutBps} bps</dd>
          <dt>Fund yield</dt>
          <dd>{o.record ? `${(o.record.apy_bps / 100).toFixed(2)}% a year` : '–'}</dd>
        </dl>
      </div>
      <p className="note">{s.note}</p>

      {o.record && <CarryChart o={o} />}

      <details className="rules">
        <summary>Feed rules</summary>
        <ul>
          <li>Grace period: {duration(o.params.grace_secs)} with no haircut.</li>
          <li>After that: {o.params.stale_haircut_bps_per_day} bps haircut per day.</li>
          <li>Stops quoting after {duration(o.params.max_carry_secs)} without a NAV.</li>
          <li>A print that moves more than {o.params.max_jump_bps / 100}% from the expected NAV is rejected.</li>
          <li>Declared yield is capped at {o.params.max_apy_bps / 100}% a year.</li>
        </ul>
        <a href={explorer.contract(D.contracts.navOracle)} target="_blank" rel="noreferrer">
          Oracle contract on stellar.expert ↗
        </a>
      </details>

      {o.history.length > 0 && (
        <details className="rules">
          <summary>NAV history ({o.history.length} prints)</summary>
          <table className="history">
            <tbody>
              {[...o.history].reverse().map((h) => (
                <tr key={h.time}>
                  <td>{dateTime(h.time)}</td>
                  <td className="mono">${num(h.price, 6)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

/**
 * What the feed will quote if the issuer stops publishing now, next to what Blend would accept
 * from a plain daily-NAV feed (rejected 24h after the print).
 */
function CarryChart({ o }: { o: OracleState }) {
  const [hover, setHover] = useState<number | null>(null);
  const rec = o.record!;
  const start = rec.nav_time;
  const span = Math.max(o.params.max_carry_secs + DAY / 2, 5 * DAY);
  const W = 560;
  const H = 190;
  const pad = { l: 46, r: 12, t: 14, b: 30 };

  const pts = useMemo(() => {
    const out: { t: number; price: number | null }[] = [];
    for (let i = 0; i <= 240; i++) {
      const t = start + (span * i) / 240;
      out.push({ t, price: priceAt(o.params, rec, t).price });
    }
    return out;
  }, [o.params, rec, start, span]);

  const prices = pts.flatMap((p) => (p.price ? [p.price] : []));
  const lo = Math.min(...prices) * 0.997;
  const hi = Math.max(...prices) * 1.002;
  const x = (t: number) => pad.l + ((t - start) / span) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - (p - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const now = Date.now() / 1000;

  const line = pts
    .filter((p) => p.price !== null)
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.price!).toFixed(1)}`)
    .join(' ');
  const naiveEnd = start + DAY;
  const days = Array.from({ length: Math.floor(span / DAY) + 1 }, (_, i) => start + i * DAY);
  const hp = hover !== null ? pts[hover] : null;

  return (
    <figure className="chart">
      <figcaption>
        <strong>If the issuer stops publishing now</strong>
        <span>
          <i className="key key-navline" /> Navline feed <i className="key key-naive" /> Plain daily NAV in Blend
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Collateral price over the next days"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const fx = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((fx - pad.l) / (W - pad.l - pad.r)) * 240);
          setHover(i >= 0 && i <= 240 ? i : null);
        }}
      >
        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={pad.t} y2={H - pad.b} className="grid" />
            <text x={x(d)} y={H - 10} className="axis" textAnchor="middle">
              {new Date(d * 1000).toLocaleDateString('en-US', { weekday: 'short' })}
            </text>
          </g>
        ))}
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <text key={v} x={pad.l - 6} y={y(v) + 4} className="axis" textAnchor="end">
            {v.toFixed(3)}
          </text>
        ))}
        {/* Plain daily NAV: full value for 24h, then Blend rejects it. */}
        <line x1={x(start)} x2={x(naiveEnd)} y1={y(rec.nav)} y2={y(rec.nav)} className="naive" />
        <rect x={x(naiveEnd)} y={pad.t} width={W - pad.r - x(naiveEnd)} height={H - pad.t - pad.b} className="naive-zone" />
        <text x={x(naiveEnd) + 6} y={H - pad.b - 8} className="naive-label">
          plain feed rejected: loans frozen
        </text>
        <line x1={x(start + o.params.grace_secs)} x2={x(start + o.params.grace_secs)} y1={pad.t} y2={H - pad.b} className="marker" />
        <line x1={x(start + o.params.max_carry_secs)} x2={x(start + o.params.max_carry_secs)} y1={pad.t} y2={H - pad.b} className="marker stop" />
        <path d={line} className="navline" />
        {now > start && now < start + span && <line x1={x(now)} x2={x(now)} y1={pad.t} y2={H - pad.b} className="now" />}
        {hp && hp.price && (
          <circle cx={x(hp.t)} cy={y(hp.price)} r={4} className="dot" />
        )}
      </svg>
      <div className="chart-readout">
        {hp ? (
          <>
            {dateTime(hp.t)}: {hp.price ? <b className="mono">${num(hp.price, 4)}</b> : <b>no price (expired)</b>}
          </>
        ) : (
          <>Grace ends {dateTime(start + o.params.grace_secs)} · feed stops {dateTime(start + o.params.max_carry_secs)}</>
        )}
      </div>
    </figure>
  );
}
