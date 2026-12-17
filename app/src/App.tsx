import { useCallback, useEffect, useMemo, useState } from 'react';
import { D, FAUCET, MARKETS, explorer, type Market } from './config';
import { short, usdShort } from './lib/format';
import { quoteOf } from './lib/oracle';
import { isOpen, venueOf } from './lib/schedule';
import { useBoard } from './lib/useBoard';
import { connectExtension, createDemoWallet, disconnect, forgetDemoWallet, savedDemoWallet, type Wallet } from './lib/wallet';
import { Board } from './components/Board';
import { MarketPage } from './components/MarketPage';
import { WeekClock } from './components/WeekClock';

interface Toast {
  id: number;
  msg: string;
  hash?: string;
  kind: 'ok' | 'err';
}

const routeCode = () => {
  const raw = location.hash.match(/^#\/m\/([^/?#]+)/)?.[1];
  if (!raw) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw; // a malformed link such as #/m/%%%
  }
};

const route = () => {
  const mm = location.hash.match(/^#\/m\/([A-Za-z0-9]+)/);
  return mm ? MARKETS.find((m) => m.code === mm[1]) : undefined;
};

export default function App() {
  const [wallet, setWallet] = useState<Wallet | undefined>(() => savedDemoWallet());
  const [connecting, setConnecting] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [market, setMarket] = useState<Market | undefined>(route);
  const { feeds, pools, error } = useBoard();

  useEffect(() => {
    const on = () => {
      setMarket(route());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const notify = useCallback((msg: string, hash?: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, hash, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 12_000 : 7_000);
  }, []);

  const connect = async (how: 'demo' | 'extension') => {
    setConnecting(true);
    try {
      setWallet(how === 'demo' ? await createDemoWallet() : await connectExtension());
    } catch (e: any) {
      if (e?.message) notify(e.message, undefined, 'err');
    } finally {
      setConnecting(false);
    }
  };

  const signOut = async () => {
    if (!wallet) return;
    if (wallet.kind === 'demo') forgetDemoWallet();
    await disconnect(wallet);
    setWallet(undefined);
  };

  const totals = useMemo(() => {
    let supplied = 0;
    let borrowed = 0;
    for (const p of pools.values()) {
      supplied += p.supplied;
      borrowed += p.borrowed;
    }
    const now = Date.now() / 1000;
    const open = MARKETS.filter((m) => venueOf(m.kind) !== 'fund' && isOpen(venueOf(m.kind), now)).length;
    const carried = feeds ? MARKETS.filter((m) => quoteOf(feeds.get(m.token), now).status === 'carried').length : 0;
    return { supplied, borrowed, open, carried };
  }, [pools, feeds]);

  const connectPrompt = (
    <section className="panel connect">
      <h2>Borrow against {market ? market.code : 'any market'}</h2>
      <p>
        Use a demo wallet, a throwaway testnet key kept in this browser, or connect a Stellar wallet set to testnet. You’ll
        get test tokens from the faucet, post them, and borrow USDC.
      </p>
      <div className="row">
        <button className="primary" disabled={connecting} onClick={() => connect('demo')}>
          {connecting ? 'Setting up…' : 'Try with a demo wallet'}
        </button>
        <button disabled={connecting} onClick={() => connect('extension')}>
          Connect wallet
        </button>
      </div>
    </section>
  );

  return (
    <div className="page">
      <header className="top">
        <div className="top-inner">
        <a className="brand" href="#/">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden>
            <rect width="32" height="32" rx="8" className="brand-mark" />
            <path d="M6 20h7l3-8 3 12 3-6h4" className="brand-line" />
          </svg>
          Navline
        </a>
        <span className="pill">Stellar testnet</span>
        <div className="wallet">
          {wallet ? (
            <>
              <span className="addr">{short(wallet.address)}</span>
              <button className="ghost" onClick={signOut}>
                {wallet.kind === 'demo' ? 'Discard demo wallet' : 'Disconnect'}
              </button>
            </>
          ) : (
            <>
              <button className="ghost" disabled={connecting} onClick={() => connect('extension')}>
                Connect wallet
              </button>
              <button className="primary" disabled={connecting} onClick={() => connect('demo')}>
                {connecting ? 'Setting up…' : 'Try with a demo wallet'}
              </button>
            </>
          )}
        </div>
        </div>
      </header>

      {error && <p className="banner err">Could not reach Stellar testnet: {error}</p>}
      {!FAUCET && <p className="banner">This deployment has no faucet yet: run npm run add-markets.</p>}

      {!market && routeCode() && (
        <p className="banner">
          There’s no market called “{routeCode()}”. Pick one from the board below.
        </p>
      )}

      {market ? (
        <MarketPage key={market.code} m={market} wallet={wallet} connectPrompt={connectPrompt} notify={notify} />
      ) : (
        <>
          <section className="hero">
            <h1>
              Borrow dollars against stocks, gold and T-bills <span className="carry">without selling them</span>.
            </h1>
            <p>
              Post a tokenized asset as collateral in its own Blend lending pool and borrow USDC. Markets close at night, at
              weekends and on holidays, and lending pools freeze when prices stop. Navline’s oracle keeps each price usable
              through the gap, valuing it more cautiously the longer the market stays shut.
            </p>
          </section>
          <WeekClock>
            <p className="wc-status">
              Right now {totals.open} of {MARKETS.length - 1} markets are trading
              {feeds ? (
                <>
                  {' '}and <b className={totals.carried ? 'is-carried' : undefined}>{totals.carried}</b>{' '}
                  {totals.carried === 1 ? 'price is' : 'prices are'} being carried
                </>
              ) : null}
              .{' '}
              {pools.size ? (
                <>
                  <b>{usdShort(totals.supplied)}</b> is lent across {MARKETS.length} pools, <b>{usdShort(totals.borrowed)}</b> of it
                  borrowed.
                </>
              ) : (
                'Loading pools…'
              )}
            </p>
          </WeekClock>
          <Board feeds={feeds} pools={pools} onOpen={(m) => (location.hash = `#/m/${m.code}`)} />
        </>
      )}

      <footer className="foot">
        <p>
          <b>What’s real and what’s simulated.</b> Every pool runs Blend v2’s official contract code, deployed as a private
          instance on Stellar testnet. The tokens are mocks issued for this demo. Stock, ETF and commodity prices are real,
          copied on chain by a relayer every 5 minutes; the T-bill fund’s NAV is published by a script standing in for the
          issuer. Not audited. Testnet only. Company names and logos (from Simple Icons) are trademarks of their owners and
          only identify what each mock token tracks; Navline is not affiliated with or endorsed by them.
        </p>
        <p className="links">
          <a href={explorer.contract(D.contracts.navOracle)} target="_blank" rel="noreferrer">
            Oracle contract
          </a>
          {FAUCET && (
            <a href={explorer.contract(FAUCET)} target="_blank" rel="noreferrer">
              Faucet contract
            </a>
          )}
          <a href="https://github.com/galaxygaming9999-hub/navline" target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
        </p>
      </footer>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.msg}</span>
            {t.hash && (
              <a href={explorer.tx(t.hash)} target="_blank" rel="noreferrer">
                View transaction
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
