import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';
import Chart from './Chart';

const INR_PER_USD = 83.96; // must match backend/app/service.py
const FEE_RATE = 0.0002;

interface Instrument {
  symbol: string; name: string; exchange: string; currency: string;
  last_price: number; open_price: number; change_pct: number;
  high: number; low: number; volume: number; vwap: number;
}
interface Order {
  order_id: string; symbol: string; side: string; type: string; quantity: number;
  executed_qty: number; remaining_qty: number; limit_price: number | null; status: string;
}
interface Fill { trade_id: string; symbol: string; side: string; quantity: number; price: number }
interface Portfolio { available_cash: number; holdings: { symbol: string; quantity: number }[] }

const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sign = (currency: string) => (currency === 'INR' ? '₹' : '$');
const tone = (n: number) => (n >= 0 ? 'text-bull' : 'text-bear');
const panel = 'bg-surface border border-border rounded-md min-h-0';

export default function Trade() {
  const [params, setParams] = useSearchParams();
  const symbol = params.get('symbol') ?? 'AAPL';

  const [list, setList] = useState<Instrument[]>([]);
  const [filter, setFilter] = useState('');
  const [tf, setTf] = useState('1D');
  const [orders, setOrders] = useState<Order[]>([]);
  const [fills, setFills] = useState<Fill[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio>();
  const [tab, setTab] = useState<'open' | 'executed'>('open');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [type, setType] = useState<'LIMIT' | 'MARKET'>('LIMIT');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('10');
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  const inst = list.find((i) => i.symbol === symbol);

  const loadAccount = useCallback(async () => {
    const [o, t, p] = await Promise.all([
      api<Order[]>('/orders'), api<Fill[]>('/trades'), api<Portfolio>('/portfolio'),
    ]);
    setOrders(o);
    setFills(t);
    setPortfolio(p);
  }, []);

  const loadList = useCallback(() => api<Instrument[]>('/market/watchlist').then(setList), []);

  useEffect(() => {
    const fail = () => setMessage({ ok: false, text: 'Cannot reach the backend. Is it running?' });
    loadList().catch(fail);
    loadAccount().catch(fail);

    let timer: number | undefined;
    const stopOrders = subscribe('user_orders', () => {
      window.clearTimeout(timer); // many fills arrive together; reload once
      timer = window.setTimeout(() => loadAccount().catch(fail), 150);
    });
    const stopTickers = subscribe('tickers', (t: { symbol: string; price: number }) =>
      setList((all) => all.map((i) => i.symbol !== t.symbol ? i : {
        ...i, last_price: t.price, change_pct: (t.price / i.open_price - 1) * 100,
        high: Math.max(i.high, t.price), low: Math.min(i.low, t.price),
      })));
    const refresh = window.setInterval(() => loadList().catch(fail), 10000); // volume, VWAP

    return () => {
      stopOrders();
      stopTickers();
      window.clearTimeout(timer);
      window.clearInterval(refresh);
    };
  }, [loadAccount, loadList]);

  // Fill in the price once when a new symbol is picked.
  const ready = inst !== undefined;
  useEffect(() => {
    // A price clicked on the Order Book page arrives in the URL.
    if (inst) setPrice(params.get('price') ?? inst.last_price.toFixed(2));
    setMessage(undefined);
  }, [symbol, ready]);

  const currency = inst?.currency ?? 'USD';
  const unit = type === 'LIMIT' ? Number(price) : (inst?.last_price ?? 0);
  const value = unit * (Number(qty) || 0);

  const held = portfolio?.holdings.find((h) => h.symbol === symbol)?.quantity ?? 0;
  const selling = orders
    .filter((o) => o.symbol === symbol && o.side === 'SELL' && ['OPEN', 'PARTIALLY_FILLED'].includes(o.status))
    .reduce((sum, o) => sum + o.remaining_qty, 0);
  const cash = (portfolio?.available_cash ?? 0) * (currency === 'INR' ? INR_PER_USD : 1);
  const max = side === 'SELL' ? held - selling
    : unit > 0 ? Math.floor(cash / (unit * (1 + FEE_RATE))) : 0;

  async function submit() {
    setBusy(true);
    setMessage(undefined);
    try {
      const o = await api<Order>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          symbol, side, type, quantity: Number(qty),
          price: type === 'LIMIT' ? Number(price).toFixed(2) : null,
        }),
      });
      setMessage({ ok: true, text: `${o.order_id}: ${o.status.replace('_', ' ')}, filled ${o.executed_qty} of ${o.quantity}` });
      await loadAccount();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    try {
      await api(`/orders/${id}`, { method: 'DELETE' });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    await loadAccount();
  }

  const open = orders.filter((o) => ['OPEN', 'PARTIALLY_FILLED'].includes(o.status));
  const shown = list.filter((i) => `${i.symbol} ${i.name}`.toLowerCase().includes(filter.toLowerCase()));
  const input = 'w-full h-8 bg-canvas border border-border rounded-sm px-gutter-sm text-right font-mono text-mono-sm';

  return (
    <div className="-m-gutter-md h-[calc(100%+24px)] p-1 grid grid-cols-[260px_minmax(0,1fr)_300px] gap-1">
      <section className={`${panel} flex flex-col`}>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter ticker..."
          aria-label="Filter ticker" className="m-gutter-sm h-7 bg-canvas border border-border rounded-sm text-body-sm" />
        <div className="overflow-auto">
          {shown.map((i) => (
            <button key={i.symbol} type="button" onClick={() => setParams({ symbol: i.symbol })}
              className={`w-full flex justify-between px-gutter-md py-2 border-b border-border text-left hover:bg-surface-elevated ${
                i.symbol === symbol ? 'bg-surface-elevated border-l-2 border-l-primary' : ''}`}>
              <span>
                <span className="block text-title-sm">{i.symbol}</span>
                <span className="block text-body-sm text-on-surface-variant">{i.name}</span>
              </span>
              <span className="text-right font-mono text-mono-sm">
                <span className="block">{sign(i.currency)}{num(i.last_price)}</span>
                <span className={`block ${tone(i.change_pct)}`}>{i.change_pct >= 0 ? '+' : ''}{i.change_pct.toFixed(2)}%</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-rows-[65fr_35fr] gap-1 min-h-0">
        <section className={`${panel} flex flex-col`}>
          <header className="p-gutter-sm flex flex-wrap items-center gap-gutter-md font-mono text-mono-sm">
            <span className="font-headline text-headline-md">{symbol}</span>
            {inst && (
              <>
                <span className="text-kpi-md">{sign(currency)}{num(inst.last_price)}</span>
                <span className={tone(inst.change_pct)}>{inst.change_pct.toFixed(2)}%</span>
                <span>High {num(inst.high)}</span>
                <span>Low {num(inst.low)}</span>
                <span>Vol {inst.volume.toLocaleString('en-US')}</span>
                <span>VWAP {num(inst.vwap)}</span>
              </>
            )}
            <span className="ml-auto flex gap-1">
              {['1D', '1W', '1M', '3M', '1Y'].map((t) => (
                <button key={t} type="button" onClick={() => setTf(t)}
                  className={`px-2 py-0.5 rounded-sm border border-border ${t === tf ? 'bg-primary text-on-primary' : ''}`}>{t}</button>
              ))}
            </span>
          </header>
          <Chart symbol={symbol} tf={tf} price={inst?.last_price} />
        </section>

        <section className={`${panel} flex flex-col`}>
          <div className="flex gap-gutter-lg px-gutter-md border-b border-border text-label-md">
            {(['open', 'executed'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)}
                className={`py-2 border-b-2 ${tab === t ? 'border-primary' : 'border-transparent text-on-surface-variant'}`}>
                {t === 'open' ? `Open Orders (${open.length})` : 'Executed'}
              </button>
            ))}
          </div>
          <div className="overflow-auto">
            <table className="w-full font-mono text-mono-sm text-right">
              <thead className="text-on-surface-variant">
                <tr>
                  <th className="text-left px-gutter-md py-1">{tab === 'open' ? 'Order ID' : 'Trade ID'}</th>
                  <th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th>
                  <th className="pr-gutter-md">{tab === 'open' ? 'Action' : ''}</th>
                </tr>
              </thead>
              <tbody>
                {tab === 'open' && open.map((o) => (
                  <tr key={o.order_id} className="border-t border-border">
                    <td className="text-left px-gutter-md py-1">{o.order_id}</td>
                    <td>{o.symbol}</td>
                    <td className={o.side === 'BUY' ? 'text-bull' : 'text-bear'}>{o.side}</td>
                    <td>{o.remaining_qty}/{o.quantity}</td>
                    <td>{o.limit_price === null ? 'MKT' : num(o.limit_price)}</td>
                    <td className="pr-gutter-md">
                      <button type="button" onClick={() => cancel(o.order_id)} className="text-bear">Cancel</button>
                    </td>
                  </tr>
                ))}
                {tab === 'executed' && fills.slice(0, 50).map((f) => (
                  <tr key={`${f.trade_id}-${f.side}`} className="border-t border-border">
                    <td className="text-left px-gutter-md py-1">{f.trade_id}</td>
                    <td>{f.symbol}</td>
                    <td className={f.side === 'BUY' ? 'text-bull' : 'text-bear'}>{f.side}</td>
                    <td>{f.quantity}</td><td>{num(f.price)}</td><td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className={`${panel} p-gutter-md flex flex-col gap-gutter-md overflow-auto`}>
        <h2 className="text-headline-md">Order Entry</h2>
        <div className="grid grid-cols-2 gap-1">
          {(['BUY', 'SELL'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSide(s)}
              className={`h-8 rounded-sm text-title-sm ${side !== s ? 'bg-surface-elevated'
                : s === 'BUY' ? 'bg-bull text-on-bull' : 'bg-bear text-on-bear'}`}>{s}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 border-b border-border">
          {(['LIMIT', 'MARKET'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setType(t)}
              className={`py-1 text-label-md border-b-2 ${type === t ? 'border-primary' : 'border-transparent text-on-surface-variant'}`}>{t}</button>
          ))}
        </div>
        {type === 'LIMIT' && (
          <label className="text-label-md text-on-surface-variant">
            Limit price ({currency})
            <input type="number" step="0.01" min="0.01" value={price}
              onChange={(e) => setPrice(e.target.value)} className={input} />
          </label>
        )}
        <label className="text-label-md text-on-surface-variant">
          Quantity (max {max.toLocaleString('en-US')})
          <input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} className={input} />
        </label>
        <div className="grid grid-cols-4 gap-1">
          {[25, 50, 75, 100].map((p) => (
            <button key={p} type="button" onClick={() => setQty(String(Math.floor((max * p) / 100)))}
              className="h-7 rounded-sm border border-border text-mono-xs">{p}%</button>
          ))}
        </div>
        <dl className="border border-border rounded-sm p-gutter-sm grid grid-cols-2 gap-1 font-mono text-mono-sm">
          <dt>Estimated value</dt><dd className="text-right">{sign(currency)}{num(value)}</dd>
          <dt>Est. fee (2 bps)</dt><dd className="text-right">{sign(currency)}{num(value * FEE_RATE)}</dd>
          <dt>Available cash</dt><dd className="text-right">${num(portfolio?.available_cash ?? 0)}</dd>
        </dl>
        <button type="button" onClick={submit}
          disabled={busy || !inst || !(Number.isInteger(Number(qty)) && Number(qty) > 0) || !(unit > 0)}
          className={`h-10 rounded-sm text-title-sm disabled:opacity-40 ${side === 'BUY' ? 'bg-bull text-on-bull' : 'bg-bear text-on-bear'}`}>
          {side === 'BUY' ? 'Buy' : 'Sell'} {symbol}
        </button>
        {message && (
          <p role="status" className={`text-body-sm ${message.ok ? 'text-bull' : 'text-bear'}`}>{message.text}</p>
        )}
      </section>
    </div>
  );
}
