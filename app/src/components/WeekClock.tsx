import { useMemo } from 'react';
import { isOpen, VENUE_LABEL, type Venue } from '../lib/schedule';

const DAY = 86_400;
const LANES: Venue[] = ['us', 'cme', 'fund'];

/**
 * This week, Monday to Sunday in the viewer's time zone: when each kind of market trades,
 * and where a plain price feed would go stale for Blend (older than 24 hours).
 */
export function WeekClock() {
  const now = Date.now() / 1000;
  const { start, segments, fundPrints } = useMemo(() => {
    const d = new Date();
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const start = monday.getTime() / 1000;
    const step = 900;
    const segments: Record<Venue, [number, number][]> = { us: [], cme: [], fund: [] };
    for (const v of ['us', 'cme'] as Venue[]) {
      let open: number | null = null;
      for (let t = start; t <= start + 7 * DAY; t += step) {
        const o = t < start + 7 * DAY && isOpen(v, t);
        if (o && open === null) open = t;
        if (!o && open !== null) {
          segments[v].push([open, t]);
          open = null;
        }
      }
    }
    // The fund strikes NAV after the US close on business days.
    const fundPrints = segments.us.map(([, close]) => close);
    return { start, segments, fundPrints };
  }, []);

  const W = 720;
  const laneH = 34;
  const left = 150;
  const top = 26;
  const H = top + LANES.length * laneH + 12;
  const x = (t: number) => left + ((t - start) / (7 * DAY)) * (W - left - 8);

  return (
    <figure className="weekclock" aria-label="When markets trade this week">
      <svg viewBox={`0 0 ${W} ${H}`} role="img">
        {Array.from({ length: 7 }, (_, i) => {
          const t = start + i * DAY;
          const weekend = i >= 5;
          return (
            <g key={i}>
              {weekend && <rect x={x(t)} y={top - 6} width={x(t + DAY) - x(t)} height={LANES.length * laneH + 6} className="wc-weekend" />}
              <line x1={x(t)} x2={x(t)} y1={top - 6} y2={H - 8} className="wc-day" />
              <text x={x(t + DAY / 2)} y={14} className="wc-dayname" textAnchor="middle">
                {new Date(t * 1000).toLocaleDateString('en-US', { weekday: 'short' })}
              </text>
            </g>
          );
        })}
        {LANES.map((v, i) => {
          const y = top + i * laneH;
          return (
            <g key={v}>
              <text x={0} y={y + laneH / 2 + 4} className="wc-lane">
                {VENUE_LABEL[v]}
              </text>
              {v === 'fund'
                ? fundPrints.map((t) => <circle key={t} cx={x(t)} cy={y + laneH / 2} r={4.5} className="wc-print" />)
                : segments[v].map(([a, b]) => (
                    <rect key={a} x={x(a)} y={y + 8} width={Math.max(1.5, x(b) - x(a))} height={laneH - 16} rx={3} className="wc-open" />
                  ))}
            </g>
          );
        })}
        {now >= start && now < start + 7 * DAY && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={top - 10} y2={H - 6} className="wc-now" />
            <text x={x(now)} y={H} className="wc-nowlabel" textAnchor="middle">
              now
            </text>
          </g>
        )}
      </svg>
      <figcaption>
        Bars are trading hours, dots are daily NAV prints. Between them there is no new price, and Blend rejects any price
        older than 24 hours. Navline’s oracle carries the last price through the gap and discounts it a little more each day.
      </figcaption>
    </figure>
  );
}
