import { render, screen } from '@testing-library/react';
import { it, expect } from 'vitest';
import { formatCents } from '@/lib/money';
import { ledgerChartAxis, exactLedgerAmountTooltip } from './ledger-axis';
it('retains full exact normal axis labels, reserves adequate label margin and scales very large units',()=>{
 const normal=ledgerChartAxis('USD',[0,550000,315000]);
 expect(normal.compact).toBe(false);expect(normal.format(500000)).toBe('$5,000.00');expect(normal.width).toBeGreaterThanOrEqual(90);
 const wide=ledgerChartAxis('USD',[Number.MAX_SAFE_INTEGER]);
 expect(wide.compact).toBe(true);expect(wide.format(Number.MAX_SAFE_INTEGER)).toMatch(/\$.*T/);
 expect(wide.exact(Number.MAX_SAFE_INTEGER)).toBe('$90,071,992,547,409.91');
 const foreign=ledgerChartAxis('AED',[500000]);
 expect(foreign.format(500000)).toBe(formatCents(500000,'AED'));
});
it('chart tooltip keeps full exact amount rather than using compact axis notation',()=>{
 const Tooltip=exactLedgerAmountTooltip('USD');
 render(<Tooltip active payload={[{name:'Income',dataKey:'Income',value:Number.MAX_SAFE_INTEGER}]} label="12-01"/>);
 expect(screen.getByText('Income')).toBeInTheDocument();expect(screen.getByText('$90,071,992,547,409.91')).toHaveClass('vf-money-wrap');
});
