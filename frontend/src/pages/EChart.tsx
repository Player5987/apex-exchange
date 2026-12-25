import * as echarts from 'echarts';
import { useEffect, useRef } from 'react';

/** A chart that redraws when `option` changes and resizes with its box. */
export default function EChart({ option }: { option: echarts.EChartsOption }) {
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
    chart.current?.setOption({ animation: false, ...option }, true);
  }, [option]);

  return <div ref={box} className="h-64 w-full" />;
}
