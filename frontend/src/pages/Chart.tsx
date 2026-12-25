import { createChart, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

interface Candle {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export default function Chart({ symbol, tf, price }: { symbol: string; tf: string; price?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const series = useRef<ISeriesApi<'Candlestick'>>();
  const last = useRef<Candle>();
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    const chart = createChart(box.current!, {
      autoSize: true,
      layout: { background: { color: '#07090D' }, textColor: '#8D9199', fontFamily: 'JetBrains Mono' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#1F2937' } },
      timeScale: { timeVisible: true, borderColor: '#1F2937' },
      rightPriceScale: { borderColor: '#1F2937' },
    });
    const candles = chart.addCandlestickSeries({
      upColor: '#00C875', downColor: '#F23645', borderVisible: false,
      wickUpColor: '#00C875', wickDownColor: '#F23645',
    });
    const volume = chart.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' } });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    series.current = candles;
    last.current = undefined;
    let gone = false;

    api<Candle[]>(`/market/candles/${symbol}?tf=${tf}`).then((data) => {
      if (gone) return;
      candles.setData(data);
      volume.setData(data.map((c) => ({
        time: c.time, value: c.volume, color: c.close >= c.open ? '#00C87555' : '#F2364555',
      })));
      chart.timeScale().fitContent();
      last.current = data[data.length - 1];
      setLoaded((n) => n + 1);
    });

    return () => {
      gone = true;
      series.current = undefined;
      chart.remove();
    };
  }, [symbol, tf]);

  // Move the newest candle with the live price.
  useEffect(() => {
    const c = last.current;
    if (!c || price === undefined) return;
    last.current = { ...c, close: price, high: Math.max(c.high, price), low: Math.min(c.low, price) };
    series.current?.update(last.current);
  }, [price, loaded]);

  return <div ref={box} className="flex-1 min-h-0" />;
}
