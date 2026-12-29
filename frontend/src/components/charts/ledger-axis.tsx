import type { CustomTooltipProps } from '@tremor/react';
import { formatCents } from '@/lib/money';

// Chart axes are scale guides, not stored financial balances. Normal amounts
// retain the complete label; very large values use explicit currency + scale
// units to keep the chart readable on the narrowest phone. Tooltips and every
// ledger value always retain the full exact cent amount.
export function ledgerChartAxis(currency: string, values: readonly number[]) {
  const max = values.reduce((n, value) => Number.isSafeInteger(value) ? Math.max(n, Math.abs(value)) : n, 0);
  const extended = Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(max * 1.25));
  const exact = (n: number) => formatCents(Math.round(n), currency);
  const compact = Array.from(exact(extended)).length > 12;
  let scale: Intl.NumberFormat | undefined;
  if (compact) {
    try {
      scale = new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 2 });
    } catch { /* An unknown imported currency keeps its original code in exact text. */ }
  }
  const format = (n: number) => {
    if (!scale || !Number.isFinite(n)) return exact(n);
    // This is an approximate chart scale only, explicitly identified in the
    // description. No stored financial value or tooltip uses this formatter.
    return scale.format(n / 100);
  };
  const widest = Math.max(...[0, max, -max, extended, -extended].map(n => Array.from(format(n)).length));
  return { format, exact, compact: Boolean(scale), width: Math.max(76, Math.min(196, widest * 9 + 14)) };
}

export function exactLedgerAmountTooltip(currency: string) {
  return function ExactLedgerAmountTooltip({ active, payload, label }: CustomTooltipProps) {
    if (!active || !payload?.length) return null;
    const entries = payload.filter(item => item.type !== 'none' && typeof item.value === 'number' && Number.isSafeInteger(item.value));
    if (!entries.length) return null;
    return <div className="vf-exact-chart-tooltip rounded-lg border border-white/15 bg-zinc-950 p-2 text-xs text-zinc-100 shadow-xl" style={{maxWidth:'min(15rem, calc(100vw - 50px))',overflowWrap:'anywhere'}}>
      <p className="mb-1 font-semibold">{label}</p>
      {entries.map((item,i)=><div key={String(item.dataKey ?? item.name ?? i)} className="flex flex-wrap justify-between gap-x-2 gap-y-1">
        <span>{item.name}</span><strong className="vf-money-wrap tabular-nums">{formatCents(item.value as number,currency)}</strong>
      </div>)}
    </div>;
  };
}
