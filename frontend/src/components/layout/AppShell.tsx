import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { connect } from '../../lib/wsClient';
import { ROUTES } from '../../routes';
import { useExchangeStore } from '../../store/useExchangeStore';
import TopBar from './TopBar';

export default function AppShell() {
  const { pathname } = useLocation();
  const setStatus = useExchangeStore((s) => s.setStatus);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => connect(setStatus), [setStatus]);
  // Trade and Order Book need the width, so start collapsed there.
  useEffect(() => setCollapsed(pathname === '/trade' || pathname === '/order-book'), [pathname]);

  return (
    <div className="h-screen flex flex-col">
      <TopBar />
      <div className="flex flex-1 min-h-0">
        <aside
          className={`shrink-0 bg-surface border-r border-border flex flex-col justify-between py-gutter-md ${
            collapsed ? 'w-14' : 'w-[200px]'
          }`}
        >
          <nav className="flex flex-col gap-0.5">
            {ROUTES.map((r) => (
              <NavLink
                key={r.path}
                to={r.path}
                end
                title={r.label}
                className={({ isActive }) =>
                  `flex items-center gap-gutter-sm px-gutter-md py-2 border-l-2 text-label-md transition-colors duration-100 ${
                    isActive
                      ? 'border-primary bg-surface-elevated text-on-surface'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
                  }`
                }
              >
                <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">{r.icon}</span>
                {!collapsed && r.label}
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="material-symbols-outlined text-on-surface-variant hover:text-on-surface"
          >
            {collapsed ? 'chevron_right' : 'chevron_left'}
          </button>
        </aside>
        <main className="flex-1 min-w-0 overflow-auto p-gutter-md">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
