import { useMemo, useState } from 'react';
import type { Market } from '../config';
import { dateTime, price } from '../lib/format';
import { DAY, priceAt } from '../lib/nav';
import type { Feed } from '../lib/oracle';
import { nextChange, isOpen, venueOf } from '../lib/schedule';

/**
 * What the oracle will quote if no new price arrives after the last one, next to what Blend
 * would accept from a plain feed (rejected 24 hours after its last update). For markets that
 * are closed, the line where trading resumes shows how much haircut builds up by then.
 */
export function CarryChart({ m, feed }: { m: Market; feed: Feed }) {
  const [hover, setHover] = useState<number | null>(null);
  const rec = feed.record!;
  const params = feed.params;
  const start = rec.nav_time;
  const span = Math.max(params.max_carry_secs + DAY / 2, 4.5 * DAY);
  const W = 600;
  const H = 210;
  const pad = { l: 64, r: 14, t: 16, b: 30 };
  const N = 240;

  const pts = useMemo(
    () => Array.from({ length: N + 1 }, (_, i) => {
      const t = start + (span * i) / N;
      return { t, price: priceAt(params, rec, t).price };
    }),
    [params, rec, start, span],
  );

  const prices = pts.flatMap((p) => (p.price ? [p.price] : []));
  const lo = Math.min(...prices) * 0.995;
  const hi = Math.max(...prices) * 1.003;
  const x = (t: number) => pad.l + ((t - start) / span) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - (p - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const now = Date.now() / 1000;
  const venue = venueOf(m.kind);
  const reopen = venue !== 'fund' && !isOpen(venue, now) ? nextChange(venue, now) : undefined;

  const line = pts
    .filter((p) => p.price !== null)
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.price!).toFixed(1)}`)
    .join(' ');
  const plainEnd = start + DAY;
  const days = Array.from({ length: Math.floor(span / DAY) + 1 }, (_, i) => start + i * DAY);
  const hp = hover !== null ? pts[hover] : null;
  const atReopen = reopen ? priceAt(params, rec, reopen) : undefined;

  return (
    <figure className="chart">
      <figcaption>
        <strong>{m.kind === 'fund' ? 'If the issuer stops publishing' : 'If no new price arrives'}</strong>
        <span className="legend">
          <i className="key key-navline" /> Navline price <i className="key key-plain" /> A plain feed in Blend
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Collateral price over the coming days"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const fx = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((fx - pad.l) / (W - pad.l - pad.r)) * N);
          setHover(i >= 0 && i <= N ? i : null);
        }}
      >
        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={pad.t} y2={H - pad.b} className="grid" />
            <text x={x(d) + 4} y={H - 10} className="axis">
              {new Date(d * 1000).toLocaleDateString('en-US', { weekday: 'short' })}
            </text>
          </g>
        ))}
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <text key={v} x={pad.l - 8} y={y(v) + 4} className="axis" textAnchor="end">
            {price(v)}
          </text>
        ))}
        <line x1={x(start)} x2={x(plainEnd)} y1={y(rec.nav)} y2={y(rec.nav)} className="plain" />
        <rect x={x(plainEnd)} y={pad.t} width={W - pad.r - x(plainEnd)} height={H - pad.t - pad.b} className="plain-zone" />
        <text x={x(plainEnd) + 6} y={pad.t + 14} className="plain-label">
          a plain feed is rejected here: loans freeze
        </text>
        <line x1={x(start + params.max_carry_secs)} x2={x(start + params.max_carry_secs)} y1={pad.t} y2={H - pad.b} className="marker stop" />
        <path d={line} className="navline" />
        {reopen && reopen < start + span && (
          <g>
            <line x1={x(reopen)} x2={x(reopen)} y1={pad.t} y2={H - pad.b} className="marker reopen" />
            <text x={x(reopen) + 5} y={H - pad.b - 8} className="reopen-label">
              market reopens
            </text>
          </g>
        )}
        {now > start && now < start + span && <line x1={x(now)} x2={x(now)} y1={pad.t} y2={H - pad.b} className="now" />}
        {hp?.price && <circle cx={x(hp.t)} cy={y(hp.price)} r={4} className="dot" />}
      </svg>
      <p className="chart-readout">
        {hp ? (
          <>
            {dateTime(hp.t)}: {hp.price ? <b>{price(hp.price)}</b> : <b>no price, borrowing blocked</b>}
          </>
        ) : atReopen?.price ? (
          atReopen.haircut > 0 ? (
            <>
              When trading resumes ({dateTime(reopen!)}) the carried price will be <b>{price(atReopen.price)}</b>, after a{' '}
              {(atReopen.haircut / 100).toFixed(2)}% haircut. The first new trade replaces it.
            </>
          ) : (
            <>
              Trading resumes {dateTime(reopen!)}, inside the grace period, so the price keeps its full value until then.
              Over a weekend the haircut would grow along the blue line.
            </>
          )
        ) : (
          <>
            Full value until {dateTime(start + params.grace_secs)}. No price at all after {dateTime(start + params.max_carry_secs)}.
          </>
        )}
      </p>
    </figure>
  );
}
