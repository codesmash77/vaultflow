import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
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
 it('withholds overflow summaries and charts while preserving all budget category controls',()=>{
  const snapshot=fixture();snapshot.transactions[1].amount_cents=Number.MAX_SAFE_INTEGER;snapshot.transactions.push({...snapshot.transactions[1],id:'overflow',amount_cents:2});
  const o=render(overview(snapshot));expect(screen.getByText('Overview totals unavailable')).toBeVisible();expect(screen.queryByText('Monthly Income')).not.toBeInTheDocument();o.unmount();
  render(budgets(snapshot));expect(screen.getByText(/Budget totals and projections are unavailable/)).toBeVisible();expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'New Category'})).toBeEnabled();const edit=screen.getAllByRole('button',{name:/^Edit$/})[0];fireEvent.click(edit);expect(screen.getByRole('dialog')).toBeVisible();
 });

 it('rejects malformed dot-only or incorrect grouping instead of saving a zero budget',()=>{
  const snapshot=fixture(),onSaveCategory=vi.fn();render(<BudgetsView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onSaveCategory={onSaveCategory} onDeleteCategory={vi.fn()}/>);
  fireEvent.click(screen.getAllByRole('button',{name:/^Edit$/})[0]);const input=screen.getByLabelText(/Monthly Limit/);
  for(const amount of ['.','1,23']){fireEvent.change(input,{target:{value:amount}});fireEvent.click(screen.getByRole('button',{name:'Save Changes'}));expect(screen.getAllByText(/Commas are for valid thousands grouping/).length).toBeGreaterThan(0);expect(onSaveCategory).not.toHaveBeenCalled();}
 });


 it.each([Number.MAX_SAFE_INTEGER+1, 1.25, -1])('preserves invalid old budget %s until explicit replacement', async (stored)=>{
  const snapshot=fixture(), onSaveCategory=vi.fn().mockResolvedValue(undefined);
  snapshot.categories[0].monthly_limit_cents=stored;
  render(<BudgetsView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onSaveCategory={onSaveCategory} onDeleteCategory={vi.fn()}/>);
  expect(screen.getByText(/Budget totals and projections are unavailable/)).toBeVisible();
  const e=screen.getByRole('heading',{name:'Groceries'}).parentElement!.parentElement!.parentElement!;
  fireEvent.click(within(e).getByRole('button',{name:'Edit'}));
  const dialog=screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Category Name'),{target:{value:'Renamed Groceries'}});
  expect(within(dialog).getByLabelText(/Monthly Limit/)).toHaveValue('');
  fireEvent.click(within(dialog).getByRole('button',{name:'Save Changes'}));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('saved budget limit is invalid');
  expect(onSaveCategory).not.toHaveBeenCalled();
  expect(snapshot.categories[0].monthly_limit_cents).toBe(stored);
  fireEvent.click(within(dialog).getByRole('button',{name:'Use no limit instead'}));
  fireEvent.click(within(dialog).getByRole('button',{name:'Save Changes'}));
  await waitFor(()=>expect(onSaveCategory).toHaveBeenCalledWith(expect.objectContaining({id:snapshot.categories[0].id,name:'Renamed Groceries',monthly_limit_cents:null})));
  expect(snapshot.categories[0].monthly_limit_cents).toBe(stored);
 });


 it('accepts explicit zero as a deliberate correction rather than no limit',async()=>{
  const snapshot=fixture(),onSaveCategory=vi.fn().mockResolvedValue(undefined);
  snapshot.categories[0].monthly_limit_cents=Number.MAX_SAFE_INTEGER+1;
  render(<BudgetsView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onSaveCategory={onSaveCategory} onDeleteCategory={vi.fn()}/>);
  const card=screen.getByRole('heading',{name:'Groceries'}).parentElement!.parentElement!.parentElement!;
  fireEvent.click(within(card).getByRole('button',{name:'Edit'}));
  const dialog=screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/Monthly Limit/),{target:{value:'0'}});
  fireEvent.click(within(dialog).getByRole('button',{name:'Save Changes'}));
  await waitFor(()=>expect(onSaveCategory).toHaveBeenCalledWith(expect.objectContaining({monthly_limit_cents:0})));
 });
});

it('labels exact active default-currency balance accounts and opens the real accounts route without mutating records', () => {
 const snapshot=fixture(),navigate=vi.fn();snapshot.accounts[0].currency='USD';snapshot.accounts[1].currency='AED';
 snapshot.accounts.push({...snapshot.accounts[0],id:'archived-balance-account',archived:true});
 snapshot.transactions=[];snapshot.settings.default_currency='USD';
 const before=structuredClone(snapshot);
 render(<OverviewView snapshot={snapshot} summary={computeMonthlySummary(snapshot,2026,2,'2026-02-10')} onEditTransaction={vi.fn()} onOpenCreateTx={vi.fn()} onGoToAccounts={navigate}/>);
 const button=screen.getByRole('button',{name:'View account balances'});
 expect(button).toHaveTextContent('1 active USD account');
 fireEvent.click(button);expect(navigate).toHaveBeenCalledTimes(1);expect(snapshot).toEqual(before);
});
