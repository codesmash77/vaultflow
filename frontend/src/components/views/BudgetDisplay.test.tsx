import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BudgetsView } from '@/components/views/BudgetsView';
import { OverviewView } from '@/components/views/OverviewView';
import { computeMonthlySummary } from '@/lib/analytics';
import { createTestSnapshot } from '@/test/fixtures';

// Chart rendering requires a browser layout engine. These tests isolate actual
// DOM labels, statuses and accessible budget progress, without pretending to
// verify painted chart geometry (a later browser gate will do that).
vi.mock('@/components/charts/lazy-ledger-charts', async () => ({
  BarChart: () => null, AreaChart: () => null, DonutChart: () => null, SparkAreaChart: () => null,
  ChartBoundary: ({children}: {children: React.ReactNode}) => children,
}));
vi.mock('@/components/aceternity', async () => ({
  CardSpotlight: ({children}: {children: React.ReactNode}) => <div>{children}</div>,
  BentoGrid: ({children}: {children: React.ReactNode}) => <div>{children}</div>,
  AnimatedNumber: ({value,formatter}: {value:number;formatter:(n:number)=>string}) => <span>{formatter(value)}</span>,
}));

const fixed=new Date(Date.UTC(2026,1,10));
const fixture=()=>createTestSnapshot(fixed);
const overview=(snapshot: ReturnType<typeof fixture>)=><OverviewView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onEditTransaction={vi.fn()} onOpenCreateTx={vi.fn()} onGoToAccounts={vi.fn()}/>;
const budgets=(snapshot: ReturnType<typeof fixture>)=><BudgetsView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onSaveCategory={vi.fn()} onDeleteCategory={vi.fn()}/>;

describe('budget UI',()=>{
 it('shows unbudgeted and explicit zero overspend differently and never adds a fake progress bar',()=>{
  const snapshot=fixture();
  snapshot.categories[0].monthly_limit_cents=null;
  snapshot.categories[1].monthly_limit_cents=0;
  render(budgets(snapshot));
  const grocery=screen.getByRole('heading',{name:'Groceries'}).parentElement!.parentElement!.parentElement!;
  const dining=screen.getByRole('heading',{name:'Dining'}).parentElement!.parentElement!.parentElement!;
  expect(within(grocery).getByText('No limit')).toBeInTheDocument();
  expect(within(grocery).getByText('Tracked without limit')).toBeInTheDocument();
  expect(within(dining).getByText('Over Budget')).toBeInTheDocument();
  expect(within(dining).getByText(/Spending exceeds the zero limit/)).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
 });
 it('positive configured envelope uses a labelled progress element with a defined value',()=>{
  const snapshot=fixture();
  snapshot.categories[1].monthly_limit_cents=null;
  render(budgets(snapshot));
  const progress=screen.getByRole('progressbar',{name:'Budget utilization for Groceries'});
  expect(progress).toHaveAttribute('aria-valuenow','30');
  expect(screen.getAllByRole('progressbar')).toHaveLength(1);
 });
 it('overview with no limits has no fictitious daily target or utilization percentage',()=>{
  const snapshot=fixture();
  snapshot.categories.forEach(cat=>{cat.monthly_limit_cents=null;});
  render(overview(snapshot));
  expect(screen.getByText('No limits set')).toBeInTheDocument();
  expect(screen.getByText('No budget limits set')).toBeInTheDocument();
  expect(screen.getByText('Unbudgeted spending: $372.50')).toBeInTheDocument();
  expect(screen.getByText(/No positive monthly budget target/)).toBeInTheDocument();
  expect(screen.queryByRole('progressbar',{name:'Configured budget utilization'})).not.toBeInTheDocument();
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
 });
 it('overview mixed limits computes only configured spending and includes explicit zero-limit alert',()=>{
  const snapshot=fixture();
  snapshot.categories[1].monthly_limit_cents=0;
  render(overview(snapshot));
  expect(screen.getByText('Dining exceeded its zero monthly limit.')).toBeInTheDocument();
  expect(screen.getByRole('progressbar',{name:'Configured budget utilization'})).toHaveAttribute('aria-valuenow','44');
  expect(screen.getByRole('slider',{name:'Inspect day in pacing tracker'})).toBeInTheDocument();
 });
});
