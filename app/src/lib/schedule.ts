// When each kind of market trades, so the board can say "open" or "closed until Mon 9:30".
// US stocks and ETFs: NYSE regular hours. Metals and oil: CME Globex, nearly 24 hours on
// weekdays. Holidays are approximate (main NYSE and CME closures only).

import type { MarketKind } from '../config';

export type Venue = 'us' | 'cme' | 'fund';
export const venueOf = (k: MarketKind): Venue => (k === 'stock' || k === 'etf' ? 'us' : k === 'fund' ? 'fund' : 'cme');

const HOLIDAYS = new Set([
  '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

/** NYSE half days: the market closes at 13:00 ET. */
const EARLY_CLOSE = new Set(['2026-12-24', '2027-11-26']);

/** Days CME Globex metals and energy are shut. The evening session before each one is cancelled too. */
const CME_CLOSED = new Set(['2026-12-25', '2027-01-01', '2027-03-26', '2027-12-24', '2027-12-31']);

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** New York weekday, minute of day and date for a unix time. */
function ny(t: number) {
  const parts = Object.fromEntries(fmt.formatToParts(new Date(t * 1000)).map((p) => [p.type, p.value]));
  return {
    dow: DOW[parts.weekday],
    min: Number(parts.hour) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function isOpen(venue: Venue, t: number): boolean {
  const { dow, min, date } = ny(t);
  if (venue === 'us') return dow >= 1 && dow <= 5 && !HOLIDAYS.has(date) && min >= 570 && min < (EARLY_CLOSE.has(date) ? 780 : 960);
  if (venue === 'cme') {
    if (CME_CLOSED.has(date)) return false;
    if (min >= 17 * 60 && CME_CLOSED.has(ny(t + 86_400).date)) return false; // no evening session before a closed day
    if (dow === 6) return false;
    if (dow === 0) return min >= 18 * 60;
    if (dow === 5) return min < 17 * 60;
    return min < 17 * 60 || min >= 18 * 60; // daily 17:00-18:00 ET break
  }
  return false;
}

/** The next time the venue opens or closes after `t`, to the nearest 5 minutes. */
export function nextChange(venue: Venue, t: number): number | undefined {
  if (venue === 'fund') return undefined;
  const now = isOpen(venue, t);
  const step = 300;
  let s = Math.ceil(t / step) * step;
  for (let i = 0; i < 12 * 24 * 6; i++, s += step) if (isOpen(venue, s) !== now) return s;
  return undefined;
}

export const VENUE_LABEL: Record<Venue, string> = {
  us: 'US stocks and ETFs',
  cme: 'Metals, copper and oil',
  fund: 'T-bill fund NAV',
};
