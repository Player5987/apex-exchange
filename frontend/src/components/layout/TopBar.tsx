import { useExchangeStore } from '../../store/useExchangeStore';
import CommandPalette from './CommandPalette';
import Notifications from './Notifications';

export default function TopBar() {
  const { connected, latencyMs } = useExchangeStore();
  const tone = connected
    ? 'bg-bull-container text-on-bull-container border-bull/30'
    : 'bg-amber-container text-on-amber-container border-amber/30';

  return (
    <header className="h-11 shrink-0 bg-surface border-b border-border px-gutter-md flex items-center justify-between gap-gutter-lg">
      <div className="flex items-center gap-gutter-md">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="18" height="18" rx="2" stroke="#00B8D9" strokeWidth="1.5" />
          <path d="M5 14L9 6L12 11L15 6" stroke="#00C875" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
        <span className="text-title-sm tracking-wider">APEX EXCHANGE</span>
        <span className="text-label-xs text-on-surface-variant hidden xl:inline">
          Precision Trading. Engineered Performance.
        </span>
      </div>
      <CommandPalette />
      <div className="flex items-center gap-gutter-md font-mono text-mono-xs">
        <span role="status" className={`px-2.5 py-1 rounded-sm border ${tone}`}>
          {connected
            ? `● MARKET OPEN${latencyMs === null ? '' : ` • ${latencyMs.toFixed(1)}ms`}`
            : '● RECONNECTING'}
        </span>
        <Notifications />
        <span className="px-1.5 py-1 rounded-sm bg-primary-container text-on-primary-container">T4</span>
        <span>TRADER-04</span>
      </div>
    </header>
  );
}
