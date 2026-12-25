import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { ROUTES } from '../../routes';

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [symbols, setSymbols] = useState<{ symbol: string; name: string }[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches('input, select, textarea');
      if (((e.ctrlKey || e.metaKey) && e.key === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault();
        setText('');
        setOpen(true);
      } else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) api<{ symbol: string; name: string }[]>('/market/watchlist').then(setSymbols).catch(() => {});
  }, [open]);

  const items = [
    ...symbols.map((s) => ({ label: `${s.symbol} · ${s.name}`, to: `/trade?symbol=${s.symbol}` })),
    ...ROUTES.map((r) => ({ label: `Go to ${r.label}`, to: r.path })),
  ].filter((i) => i.label.toLowerCase().includes(text.toLowerCase())).slice(0, 8);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <>
      <button type="button" onClick={() => { setText(''); setOpen(true); }}
        className="h-7 w-80 px-gutter-sm flex justify-between items-center bg-canvas border border-border rounded-sm text-body-sm text-on-surface-variant">
        <span>Search symbol or page...</span><kbd className="font-mono text-mono-xs">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-canvas/80 flex justify-center items-start pt-24" onClick={() => setOpen(false)}>
          <div className="w-[480px] bg-surface border border-border rounded-md" onClick={(e) => e.stopPropagation()}>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Command"
              onKeyDown={(e) => e.key === 'Enter' && items[0] && go(items[0].to)}
              className="w-full bg-canvas border-border text-body-sm" />
            {items.map((i) => (
              <button key={i.to} type="button" onClick={() => go(i.to)}
                className="block w-full text-left px-gutter-md py-2 text-body-sm hover:bg-surface-elevated">{i.label}</button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
