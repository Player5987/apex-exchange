import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';

interface Order {
  order_id: string; symbol: string; side: string; type: string; quantity: number;
  executed_qty: number; remaining_qty: number; limit_price: number | null;
  status: string; created_at: string;
}

const TABS = [
  ['ALL', 'All'], ['OPEN', 'Open'], ['PARTIALLY_FILLED', 'Partially Filled'],
  ['FILLED', 'Filled'], ['CANCELLED', 'Cancelled'],
];
const isOpen = (o: Order) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED';
const badge: Record<string, string> = {
  OPEN: 'bg-primary-container text-on-primary-container',
  PARTIALLY_FILLED: 'bg-amber-container text-on-amber-container',
  FILLED: 'bg-bull-container text-on-bull-container',
  CANCELLED: 'bg-surface-elevated text-on-surface-variant',
};

export default function MyOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState('ALL');
  const [search, setSearch] = useState('');
  const [side, setSide] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api<Order[]>('/orders').then(setOrders).catch((e: Error) => setError(e.message)),
    [],
  );

  useEffect(() => {
    load();
    let timer: number | undefined;
    const stop = subscribe('user_orders', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 150);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [load]);

  async function remove(path: string) {
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'DELETE' });
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
    setBusy(false);
  }

  // Search and side apply first, so the tab counts match what each tab shows.
  const matching = orders.filter((o) =>
    (!side || o.side === side) &&
    `${o.symbol} ${o.order_id}`.toLowerCase().includes(search.trim().toLowerCase()));
  const shown = matching.filter((o) => tab === 'ALL' || o.status === tab);
  const openCount = orders.filter(isOpen).length;
  const field = 'h-8 bg-canvas border-border rounded-sm text-body-sm py-0';

  return (
    <section className="bg-surface border border-border rounded-md">
      <div className="flex flex-wrap items-center gap-gutter-md p-gutter-md">
        <h1 className="text-headline-md">My Orders</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search orders"
          placeholder="Symbol or Order ID" className={`${field} ml-auto`} />
        <select value={side} onChange={(e) => setSide(e.target.value)} aria-label="Side" className={field}>
          <option value="">All sides</option>
          <option value="BUY">Buy</option>
          <option value="SELL">Sell</option>
        </select>
        <button type="button" disabled={busy || openCount === 0}
          onClick={() => remove('/orders')}
          className="h-8 px-gutter-md rounded-sm border border-bear text-bear text-label-md disabled:opacity-40">
          Cancel All Open ({openCount})
        </button>
      </div>

      <div className="flex gap-gutter-lg px-gutter-md border-b border-border text-label-md">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)}
            className={`py-2 border-b-2 ${tab === key ? 'border-primary' : 'border-transparent text-on-surface-variant'}`}>
            {label} ({matching.filter((o) => key === 'ALL' || o.status === key).length})
          </button>
        ))}
      </div>

      {error && <p role="alert" className="p-gutter-md text-bear text-body-sm">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full font-mono text-mono-sm text-right whitespace-nowrap">
          <thead className="text-on-surface-variant">
            <tr>
              <th className="text-left px-gutter-md py-2">Time</th>
              <th className="text-left">Order ID</th>
              <th>Symbol</th><th>Side</th><th>Type</th><th>Price</th>
              <th>Qty</th><th>Filled</th><th>Remaining</th><th>Status</th>
              <th className="pr-gutter-md">Action</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <tr key={o.order_id} className="border-t border-border hover:bg-surface-elevated">
                <td className="text-left px-gutter-md py-1.5">{new Date(o.created_at).toLocaleString('en-GB')}</td>
                <td className="text-left">{o.order_id}</td>
                <td>{o.symbol}</td>
                <td className={o.side === 'BUY' ? 'text-bull' : 'text-bear'}>{o.side}</td>
                <td>{o.type}</td>
                <td>{o.limit_price === null ? 'MKT' : o.limit_price.toFixed(2)}</td>
                <td>{o.quantity}</td>
                <td>{o.executed_qty}</td>
                <td>{o.remaining_qty}</td>
                <td><span className={`px-1.5 py-0.5 rounded-sm text-mono-xs ${badge[o.status]}`}>{o.status.replace('_', ' ')}</span></td>
                <td className="pr-gutter-md">
                  {isOpen(o) && (
                    <button type="button" disabled={busy} onClick={() => remove(`/orders/${o.order_id}`)}
                      className="text-bear">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="p-gutter-md text-on-surface-variant text-body-sm">No orders match.</p>}
      </div>
    </section>
  );
}
