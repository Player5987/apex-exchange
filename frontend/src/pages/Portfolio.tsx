import type { EChartsOption } from 'echarts';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { subscribe } from '../lib/wsClient';
import EChart from './EChart';

interface Holding {
  symbol: string; quantity: number; currency: string; avg_cost: number; price: number;
  market_value: number; unrealized_pnl: number; day_pnl: number; weight_pct: number;
}
interface Point { date: string; value: number }
interface Data {
  total_value: number; cash: number; available_cash: number; invested_value: number;
  unrealized_pnl: number; day_pnl: number; holdings: Holding[];
  equity_curve: Point[]; daily_pnl: Point[];
}

const COLORS = ['#00B8D9', '#00C875', '#F59E0B', '#F23645', '#48D7F9', '#FFB877', '#3BE18B', '#FF8887'];
const CASH = '#8D9199';
const panel = 'bg-surface border border-border rounded-md p-gutter-md';
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (n: number) => `${n < 0 ? '-' : ''}$${num(Math.abs(n))}`;
const tone = (n: number) => (n >= 0 ? 'text-bull' : 'text-bear');

export default function Portfolio() {
  const [data, setData] = useState<Data>();
  const [view, setView] = useState<'equity' | 'pnl'>('equity');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const load = () => api<Data>('/portfolio')
      .then((d) => { setData(d); setError(''); })
      .catch((e: Error) => setError(e.message));
    load();
    const stop = subscribe('user_orders', load);
    const timer = window.setInterval(load, 3000); // prices move all the time
    return () => {
      stop();
      window.clearInterval(timer);
    };
  }, []);

  const history = useMemo<EChartsOption>(() => {
    const points = (view === 'equity' ? data?.equity_curve : data?.daily_pnl) ?? [];
    return {
      grid: { left: 70, right: 10, top: 10, bottom: 24 },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: points.map((p) => p.date.slice(5)) },
      yAxis: { type: 'value', scale: view === 'equity', splitLine: { lineStyle: { color: '#1F2937' } } },
      series: [view === 'equity'
        ? { type: 'line', symbol: 'none', color: '#00B8D9', areaStyle: { opacity: 0.15 }, data: points.map((p) => p.value) }
        : { type: 'bar', data: points.map((p) => ({ value: p.value, itemStyle: { color: p.value >= 0 ? '#00C875' : '#F23645' } })) }],
    };
  }, [data?.equity_curve, data?.daily_pnl, view]);

  if (!data) return <p className="text-body-sm">{error || 'Loading portfolio...'}</p>;

  const slices = [
    ...data.holdings.map((h, i) => ({ name: h.symbol, value: h.market_value, color: COLORS[i % COLORS.length] })),
    { name: 'Cash', value: data.cash, color: CASH },
  ];
  const donut: EChartsOption = {
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie', radius: ['60%', '85%'], label: { show: false },
      data: slices.map((s) => ({ name: s.name, value: s.value, itemStyle: { color: s.color } })),
    }],
  };

  const kpis = [
    { label: 'Total Portfolio Value', value: usd(data.total_value), note: '' },
    { label: 'Invested Value', value: usd(data.invested_value), note: `Unrealized ${usd(data.unrealized_pnl)}` },
    { label: 'Available Cash', value: usd(data.available_cash), note: '' },
    { label: 'Daily P&L', value: usd(data.day_pnl), note: '', color: tone(data.day_pnl) },
  ];

  return (
    <div className="flex flex-col gap-gutter-md">
      {error && <p role="alert" className="text-bear text-body-sm">{error}</p>}
      <div className="grid grid-cols-4 gap-gutter-md">
        {kpis.map((k) => (
          <div key={k.label} className={panel}>
            <p className="text-label-md text-on-surface-variant">{k.label}</p>
            <p className={`font-mono text-kpi-lg ${k.color ?? ''}`}>{k.value}</p>
            <p className={`font-mono text-mono-xs h-4 ${tone(data.unrealized_pnl)}`}>{k.note}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-gutter-md">
        <section className={panel}>
          <div className="flex justify-between">
            <h2 className="text-title-sm">{view === 'equity' ? 'Equity Curve' : 'Daily P&L'}</h2>
            <span className="flex gap-1 text-label-md">
              {(['equity', 'pnl'] as const).map((v) => (
                <button key={v} type="button" onClick={() => setView(v)}
                  className={`px-2 rounded-sm border border-border ${view === v ? 'bg-primary text-on-primary' : ''}`}>
                  {v === 'equity' ? 'Equity' : 'Daily P&L'}
                </button>
              ))}
            </span>
          </div>
          <EChart option={history} />
          <p className="text-label-xs text-on-surface-variant">Simulated: today's holdings applied to past prices.</p>
        </section>

        <section className={panel}>
          <h2 className="text-title-sm">Asset Allocation</h2>
          <div className="grid grid-cols-2 items-center gap-gutter-md">
            <EChart option={donut} />
            <table className="font-mono text-mono-sm">
              <tbody>
                {slices.map((s) => (
                  <tr key={s.name} className="border-b border-border">
                    <td className="py-1"><span className="inline-block w-2 h-2 mr-2" style={{ background: s.color }} />{s.name}</td>
                    <td className="text-right">{((s.value / data.total_value) * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className={`${panel} overflow-x-auto`}>
        <h2 className="text-title-sm pb-gutter-sm">Active Holdings</h2>
        <table className="w-full font-mono text-mono-sm text-right whitespace-nowrap">
          <thead className="text-on-surface-variant">
            <tr>
              <th className="text-left py-1">Symbol</th><th>Qty</th><th>Avg Cost</th><th>Price</th>
              <th>Value (USD)</th><th>Unrealized P&L</th><th>Day P&L</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            {data.holdings.map((h) => {
              const sign = h.currency === 'INR' ? '₹' : '$';
              return (
                <tr key={h.symbol} className="border-t border-border">
                  <td className="text-left py-1.5">{h.symbol}</td>
                  <td>{h.quantity.toLocaleString('en-US')}</td>
                  <td>{sign}{num(h.avg_cost)}</td>
                  <td>{sign}{num(h.price)}</td>
                  <td>{usd(h.market_value)}</td>
                  <td className={tone(h.unrealized_pnl)}>{usd(h.unrealized_pnl)}</td>
                  <td className={tone(h.day_pnl)}>{usd(h.day_pnl)}</td>
                  <td>
                    <button type="button" onClick={() => navigate(`/trade?symbol=${encodeURIComponent(h.symbol)}`)}
                      className="text-primary">Trade</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
