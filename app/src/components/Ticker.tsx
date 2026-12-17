import type { CSSProperties } from 'react';
import type { Market } from '../config';
import { BRAND_MARKS } from '../lib/brand-marks';

/** Tiles for markets without a brand mark: what the token tracks, in its own colour. */
const TILES: Record<string, { bg: string; fg?: string; label: string }> = {
  // Brands whose owners asked Simple Icons not to carry their logo: an initial in the brand colour.
  MSFT: { bg: '#0078D4', label: 'M' },
  AMZN: { bg: '#232F3E', fg: '#FF9900', label: 'a' },
  WMT: { bg: '#0071DC', fg: '#FFC220', label: 'W' },
  DIS: { bg: '#113CCF', label: 'D' },
  // ETFs: the index they track.
  SPY: { bg: '#1F3A93', label: 'S&P' },
  QQQ: { bg: '#3B2C8F', label: '100' },
  IWM: { bg: '#205E6B', label: '2000' },
  TLT: { bg: '#4A5568', label: '20Y+' },
  // Metals: the element symbol.
  XAU: { bg: '#B8892B', label: 'Au' },
  XAG: { bg: '#8A94A3', label: 'Ag' },
  XPT: { bg: '#6B7A8C', label: 'Pt' },
  XPD: { bg: '#5E6E7E', label: 'Pd' },
  HG: { bg: '#B4643C', label: 'Cu' },
  // The fund.
  NVTB: { bg: '#0B8F6A', label: 'T-bill' },
};

/** Relative luminance, to put a dark mark on light brand colours (Robinhood's lime). */
function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

const OIL_DROP = 'M12 2.5c-.3 0-.6.2-.8.5C8.6 7 5.5 11.4 5.5 15a6.5 6.5 0 0 0 13 0c0-3.6-3.1-8-5.7-12-.2-.3-.5-.5-.8-.5Z';

export function Ticker({ m, size = 'sm' }: { m: Market; size?: 'sm' | 'lg' }) {
  const cls = `ticker ticker-${size}`;
  const brand = BRAND_MARKS[m.ticker];
  if (brand) {
    const fg = isLight(brand.hex) ? '#16213E' : '#FFFFFF';
    return (
      <span className={`${cls} ticker-brand`} style={{ background: brand.hex }} aria-hidden>
        <svg viewBox="0 0 24 24" fill={fg}>
          <path d={brand.path} />
        </svg>
      </span>
    );
  }
  if (m.ticker === 'WTI') {
    return (
      <span className={`${cls} ticker-brand`} style={{ background: '#2E2A24' }} aria-hidden>
        <svg viewBox="0 0 24 24" fill="#E8B04B">
          <path d={OIL_DROP} />
        </svg>
      </span>
    );
  }
  const tile = TILES[m.ticker];
  const label = tile?.label ?? m.ticker.slice(0, 4);
  const style: CSSProperties = tile ? { background: tile.bg, color: tile.fg ?? '#FFFFFF' } : {};
  return (
    <span className={`${cls} ticker-${m.kind} ticker-len-${Math.min(label.length, 5)}`} style={style} aria-hidden>
      {label}
    </span>
  );
}
