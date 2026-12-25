import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';
import DepthChart, { type Level } from './DepthChart';

interface Book { symbol: string; bids: Level[]; asks: Level[]; latency_us: number | null }
interface Tick { trade_id: string; price: number; quantity: number; side: string; time: string }

const panel = 'bg-surface border border-border rounded-md min-h-0';
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function OrderBook() {
  const [params, setParams] = useSearchParams();
  const symbol = params.get('symbol') ?? 'AAPL';
  const navigate = useNavigate();

  const [symbols, setSymbols] = useState<string[]>([]);
  const [tick, setTick] = useState('0.01');
  const [book, setBook] = useState<Book>();
  const [tape, setTape] = useState<Tick[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ symbol: string }[]>('/market/watchlist')
      .then((list) => setSymbols(list.map((i) => i.symbol)))
      .catch(() => setError('Cannot reach the backend. Is it running?'));
  }, []);

  useEffect(() => {
    setBook(undefined);
    let gone = false;
    let timer: number | undefined;
    const load = () => api<Book>(`/orderbook/${symbol}?tick=${tick}&depth=15`)
      .then((b) => { if (!gone) { setBook(b); setError(''); } })
      .catch(() => { if (!gone) setError('Cannot load the order book.'); });
    load();
    const stop = subscribe(`orderbook:${symbol}`, (live: Book) => {
      if (tick === '0.01') return setBook(live);
      // Grouped ticks come from the REST API, at most 4 times a second.
      timer ??= window.setTimeout(() => { timer = undefined; load(); }, 250);
    });
    return () => {
      gone = true;
      stop();
      window.clearTimeout(timer);
    };
  }, [symbol, tick]);

  useEffect(() => {
    setTape([]);
    return subscribe(`trades:${symbol}`, (t: Tick) => setTape((all) => [t, ...all].slice(0, 50)));
  }, [symbol]);

  const bids = book?.bids ?? [];
  const asks = book?.asks ?? [];
  const bid = bids[0]?.price;
  const ask = asks[0]?.price;
  const both = bid !== undefined && ask !== undefined;
  const spread = both ? ask - bid : undefined;
  const mid = both ? (ask + bid) / 2 : undefined;
  const bidTotal = bids[bids.length - 1]?.cumulative_qty ?? 0;
  const askTotal = asks[asks.length - 1]?.cumulative_qty ?? 0;
  const max = Math.max(bidTotal, askTotal, 1);
  const bidShare = bidTotal + askTotal ? (bidTotal / (bidTotal + askTotal)) * 100 : 50;

  const column = (levels: Level[], isBid: boolean) => (
    <div>
      <div className="grid grid-cols-3 px-gutter-sm py-1 text-label-xs text-on-surface-variant">
        {(isBid ? ['Orders', 'Qty', 'Bid'] : ['Ask', 'Qty', 'Orders']).map((h, i) => (
          <span key={h} className={i === 1 ? 'text-center' : i === 2 ? 'text-right' : ''}>{h}</span>
        ))}
      </div>
      {levels.map((l) => {
        const cells = [
          <span key="p" className={isBid ? 'text-bull' : 'text-bear'}>{num(l.price)}</span>,
          <span key="q">{l.qty.toLocaleString('en-US')}</span>,
          <span key="o" className="text-on-surface-variant">{l.order_count}</span>,
        ];
        if (isBid) cells.reverse();
        return (
          <button key={l.price} type="button" title="Trade at this price"
            onClick={() => navigate(`/trade?symbol=${encodeURIComponent(symbol)}&price=${l.price.toFixed(2)}`)}
            className="relative w-full h-6 hover:bg-surface-elevated">
            <span className={`absolute inset-y-0 ${isBid ? 'right-0 bg-bull/15' : 'left-0 bg-bear/15'}`}
              style={{ width: `${(l.cumulative_qty / max) * 100}%` }} />
            <span className="relative grid grid-cols-3 px-gutter-sm">
              <span className="text-left">{cells[0]}</span>
              <span className="text-center">{cells[1]}</span>
              <span className="text-right">{cells[2]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );

  const stat = (label: string, value: string) => (
    <span><span className="text-on-surface-variant">{label} </span>{value}</span>
  );

  return (
    <div className="-m-gutter-md h-[calc(100%+24px)] p-1 flex flex-col gap-1 font-mono text-mono-sm">
      <header className={`${panel} p-gutter-sm flex flex-wrap items-center gap-gutter-lg`}>
        <select aria-label="Instrument" value={symbol} onChange={(e) => setParams({ symbol: e.target.value })}
          className="h-8 bg-canvas border-border rounded-sm text-mono-sm py-0">
          {symbols.map((s) => <option key={s}>{s}</option>)}
        </select>
        {stat('Spread', spread === undefined ? '-' : `${num(spread)} (${((spread / mid!) * 10_000).toFixed(1)} bps)`)}
        {stat('Mid', mid === undefined ? '-' : num(mid))}
        {stat('Engine latency', book?.latency_us == null ? '-' : `${(book.latency_us / 1000).toFixed(3)}ms`)}
        <label className="ml-auto flex items-center gap-gutter-sm">
          Tick
          <select value={tick} onChange={(e) => setTick(e.target.value)}
            className="h-8 bg-canvas border-border rounded-sm text-mono-sm py-0">
            {['0.01', '0.05', '0.10'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        {error && <span role="alert" className="text-bear">{error}</span>}
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-[3fr_2fr] gap-1">
        <section className={`${panel} flex flex-col`}>
          <div className="flex-1 overflow-auto grid grid-cols-2 gap-px content-start">
            {column(bids, true)}
            {column(asks, false)}
          </div>
          <div className="p-gutter-sm border-t border-border">
            <div className="flex justify-between">
              <span className="text-bull">Bids {bidShare.toFixed(1)}%</span>
              <span className="text-bear">Asks {(100 - bidShare).toFixed(1)}%</span>
            </div>
            <div className="h-1.5 bg-bear"><div className="h-full bg-bull" style={{ width: `${bidShare}%` }} /></div>
          </div>
        </section>

        <div className="grid grid-rows-2 gap-1 min-h-0">
          <section className={`${panel} flex flex-col p-gutter-sm`}>
            <h2 className="text-title-sm font-headline">Market Depth</h2>
            <DepthChart bids={bids} asks={asks} />
          </section>
          <section className={`${panel} flex flex-col`}>
            <h2 className="p-gutter-sm text-title-sm font-headline border-b border-border">Time &amp; Sales</h2>
            <div className="overflow-auto">
              {tape.length === 0 && <p className="p-gutter-sm text-on-surface-variant">Waiting for trades...</p>}
              {tape.map((t) => (
                <div key={t.trade_id} className="grid grid-cols-3 px-gutter-sm py-0.5">
                  <span className="text-on-surface-variant">{new Date(t.time).toLocaleTimeString('en-GB')}</span>
                  <span className={`text-right ${t.side === 'BUY' ? 'text-bull' : 'text-bear'}`}>{num(t.price)}</span>
                  <span className="text-right">{t.quantity.toLocaleString('en-US')}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
