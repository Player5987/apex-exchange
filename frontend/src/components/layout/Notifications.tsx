import { useEffect, useState } from 'react';
import { subscribe } from '../../lib/wsClient';

interface Update { order_id: string; symbol: string; side: string; status: string; executed_qty: number }

export default function Notifications() {
  const [items, setItems] = useState<Update[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => subscribe('user_orders', (u: Update) => {
    setItems((all) => [u, ...all].slice(0, 20));
    setUnread((n) => n + 1);
  }), []);

  return (
    <div className="relative">
      <button type="button" aria-label="Notifications" onClick={() => { setOpen(!open); setUnread(0); }}
        className="px-1.5 py-1 border border-border rounded-sm">
        Alerts{unread > 0 && <span className="text-primary"> {unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-40 w-80 max-h-80 overflow-auto bg-surface border border-border rounded-md">
          {items.length === 0 && <p className="p-gutter-md">No order updates yet.</p>}
          {items.map((u, i) => (
            <p key={`${u.order_id}-${i}`} className="p-gutter-sm border-b border-border">
              {u.side} {u.symbol}: {u.status.replace('_', ' ')}, filled {u.executed_qty}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
