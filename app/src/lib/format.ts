export const usd = (v: number, digits = 2) =>
  v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });

export const num = (v: number, digits = 2) =>
  v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pct = (v: number, digits = 2) => `${(v * 100).toFixed(digits)}%`;

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function duration(secs: number): string {
  if (secs < 90) return `${Math.round(secs)}s`;
  if (secs < 5400) return `${Math.round(secs / 60)} min`;
  if (secs < 2 * 86_400) return `${(secs / 3600).toFixed(1)} h`;
  return `${(secs / 86_400).toFixed(1)} days`;
}

export const dateTime = (unix: number) =>
  new Date(unix * 1000).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A price with as many decimals as its size needs. */
export function price(v: number): string {
  const digits = v >= 100 ? 2 : v >= 10 ? 2 : v >= 1 ? 4 : 4;
  return usd(v, digits);
}

/** Compact dollars for big totals: $1.2M, $250k. */
export function usdShort(v: number): string {
  if (v >= 999.5e3) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}k`;
  return usd(v, 0);
}

export const weekdayTime = (unix: number) =>
  new Date(unix * 1000).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
