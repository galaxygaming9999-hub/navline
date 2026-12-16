// Reference prices for the mock market tokens, from Yahoo Finance's public chart endpoint.
// Testnet demo only: unofficial, may be delayed, and not a source to secure real loans with.

export interface MarketQuote {
  symbol: string;
  price: number;
  /** Unix seconds of the last regular-session trade. */
  time: number;
}

const UA = 'Mozilla/5.0 (navline testnet price relayer)';

export async function fetchQuote(symbol: string): Promise<MarketQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as any;
      const meta = body?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number' || !meta.regularMarketTime) {
        throw new Error('no price in response');
      }
      return { symbol, price: meta.regularMarketPrice, time: meta.regularMarketTime };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new Error(`${symbol}: ${(lastErr as Error)?.message ?? lastErr}`);
}

/** Quotes for many symbols, a few at a time. Failed symbols are left out and reported. */
export async function fetchQuotes(symbols: string[]): Promise<{ quotes: Map<string, MarketQuote>; failed: string[] }> {
  const quotes = new Map<string, MarketQuote>();
  const failed: string[] = [];
  for (let i = 0; i < symbols.length; i += 5) {
    const batch = symbols.slice(i, i + 5);
    const results = await Promise.allSettled(batch.map(fetchQuote));
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') quotes.set(batch[j], r.value);
      else failed.push(`${batch[j]} (${(r.reason as Error).message})`);
    });
  }
  return { quotes, failed };
}

/** A price as a 14-decimal oracle integer. */
export const toOracle = (price: number): bigint => BigInt(Math.round(price * 1e6)) * 100_000_000n;
