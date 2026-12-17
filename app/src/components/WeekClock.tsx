import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { isOpen, VENUE_LABEL, type Venue } from '../lib/schedule';

const DAY = 86_400;
const STALE_AFTER = DAY; // Blend refuses an oracle price older than 24 hours
const LANES: Venue[] = ['us', 'cme', 'fund'];

type Span = [number, number];

/** Open sessions for a venue between two times, in 15-minute steps. */
function sessions(v: Venue, from: number, to: number): Span[] {
  const out: Span[] = [];
  let open: number | null = null;
  for (let t = from; t <= to; t += 900) {
    const o = t < to && isOpen(v, t);
    if (o && open === null) open = t;
    if (!o && open !== null) {
      out.push([open, t]);
      open = null;
    }
  }
  return out;
}

/** Where a plain feed would already be older than 24 hours: from a day after one price until the next. */
function staleZones(prints: number[]): Span[] {
  const out: Span[] = [];
  for (let i = 0; i + 1 < prints.length; i++) {
    if (prints[i + 1] - prints[i] > STALE_AFTER) out.push([prints[i] + STALE_AFTER, prints[i + 1]]);
  }
  return out;
}

/**
 * This week, Monday to Sunday in the viewer's time zone, drawn like a departures board: when each
 * kind of market trades, and the stretches where a plain price feed would be too old for Blend.
 */
export function WeekClock({ children }: { children?: ReactNode }) {
  const now = Date.now() / 1000;
  const { start, open, prints, stale } = useMemo(() => {
    const d = new Date();
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const start = monday.getTime() / 1000;
    const from = start - 4 * DAY; // look back so Monday's gap from last Friday is known
    const end = start + 8 * DAY;
    const open: Record<Venue, Span[]> = { us: sessions('us', from, end), cme: sessions('cme', from, end), fund: [] };
    // A market's last price is its close; the fund strikes NAV after the US close on business days.
    const closes = (s: Span[]) => s.map(([, b]) => b);
    const prints: Record<Venue, number[]> = { us: closes(open.us), cme: closes(open.cme), fund: closes(open.us) };
    // While a market trades its price is fresh, so measure from each close to the next open.
    const gaps = (s: Span[]): Span[] =>
      s.slice(1).flatMap(([nextOpen], i) => (nextOpen - s[i][1] > STALE_AFTER ? [[s[i][1] + STALE_AFTER, nextOpen] as Span] : []));
    const stale: Record<Venue, Span[]> = { us: gaps(open.us), cme: gaps(open.cme), fund: staleZones(prints.fund) };
    return { start, open, prints, stale };
  }, []);

  // On a phone the board scrolls sideways at a readable size; start it at today.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const frac = (now - start) / (7 * DAY);
    el.scrollLeft = Math.max(0, el.scrollWidth * frac - el.clientWidth * 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  const W = 1000;
  const laneH = 44;
  const left = 168;
  const top = 34;
  const H = top + LANES.length * laneH + 22;
  const week: Span = [start, start + 7 * DAY];
  const x = (t: number) => left + ((Math.min(Math.max(t, week[0]), week[1]) - start) / (7 * DAY)) * (W - left - 10);
  const visible = ([a, b]: Span) => b > week[0] && a < week[1];

  return (
    <figure className="weekclock">
      <div className="wc-scroll" ref={scroller}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="wc-title wc-desc">
        <title id="wc-title">When markets trade this week</title>
        <desc id="wc-desc">
          US stocks trade weekday daytimes, metals and oil nearly around the clock on weekdays, and the T-bill fund prints one
          price per business day. Hatched stretches are where a plain price feed would be older than 24 hours.
        </desc>
        <defs>
          <pattern id="wc-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" className="wc-hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="6" className="wc-hatch-line" />
          </pattern>
        </defs>
        {Array.from({ length: 7 }, (_, i) => {
          const t = start + i * DAY;
          return (
            <g key={i}>
              {i >= 5 && <rect x={x(t)} y={top - 8} width={x(t + DAY) - x(t)} height={LANES.length * laneH + 8} className="wc-weekend" />}
              <line x1={x(t)} x2={x(t)} y1={top - 8} y2={top + LANES.length * laneH} className="wc-day" />
              <text x={x(t + DAY / 2)} y={18} className="wc-dayname" textAnchor="middle">
                {new Date(t * 1000).toLocaleDateString('en-US', { weekday: 'short' })}
              </text>
            </g>
          );
        })}
        {LANES.map((v, i) => {
          const y = top + i * laneH;
          const mid = y + laneH / 2;
          return (
            <g key={v} className="wc-lane-row" style={{ ['--lane' as string]: i }}>
              <text x={0} y={mid + 5} className="wc-lane">
                {VENUE_LABEL[v]}
              </text>
              {stale[v].filter(visible).map(([a, b]) => (
                <rect key={`s${a}`} x={x(a)} y={y + 9} width={Math.max(2, x(b) - x(a))} height={laneH - 18} rx={4} fill="url(#wc-hatch)" />
              ))}
              {v === 'fund'
                ? prints.fund
                    .filter((t) => t >= week[0] && t < week[1])
                    .map((t) => <circle key={t} cx={x(t)} cy={mid} r={5.5} className="wc-print" />)
                : open[v].filter(visible).map(([a, b]) => (
                    <rect key={a} x={x(a)} y={y + 11} width={Math.max(2, x(b) - x(a))} height={laneH - 22} rx={4} className="wc-open" />
                  ))}
            </g>
          );
        })}
        {now >= week[0] && now < week[1] && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={top - 12} y2={top + LANES.length * laneH + 4} className="wc-now" />
            <text x={x(now)} y={H - 2} className="wc-nowlabel" textAnchor="middle">
              now
            </text>
          </g>
        )}
      </svg>
      </div>
      <figcaption>
        <ul className="wc-legend">
          <li>
            <i className="sw sw-open" aria-hidden /> Trading, so the price is fresh
          </li>
          <li>
            <i className="sw sw-print" aria-hidden /> Daily NAV print
          </li>
          <li>
            <i className="sw sw-stale" aria-hidden /> A plain feed is over 24 hours old: Blend freezes loans
          </li>
        </ul>
        {children}
      </figcaption>
    </figure>
  );
}
