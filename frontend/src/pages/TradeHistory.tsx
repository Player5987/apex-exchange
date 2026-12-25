import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';

const INR_PER_USD = 83.96; // must match backend/app/service.py

interface Fill {
  trade_id: string; executed_at: string; symbol: string; side: string; quantity: number;
  price: number; total_value: number; fee: number; venue: string;
}

const RANGES = [['today', 'Today'], ['7d', '7D'], ['30d', '30D'], ['ytd', 'YTD']];
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const field = 'h-8 bg-canvas border-border rounded-sm text-body-sm py-0';

export default function TradeHistory() {
  const [fills, setFills] = useState<Fill[]>([]);
  const [rupee, setRupee] = useState<Set<string>>();
  const [search, setSearch] = useState('');
  const [range, setRange] = useState('');
  const [date, setDate] = useState('');
  const [side, setSide] = useState('');
  const [error, setError] = useState('');

  const query = new URLSearchParams(
    Object.entries({ q: search.trim(), range, date, side }).filter(([, v]) => v),
  ).toString();

  useEffect(() => {
    api<{ symbol: string; currency: string }[]>('/market/watchlist')
      .then((list) => setRupee(new Set(list.filter((i) => i.currency === 'INR').map((i) => i.symbol))))
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    let gone = false; // ignore slow replies for old filters
    const load = () => api<Fill[]>(`/trades?${query}`)
      .then((d) => { if (!gone) { setFills(d); setError(''); } })
      .catch((e: Error) => { if (!gone) setError(e.message); });
    load();
    const stop = subscribe('user_orders', load);
    return () => {
      gone = true;
      stop();
    };
  }, [query]);

  const usd = (symbol: string, amount: number) => (rupee?.has(symbol) ? amount / INR_PER_USD : amount);
  const bought = fills.filter((f) => f.side === 'BUY').reduce((s, f) => s + usd(f.symbol, f.total_value), 0);
  const sold = fills.filter((f) => f.side === 'SELL').reduce((s, f) => s + usd(f.symbol, f.total_value), 0);
  const fees = fills.reduce((s, f) => s + usd(f.symbol, f.fee), 0);
  const ribbon = [
    ['Trades', String(fills.length)],
    ['Bought', `$${num(bought)}`],
    ['Sold', `$${num(sold)}`],
    ['Fees', `$${num(fees)}`],
  ];

  return (
    <section className="bg-surface border border-border rounded-md">
      <div className="flex flex-wrap items-center gap-gutter-md p-gutter-md">
        <h1 className="text-headline-md mr-auto">Trade History</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search trades"
          placeholder="Trade ID or Symbol" className={field} />
        <span className="flex gap-1 text-label-md">
          {RANGES.map(([key, label]) => (
            <button key={key} type="button"
              onClick={() => { setRange(range === key ? '' : key); setDate(''); }}
              className={`h-8 px-2 rounded-sm border border-border ${range === key ? 'bg-primary text-on-primary' : ''}`}>
              {label}
            </button>
          ))}
        </span>
        <input type="date" value={date} aria-label="Trade date" className={field}
          onChange={(e) => { setDate(e.target.value); setRange(''); }} />
        <select value={side} onChange={(e) => setSide(e.target.value)} aria-label="Side" className={field}>
          <option value="">All sides</option>
          <option value="BUY">Buy</option>
          <option value="SELL">Sell</option>
        </select>
        <a href={`/api/v1/trades/export?${query}`} download="trades.csv"
          className="h-8 px-gutter-md flex items-center rounded-sm border border-primary text-primary text-label-md">
          Export CSV
        </a>
      </div>

      <div className="bg-surface-elevated flex flex-wrap gap-gutter-lg px-gutter-md py-gutter-sm font-mono text-mono-sm">
        {ribbon.map(([label, value]) => (
          <span key={label}><span className="text-on-surface-variant">{label} </span>{value}</span>
        ))}
      </div>

      {error && <p role="alert" className="p-gutter-md text-bear text-body-sm">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full font-mono text-mono-sm text-right whitespace-nowrap">
          <thead className="text-on-surface-variant">
            <tr>
              <th className="text-left px-gutter-md py-2">Time</th>
              <th className="text-left">Trade ID</th>
              <th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Total Value</th><th>Fee</th>
              <th className="pr-gutter-md">Venue</th>
            </tr>
          </thead>
          <tbody>
            {fills.map((f) => {
              const sign = rupee?.has(f.symbol) ? '₹' : '$';
              return (
                <tr key={`${f.trade_id}-${f.side}`} className="border-t border-border hover:bg-surface-elevated">
                  <td className="text-left px-gutter-md py-1.5">{new Date(f.executed_at).toLocaleString('en-GB')}</td>
                  <td className="text-left">{f.trade_id}</td>
                  <td>{f.symbol}</td>
                  <td className={f.side === 'BUY' ? 'text-bull' : 'text-bear'}>{f.side}</td>
                  <td>{f.quantity.toLocaleString('en-US')}</td>
                  <td>{sign}{num(f.price)}</td>
                  <td>{sign}{num(f.total_value)}</td>
                  <td>{sign}{num(f.fee)}</td>
                  <td className="pr-gutter-md">{f.venue}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {fills.length === 0 && <p className="p-gutter-md text-on-surface-variant text-body-sm">No trades match.</p>}
      </div>
    </section>
  );
}
