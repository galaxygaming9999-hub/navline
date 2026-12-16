import { useMemo, useState } from 'react';
import { MARKETS, type Market, type MarketKind } from '../config';
import { duration, pct, price, usdShort, weekdayTime } from '../lib/format';
import { quoteOf, type Feed } from '../lib/oracle';
import { isOpen, nextChange, venueOf } from '../lib/schedule';
import type { PoolSummary } from '../lib/useBoard';

type Filter = 'all' | 'stock' | 'etf' | 'commodity' | 'fund';
const FILTERS: { id: Filter; label: string; kinds: MarketKind[] }[] = [
  { id: 'all', label: 'All', kinds: ['fund', 'stock', 'etf', 'metal', 'commodity'] },
  { id: 'stock', label: 'Stocks', kinds: ['stock'] },
  { id: 'etf', label: 'ETFs', kinds: ['etf'] },
  { id: 'commodity', label: 'Metals and commodities', kinds: ['metal', 'commodity'] },
  { id: 'fund', label: 'T-bill fund', kinds: ['fund'] },
];

export function Ticker({ m, size = 'sm' }: { m: Market; size?: 'sm' | 'lg' }) {
  return (
    <span className={`ticker ticker-${m.kind} ticker-${size}`} aria-hidden>
      {m.ticker.length > 4 ? m.ticker.slice(0, 4) : m.ticker}
    </span>
  );
}

/** "Open", "Closed, opens Mon 9:30 AM" or, for the fund, when the next NAV is due. */
export function MarketHours({ m, now }: { m: Market; now: number }) {
  const venue = venueOf(m.kind);
  if (venue === 'fund') return <span className="hours hours-fund">Daily NAV</span>;
  const open = isOpen(venue, now);
  const next = nextChange(venue, now);
  return (
    <span className={`hours ${open ? 'hours-open' : 'hours-closed'}`}>
      <i />
      {open ? 'Open' : 'Closed'}
      {next && <small>{open ? `closes ${weekdayTime(next)}` : `opens ${weekdayTime(next)}`}</small>}
    </span>
  );
}

export function PriceState({ feed, now }: { feed?: Feed; now: number }) {
  const q = quoteOf(feed, now);
  if (q.status === 'nodata') return <span className="state">No price yet</span>;
  if (q.status === 'expired' || q.status === 'paused')
    return <span className="state state-stopped">{q.status === 'paused' ? 'Paused' : 'Stopped'}: borrowing blocked</span>;
  if (q.status === 'carried')
    return (
      <span className="state state-carried">
        −{(q.haircutBps / 100).toFixed(2)}% carried
        <small>{duration(q.ageSecs)} old</small>
      </span>
    );
  return (
    <span className="state state-fresh">
      Full value<small>{duration(q.ageSecs)} old</small>
    </span>
  );
}

export function Board({ feeds, pools, onOpen }: { feeds?: Map<string, Feed>; pools: Map<string, PoolSummary>; onOpen: (m: Market) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const now = Date.now() / 1000;

  const rows = useMemo(() => {
    const kinds = FILTERS.find((f) => f.id === filter)!.kinds;
    const q = query.trim().toLowerCase();
    return MARKETS.filter(
      (m) => kinds.includes(m.kind) && (!q || m.name.toLowerCase().includes(q) || m.ticker.toLowerCase().includes(q) || m.code.toLowerCase().includes(q)),
    );
  }, [filter, query]);

  return (
    <section className="board" aria-labelledby="board-title">
      <div className="board-bar">
        <h2 id="board-title">{MARKETS.length} markets</h2>
        <div className="filters" role="tablist" aria-label="Filter markets">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <input className="search" type="search" placeholder="Search Tesla, gold, QQQ…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search markets" />
      </div>

      <table className="markets">
        <thead>
          <tr>
            <th>Collateral</th>
            <th className="num">Price on chain</th>
            <th>Market</th>
            <th>Oracle</th>
            <th className="num">Max LTV</th>
            <th className="num">Borrow APR</th>
            <th className="num">USDC available</th>
            <th className="util-h">Utilization</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const feed = feeds?.get(m.token);
            const q = quoteOf(feed, now);
            const p = pools.get(m.code);
            return (
              <tr key={m.code} onClick={() => onOpen(m)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(m)}>
                <td>
                  <a className="asset" href={`#/m/${m.code}`} onClick={(e) => e.preventDefault()}>
                    <Ticker m={m} />
                    <span>
                      <b>{m.name}</b>
                      <small>{m.code}</small>
                    </span>
                  </a>
                </td>
                <td className="num price">{feed ? (q.price ? price(q.price) : price(q.last)) : <span className="skeleton" />}</td>
                <td>
                  <MarketHours m={m} now={now} />
                </td>
                <td>{feed ? <PriceState feed={feed} now={now} /> : <span className="skeleton" />}</td>
                <td className="num">{pct(m.cFactor * 0.95, 0)}</td>
                <td className="num">{p ? pct(p.borrowApr) : <span className="skeleton" />}</td>
                <td className="num">{p ? usdShort(p.liquidity) : <span className="skeleton" />}</td>
                <td className="util">
                  {p ? (
                    <span className="utilbar" title={pct(p.utilization, 1)}>
                      <span style={{ width: `${Math.min(100, p.utilization * 100)}%` }} />
                    </span>
                  ) : (
                    <span className="skeleton" />
                  )}
                </td>
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr className="empty">
              <td colSpan={8}>No market matches “{query}”. Try a ticker such as NVDA or a name such as silver.</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
