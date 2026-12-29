import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OverviewView } from './OverviewView';
import { AccountsView } from './AccountsView';
import { BudgetsView } from './BudgetsView';
import { PlanningView } from './PlanningView';
import { createTestSnapshot } from '@/test/fixtures';
import { computeMonthlySummary } from '@/lib/analytics';
import { formatCents } from '@/lib/money';

const charts = vi.hoisted(() => ({
  area: [] as { Day:string;Income:number;Expense:number }[],
  spark: [] as { day:string;Net:number }[],
}));
vi.mock('@/components/charts/lazy-ledger-charts', () => ({
  AreaChart: ({data}:{data:typeof charts.area}) => { charts.area=data;return null; },
  SparkAreaChart: ({data}:{data:typeof charts.spark}) => { charts.spark=data;return null; },
  BarChart:()=>null,DonutChart:()=>null,ChartBoundary:({children}:{children:ReactNode})=>children,
}));
vi.mock('@/components/aceternity', () => ({
  CardSpotlight:({children,className}:{children:ReactNode;className?:string})=><div className={className}>{children}</div>,
  BentoGrid:({children}:{children:ReactNode})=><div>{children}</div>,
  AnimatedNumber:({value,formatter}:{value:number;formatter:(n:number)=>string})=><span>{formatter(value)}</span>,
}));

// Radix's keyboard focus scroll is a real-browser API missing in jsdom.
const priorScroll=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'scrollIntoView');
beforeEach(()=>{Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:vi.fn()});});
afterEach(()=>{if(priorScroll)Object.defineProperty(HTMLElement.prototype,'scrollIntoView',priorScroll);else Reflect.deleteProperty(HTMLElement.prototype,'scrollIntoView');});

const fixture=()=>createTestSnapshot(new Date('2024-02-10T12:00:00Z'));
const accountProps={syncStatus:'local' as const,pendingCount:0,serverHealth:null,onForceSync:vi.fn(),onSaveAccount:vi.fn().mockResolvedValue(undefined),onDeleteAccount:vi.fn(),onUpdateSettings:vi.fn(),onRestoreSnapshot:vi.fn(),onResetWorkspace:vi.fn()};
const overview=(snapshot:ReturnType<typeof fixture>)=><OverviewView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2024,2,'2024-03-14')} onEditTransaction={vi.fn()} onOpenCreateTx={vi.fn()} onGoToAccounts={vi.fn()}/>;

it('passes every leap fiscal day to the actual charts, including prior omitted odd-index days',()=>{
 const s=fixture();s.settings.month_start_day=15;
 const tx=s.transactions[0], income=s.transactions.find(t=>t.kind==='Income')!;
 s.transactions=[{...tx,id:'expense',occurred_on:'2024-02-16',amount_cents:10001},{...income,id:'income',occurred_on:'2024-02-29',amount_cents:25099},{...tx,id:'last',occurred_on:'2024-03-14',amount_cents:777}];
 render(overview(s));
 expect(charts.area).toHaveLength(29);
 expect(charts.area[0].Day).toBe('02-15');
 expect(charts.area.find(d=>d.Day==='02-16')?.Expense).toBe(10001);
 expect(charts.area.find(d=>d.Day==='02-29')?.Income).toBe(25099);
 expect(charts.area.at(-1)).toEqual({Day:'03-14',Expense:777,Income:0});
 expect(charts.area.reduce((a,d)=>a+d.Expense,0)).toBe(10778);
 expect(charts.spark).toHaveLength(29);
 expect(charts.spark.at(-1)).toEqual({day:'03-14',Net:14321});
});

it('retains imported account and workspace currency codes and exact cents after an account edit',async()=>{
 const s=fixture();s.settings.default_currency='KWD';s.accounts[0].currency='jpy';s.accounts[1].currency='KWD';
 s.accounts[0].opening_balance_cents=Number.MAX_SAFE_INTEGER;s.transactions=[];
 render(<AccountsView snapshot={s} {...accountProps}/>);
 const defaultSelector=screen.getByRole('combobox',{name:'Default Currency'});
 expect(defaultSelector).toHaveTextContent('KWD');
 expect(defaultSelector).toHaveAccessibleDescription(/two decimal places.*does not convert/);
 expect(screen.getByText('Checking · jpy')).toBeInTheDocument();
 const exact=formatCents(Number.MAX_SAFE_INTEGER,'jpy');
 expect(screen.getByText(exact)).toHaveClass('vf-money-wrap');
 // All imported codes also remain available in workspace currency menu.
 fireEvent.keyDown(defaultSelector,{key:'ArrowDown'});
 expect(await screen.findByRole('option',{name:'jpy'})).toBeInTheDocument();
 expect(screen.getByRole('option',{name:'KWD'})).toBeInTheDocument();
 fireEvent.keyDown(screen.getByRole('listbox'),{key:'Escape'});
 await waitFor(()=>expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'Edit Test Checking'}));
 const dialog=screen.getByRole('dialog');
 const currency=within(dialog).getByRole('combobox',{name:'Currency'});
 expect(currency).toHaveTextContent('jpy');
 expect(currency).toHaveAccessibleDescription(/two decimal places.*No currency conversion/);
 expect(within(dialog).getByLabelText('Opening Balance')).toHaveValue('90071992547409.91');
 fireEvent.change(within(dialog).getByLabelText('Account Name'),{target:{value:'Renamed JPY'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Save Account'}));
 await waitFor(()=>expect(accountProps.onSaveAccount).toHaveBeenCalled());
 expect(accountProps.onSaveAccount.mock.calls.at(-1)?.[0]).toMatchObject({name:'Renamed JPY',currency:'jpy',opening_balance_cents:Number.MAX_SAFE_INTEGER});
});

it('preserves full max-cent text and explicit wrap hooks in actual overview and budget/goal cards',()=>{
 const s=fixture();s.transactions=[];s.accounts[0].opening_balance_cents=Number.MAX_SAFE_INTEGER;s.accounts[1].opening_balance_cents=0;
 s.categories[0].monthly_limit_cents=Number.MAX_SAFE_INTEGER;s.categories[0].rollover_enabled=false;s.categories[1].monthly_limit_cents=null;
 const exact=formatCents(Number.MAX_SAFE_INTEGER);
 const o=render(overview(s));
 expect(screen.getByText(exact).closest('.vf-money-wrap')).not.toBeNull();
 expect(screen.getByText(exact).closest('.vf-money-surface')).not.toBeNull();
 o.unmount();
 const b=render(<BudgetsView snapshot={s} summary={computeMonthlySummary(s,2024,2,'2024-02-28')} onSaveCategory={vi.fn()} onDeleteCategory={vi.fn()}/>);
 expect(screen.getByText('of '+exact)).toHaveClass('vf-money-wrap');
 b.unmount();
 s.goals[0].target_cents=Number.MAX_SAFE_INTEGER;s.goals[0].saved_cents=Number.MAX_SAFE_INTEGER-1;s.goals[0].monthly_contribution_cents=Number.MAX_SAFE_INTEGER;
 render(<PlanningView snapshot={s} onSaveGoal={vi.fn()} onDeleteGoal={vi.fn()} onSaveRule={vi.fn()} onDeleteRule={vi.fn()} onMaterializeRule={vi.fn()}/>);
 expect(screen.getByText('Target: '+exact)).toHaveClass('vf-money-wrap');
 expect(screen.getByText('Plan: '+exact+'/mo')).toHaveClass('vf-money-wrap');
});

it('uses scoped overview KPI grid with adaptive density without truncating exact figures',()=>{
 const normal=fixture();
 const compact=render(overview(normal));
 const grid=compact.container.querySelector('.vf-reserve-kpis')!;
 expect(grid).toHaveAttribute('data-vf-metric-density','compact');
 expect(grid).not.toHaveClass('grid-cols-1');
 expect(grid.children).toHaveLength(4);
 expect(grid.children[0]).toHaveClass('vf-reserve-balance');
 compact.unmount();
 const wide=fixture();
 wide.accounts.forEach(account=>{account.opening_balance_cents=0;});
 const source=wide.transactions.find(transaction=>transaction.kind==='Income')!;
 wide.transactions=[{...source,occurred_on:'2024-02-15',amount_cents:Number.MAX_SAFE_INTEGER}];
 const out=render(overview(wide));
 const wider=out.container.querySelector('.vf-reserve-kpis')!;
 expect(wider).toHaveAttribute('data-vf-metric-density','wide');
 expect(wider.children).toHaveLength(4);
 const income=within(wider.children[1] as HTMLElement);
 const amounts=income.getAllByText(formatCents(Number.MAX_SAFE_INTEGER));
 expect(amounts).toHaveLength(2);
 expect(amounts.every(node=>node.closest('.vf-money-wrap'))).toBe(true);
});
