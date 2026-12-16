import { D, KIND_LABEL, explorer, type Market } from '../config';
import { dateTime, duration, num, pct, price, usdShort } from '../lib/format';
import { useMarket } from '../lib/useMarket';
import type { Wallet } from '../lib/wallet';
import { MarketHours, PriceState, Ticker } from './Board';
import { CarryChart } from './CarryChart';
import { PositionPanel } from './PositionPanel';

interface Props {
  m: Market;
  wallet?: Wallet;
  connectPrompt: React.ReactNode;
  notify: (msg: string, hash?: string, kind?: 'ok' | 'err') => void;
}

export function MarketPage({ m, wallet, connectPrompt, notify }: Props) {
  const { state, user, error, refresh } = useMarket(m, wallet?.address);
  const now = Date.now() / 1000;
  const q = state?.quote;

  return (
    <main className="market">
      <a className="back" href="#/">
        All markets
      </a>
      <header className="market-head">
        <Ticker m={m} size="lg" />
        <div className="market-title">
          <h1>{m.name}</h1>
          <p>
            {m.code}, a mock {KIND_LABEL[m.kind].toLowerCase()} token on testnet. {m.riskLabel} risk settings.
          </p>
        </div>
        <div className="market-price">
          <span className="big">{q ? price(q.price || q.last) : '…'}</span>
          <span className="muted">{m.priceNote ?? 'per share, last regular-session trade'}</span>
        </div>
      </header>

      {error && <p className="banner err">Could not load this market from testnet: {error}</p>}

      <div className="market-grid">
        <div className="col">
          {state?.feed?.record ? (
            <section className="panel">
              <header className="panel-head">
                <h2>Price feed</h2>
                <span className="status-line">
                  <MarketHours m={m} now={now} />
                  <PriceState feed={state.feed} now={now} />
                </span>
              </header>
              <dl className="facts">
                <div>
                  <dt>Blend values it at</dt>
                  <dd>{price(q!.price)}</dd>
                </div>
                <div>
                  <dt>{m.kind === 'fund' ? 'Last NAV' : 'Last trade'}</dt>
                  <dd>{price(q!.last)}</dd>
                </div>
                <div>
                  <dt>Published</dt>
                  <dd>{duration(q!.ageSecs)} ago</dd>
                </div>
                <div>
                  <dt>Haircut now</dt>
                  <dd>{(q!.haircutBps / 100).toFixed(2)}%</dd>
                </div>
              </dl>
              <CarryChart m={m} feed={state.feed} />
              <details className="more">
                <summary>Feed rules for {m.code}</summary>
                <ul>
                  <li>Full value for {duration(state.feed.params.grace_secs)} after the last price{m.kind === 'fund' ? '' : ', enough to cover a weekday overnight close'}.</li>
                  <li>Then a haircut of {state.feed.params.stale_haircut_bps_per_day / 100}% per day.</li>
                  <li>No price at all after {duration(state.feed.params.max_carry_secs)}: Blend then blocks new borrowing.</li>
                  <li>A new price more than {state.feed.params.max_jump_bps / 100}% from the last one is rejected unless the oracle admin forces it.</li>
                  {m.kind === 'fund' ? (
                    <li>The NAV accrues at the declared yield, capped at {state.feed.params.max_apy_bps / 100}% a year.</li>
                  ) : (
                    <li>Prices come from a relayer that reads the market every 30 minutes and publishes only new trades.</li>
                  )}
                </ul>
                <a href={explorer.contract(D.contracts.navOracle)} target="_blank" rel="noreferrer">
                  Oracle contract on stellar.expert
                </a>
              </details>
              {state.history.length > 1 && (
                <details className="more">
                  <summary>Last {state.history.length} prices on chain</summary>
                  <table className="history">
                    <tbody>
                      {[...state.history].reverse().map((h) => (
                        <tr key={h.time}>
                          <td>{dateTime(h.time)}</td>
                          <td className="num">{price(h.price)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </section>
          ) : (
            <section className="panel">
              <h2>Price feed</h2>
              <p className="muted">Loading the oracle…</p>
            </section>
          )}
        </div>

        <div className="col">
          {wallet ? (
            state ? (
              <PositionPanel m={m} wallet={wallet} user={user} state={state} onDone={refresh} notify={notify} />
            ) : (
              <section className="panel">
                <h2>Your position</h2>
                <p className="muted">Loading…</p>
              </section>
            )
          ) : (
            connectPrompt
          )}

          {state?.pool && (
            <section className="panel">
              <header className="panel-head">
                <h2>{m.ticker} pool</h2>
                <span className={state.pool.status <= 1 ? 'pill pill-ok' : 'pill pill-warn'}>{state.pool.status <= 1 ? 'Active' : 'Restricted'}</span>
              </header>
              <dl className="facts">
                <div>
                  <dt>USDC supplied</dt>
                  <dd>{usdShort(state.pool.supplied)}</dd>
                </div>
                <div>
                  <dt>USDC borrowed</dt>
                  <dd>{usdShort(state.pool.borrowed)}</dd>
                </div>
                <div>
                  <dt>Borrow APR</dt>
                  <dd>{pct(state.pool.borrowApr)}</dd>
                </div>
                <div>
                  <dt>Max loan-to-value</dt>
                  <dd>{pct(state.cFactor * state.usdcLFactor, 1)}</dd>
                </div>
                <div>
                  <dt>{m.code} posted</dt>
                  <dd>{num(state.pool.collateral, 2)}</dd>
                </div>
                <div>
                  <dt>Utilization</dt>
                  <dd>{pct(state.pool.utilization, 1)}</dd>
                </div>
              </dl>
              <p className="small muted">
                An isolated Blend v2 pool: lenders supply USDC, borrowers post {m.code}. A problem in another market can’t
                reach this one.{' '}
                <a href={explorer.contract(m.pool!)} target="_blank" rel="noreferrer">
                  Pool contract
                </a>
              </p>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
