import { useCallback, useState } from 'react';
import { D, FUND_CODE, explorer } from './config';
import { short } from './lib/format';
import { useMarket } from './lib/useMarket';
import {
  connectExtension,
  createDemoWallet,
  disconnect,
  forgetDemoWallet,
  savedDemoWallet,
  type Wallet,
} from './lib/wallet';
import { OraclePanel } from './components/OraclePanel';
import { PoolPanel } from './components/PoolPanel';
import { PositionPanel } from './components/PositionPanel';

interface Toast {
  id: number;
  msg: string;
  hash?: string;
  kind: 'ok' | 'err';
}

export default function App() {
  const [wallet, setWallet] = useState<Wallet | undefined>(() => savedDemoWallet());
  const [connecting, setConnecting] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { oracle, pool, user, error, loading, refresh } = useMarket(wallet?.address);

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

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
            <rect width="32" height="32" rx="7" fill="currentColor" />
            <path d="M7 22 L13 14 L18 18 L25 9" stroke="var(--paper)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Navline</span>
          <span className="tag">Testnet</span>
        </div>
        <div className="wallet">
          {wallet ? (
            <>
              <span className="mono">{short(wallet.address)}</span>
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
      </header>

      <section className="hero">
        <h1>Borrow against your T-bill fund without selling it.</h1>
        <p>
          Post tokenized money-market fund shares as collateral in a Blend lending pool and borrow USDC. Your shares keep
          earning. Navline’s NAV oracle keeps a once-a-day fund price usable through weekends and holidays, valuing it
          more cautiously the longer it goes without an update.
        </p>
      </section>

      {error && <div className="banner err">Couldn’t load testnet data: {error}</div>}
      {loading && !oracle && <div className="banner">Loading pool and oracle from testnet…</div>}

      {oracle && pool && (
        <main className="grid">
          <div className="col">
            {wallet ? (
              <PositionPanel wallet={wallet} user={user} pool={pool} oracle={oracle} onDone={refresh} notify={notify} />
            ) : (
              <section className="card position empty">
                <h2>Your position</h2>
                <p>
                  Connect a Stellar wallet set to <b>testnet</b>, or use a demo wallet: a throwaway testnet key kept in
                  this browser. The demo walks you through funding, the issuer allowlist, posting {FUND_CODE} shares and
                  borrowing.
                </p>
              </section>
            )}
            <PoolPanel p={pool} />
          </div>
          <div className="col">
            <OraclePanel o={oracle} />
          </div>
        </main>
      )}

      <footer className="foot">
        <p>
          <b>What’s real and what’s simulated.</b> The lending pool runs Blend v2’s official contract code, deployed as a
          private instance on testnet. {FUND_CODE} is a mock fund token with the same allowlist and clawback flags as real
          ones. A script stands in for the issuer’s daily NAV. Not audited; testnet only.
        </p>
        <p className="links">
          <a href={explorer.contract(D.contracts.pool)} target="_blank" rel="noreferrer">Pool</a>
          <a href={explorer.contract(D.contracts.navOracle)} target="_blank" rel="noreferrer">NAV oracle</a>
          <a href={explorer.contract(D.tokens.fund)} target="_blank" rel="noreferrer">{FUND_CODE} token</a>
          <a href={explorer.tx(D.transactions.demoBorrow)} target="_blank" rel="noreferrer">First loan</a>
        </p>
      </footer>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.msg}</span>
            {t.hash && (
              <a href={explorer.tx(t.hash)} target="_blank" rel="noreferrer">
                View transaction ↗
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
