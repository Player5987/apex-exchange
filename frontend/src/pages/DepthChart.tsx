import * as echarts from 'echarts';
import { useEffect, useRef } from 'react';

export interface Level { price: number; qty: number; order_count: number; cumulative_qty: number }

export default function DepthChart({ bids, asks }: { bids: Level[]; asks: Level[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts>();

  useEffect(() => {
    chart.current = echarts.init(box.current!);
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      chart.current?.dispose();
    };
  }, []);

  useEffect(() => {
    const area = (name: string, color: string, step: 'start' | 'end', levels: Level[]) => ({
      name, type: 'line' as const, step, symbol: 'none', color,
      areaStyle: { opacity: 0.2 },
      data: levels.map((l) => [l.price, l.cumulative_qty]).sort((a, b) => a[0] - b[0]),
    });
    chart.current?.setOption({
      animation: false,
      grid: { left: 50, right: 10, top: 10, bottom: 24 },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'value', scale: true, splitLine: { show: false } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#1F2937' } } },
      series: [area('Bids', '#00C875', 'start', bids), area('Asks', '#F23645', 'end', asks)],
    });
  }, [bids, asks]);

  return <div ref={box} className="flex-1 min-h-0" />;
}
