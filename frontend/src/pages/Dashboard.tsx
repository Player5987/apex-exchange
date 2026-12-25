import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';
import Chart from './Chart';

interface Instrument {
  symbol: string; name: string; exchange: string; currency: string; last_price: number;
  open_price: number; change_pct: number; high: number; low: number; volume: number;
}
interface Portfolio { total_value: number; available_cash: number; invested_value: number; day_pnl: number }
interface Fill {
  trade_id: string; executed_at: string; symbol: string; side: string;
  quantity: number; price: number; total_value: number;
}

const panel = 'bg-surface border border-border rounded-md';
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (n: number) => `${n < 0 ? '-' : ''}$${num(Math.abs(n))}`;
const tone = (n: number) => (n >= 0 ? 'text-bull' : 'text-bear');
const pct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

function Sparkline({ symbol, up }: { symbol: string; up: boolean }) {
  const [points, setPoints] = useState('');
  useEffect(() => {
    api<{ close: number }[]>(`/market/candles/${encodeURIComponent(symbol)}?tf=1D`).then((c) => {
      const v = c.map((x) => x.close);
      const min = Math.min(...v);
      const span = Math.max(...v) - min || 1;
      setPoints(v.map((y, i) => `${(i / Math.max(v.length - 1, 1)) * 80},${30 - ((y - min) / span) * 28}`).join(' '));
    }).catch(() => setPoints(''));
  }, [symbol]);
  return (
    <svg width="80" height="32" aria-hidden="true">
      <polyline points={points} fill="none" stroke={up ? '#00C875' : '#F23645'} strokeWidth="1.5" />
    </svg>
  );
}

export default function Dashboard() {
  const [indices, setIndices] = useState<Instrument[]>([]);
  const [list, setList] = useState<Instrument[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio>();
  const [fills, setFills] = useState<Fill[]>([]);
  const [symbol, setSymbol] = useState('NVDA');
  const [tf, setTf] = useState('1D');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const fail = (e: Error) => setError(e.message);
    const loadMarket = () => api<Instrument[]>('/market/watchlist')
      .then((d) => { setList(d); setError(''); }).catch(fail);
    const loadAccount = () => {
      api<Portfolio>('/portfolio').then(setPortfolio).catch(fail);
      api<Fill[]>('/trades').then((d) => setFills(d.slice(0, 10))).catch(fail);
    };
    api<Instrument[]>('/market/indices').then(setIndices).catch(fail);
    loadMarket();
    loadAccount();

    const stopOrders = subscribe('user_orders', loadAccount);
    const stopTickers = subscribe('tickers', (t: { symbol: string; price: number }) =>
      setList((all) => all.map((i) => i.symbol !== t.symbol ? i : {
        ...i, last_price: t.price, change_pct: (t.price / i.open_price - 1) * 100,
        high: Math.max(i.high, t.price), low: Math.min(i.low, t.price),
      })));
    const timer = window.setInterval(() => { loadMarket(); loadAccount(); }, 5000);
    return () => {
      stopOrders();
      stopTickers();
      window.clearInterval(timer);
    };
  }, []);

  const inst = list.find((i) => i.symbol === symbol);
  const money = (n?: number) => (n === undefined ? '-' : usd(n));
  const kpis = [
    ['Total Portfolio Value', money(portfolio?.total_value), ''],
    ['Available Balance', money(portfolio?.available_cash), ''],
    ['Invested Amount', money(portfolio?.invested_value), ''],
    ['Daily P&L', money(portfolio?.day_pnl), portfolio ? tone(portfolio.day_pnl) : ''],
  ];
  const trade = (s: string) => navigate(`/trade?symbol=${encodeURIComponent(s)}`);

  return (
    <div className="flex flex-col gap-gutter-md">
      {error && <p role="alert" className="text-bear text-body-sm">{error}</p>}

      <div className="grid grid-cols-4 gap-gutter-md">
        {indices.map((i) => (
          <div key={i.symbol} className={`${panel} p-gutter-md flex justify-between items-center`}>
            <div>
              <p className="text-label-md text-on-surface-variant">
                {i.symbol} <span className={tone(i.change_pct)}>{pct(i.change_pct)}</span>
              </p>
              <p className="font-mono text-kpi-md">{num(i.last_price)}</p>
            </div>
            <Sparkline symbol={i.symbol} up={i.change_pct >= 0} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-4 gap-gutter-md">
        {kpis.map(([label, value, color]) => (
          <div key={label} className={`${panel} p-gutter-md`}>
            <p className="text-label-md text-on-surface-variant">{label}</p>
            <p className={`font-mono text-kpi-lg ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,65fr)_minmax(0,35fr)] gap-gutter-md">
        <section className={`${panel} p-gutter-md flex flex-col h-[420px]`}>
          <header className="flex items-center gap-gutter-md font-mono">
            <span className="text-headline-md">{symbol}</span>
            {inst && <span className="text-kpi-md">{num(inst.last_price)}</span>}
            {inst && <span className={tone(inst.change_pct)}>{pct(inst.change_pct)}</span>}
            <span className="ml-auto flex gap-1 text-mono-sm">
              {['1D', '1W', '1M', '3M', '1Y'].map((t) => (
                <button key={t} type="button" onClick={() => setTf(t)}
                  className={`px-2 py-0.5 rounded-sm border border-border ${t === tf ? 'bg-primary text-on-primary' : ''}`}>{t}</button>
              ))}
            </span>
          </header>
          <p className="py-gutter-sm font-mono text-mono-sm flex gap-gutter-md">
            {inst && (
              <>
                <span>O {num(inst.open_price)}</span><span>H {num(inst.high)}</span>
                <span>L {num(inst.low)}</span><span>C {num(inst.last_price)}</span>
                <span>VOL {inst.volume.toLocaleString('en-US')}</span>
              </>
            )}
            <button type="button" onClick={() => trade(symbol)} className="ml-auto text-primary">Trade {symbol}</button>
          </p>
          <Chart symbol={symbol} tf={tf} price={inst?.last_price} />
        </section>

        <section className={`${panel} h-[420px] flex flex-col`}>
          <h2 className="p-gutter-md text-title-sm border-b border-border">Market Watchlist</h2>
          <div className="overflow-auto">
            <table className="w-full font-mono text-mono-sm text-right">
              <thead className="text-on-surface-variant">
                <tr><th className="text-left px-gutter-md py-1">Symbol</th><th>Price</th><th>% Chg</th><th className="pr-gutter-md">Volume</th></tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.symbol} onClick={() => setSymbol(i.symbol)} onDoubleClick={() => trade(i.symbol)}
                    className={`border-t border-border cursor-pointer hover:bg-surface-elevated ${i.symbol === symbol ? 'bg-surface-elevated' : ''}`}>
                    <td className="text-left px-gutter-md py-1.5">
                      <button type="button" className="text-primary">{i.symbol}</button>
                    </td>
                    <td>{i.currency === 'INR' ? '₹' : '$'}{num(i.last_price)}</td>
                    <td className={tone(i.change_pct)}>{pct(i.change_pct)}</td>
                    <td className="pr-gutter-md">{i.volume.toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-auto p-gutter-sm text-label-xs text-on-surface-variant">Click: load chart. Double-click: open Terminal.</p>
        </section>
      </div>

      <section className={`${panel} overflow-x-auto`}>
        <h2 className="p-gutter-md text-title-sm">Recent Transactions</h2>
        <table className="w-full font-mono text-mono-sm text-right whitespace-nowrap">
          <thead className="text-on-surface-variant">
            <tr><th className="text-left px-gutter-md py-1">Time</th><th>Stock</th><th>Side</th><th>Qty</th><th>Execution Price</th><th className="pr-gutter-md">Total Value</th></tr>
          </thead>
          <tbody>
            {fills.map((f) => {
              const sign = list.find((i) => i.symbol === f.symbol)?.currency === 'INR' ? '₹' : '$';
              return (
                <tr key={`${f.trade_id}-${f.side}`} className="border-t border-border">
                  <td className="text-left px-gutter-md py-1.5">{new Date(f.executed_at).toLocaleString('en-GB')}</td>
                  <td>{f.symbol}</td>
                  <td className={f.side === 'BUY' ? 'text-bull' : 'text-bear'}>{f.side}</td>
                  <td>{f.quantity}</td>
                  <td>{sign}{num(f.price)}</td>
                  <td className="pr-gutter-md">{sign}{num(f.total_value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {fills.length === 0 && <p className="p-gutter-md text-on-surface-variant text-body-sm">No trades yet.</p>}
      </section>
    </div>
  );
}
