import { lazy, Suspense, type ReactNode } from 'react';

const loadCharts = () => import('./LedgerCharts');

export const AreaChart = lazy(() => loadCharts().then(m => ({ default: m.AreaChart })));
export const BarChart = lazy(() => loadCharts().then(m => ({ default: m.BarChart })));
export const BarList = lazy(() => loadCharts().then(m => ({ default: m.BarList })));
export const ProgressBar = lazy(() => loadCharts().then(m => ({ default: m.ProgressBar })));
export const Tracker = lazy(() => loadCharts().then(m => ({ default: m.Tracker })));
export const DonutChart = lazy(() => loadCharts().then(m => ({ default: m.DonutChart })));
export const SparkAreaChart = lazy(() => loadCharts().then(m => ({ default: m.SparkAreaChart })));

export function ChartBoundary({ height, children }: { height: string; children: ReactNode }) {
  return <Suspense fallback={<div className={height} aria-hidden="true" />}>{children}</Suspense>;
}
