import { afterEach,expect,it,vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent,render,screen,within } from '@testing-library/react';
import { SpendingOutlook } from './SpendingOutlook';
import { OverviewView } from './OverviewView';
import { computeMonthlySummary } from '@/lib/analytics';
import { createTestSnapshot } from '@/test/fixtures';
vi.mock('@/components/charts/lazy-ledger-charts',()=>({AreaChart:()=>null,DonutChart:()=>null,SparkAreaChart:()=>null,ChartBoundary:({children}:{children:ReactNode})=>children}));
vi.mock('@/components/aceternity',()=>({CardSpotlight:({children,className}:{children:ReactNode;className?:string})=><div className={className}>{children}</div>,AnimatedNumber:({value,formatter}:{value:number;formatter:(n:number)=>string})=><span>{formatter(value)}</span>}));
const KEY='vaultflow-spending-outlook-start-v1',today=new Date(2027,0,2,12);
afterEach(()=>localStorage.removeItem(KEY));
it('defaults to current calendar month, persists explicit local start, keeps known commitments separate from unknown spending',()=>{
 const s=createTestSnapshot(today);s.transactions=[];s.recurring_rules=[{...s.recurring_rules[0],id:'synthetic',kind:'Expense',amount_cents:5000,template_merchant:'Scheduled power',account_id:s.accounts[0].id,category_id:s.categories[0].id,cadence:'Monthly',next_run_on:'2027-02-01',active:true,deleted_at:null}];
 const raw=JSON.stringify(s),view=render(<SpendingOutlook snapshot={s} today={today}/>);
 expect(screen.getByLabelText('Learn from month')).toHaveValue('2027-01');expect(screen.getByRole('status')).toHaveTextContent('no completed month');
 const feb=screen.getByRole('region',{name:'Feb 2027 spending outlook'});expect(within(feb).getByText('Unavailable')).toBeInTheDocument();expect(within(feb).getByText('$50.00')).toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Learn from month'),{target:{value:'2026-12'}});fireEvent.click(screen.getByRole('button',{name:'Apply'}));expect(localStorage.getItem(KEY)).toBe('2026-12');
 view.unmount();render(<SpendingOutlook snapshot={s} today={new Date(2027,1,2)}/>);expect(screen.getByLabelText('Learn from month')).toHaveValue('2026-12');expect(JSON.stringify(s)).toBe(raw);
});
it('identifies limited history without a misleading stable range',()=>{
 const s=createTestSnapshot(today);s.recurring_rules=[];s.transactions=[{...s.transactions[0],occurred_on:'2027-01-05',amount_cents:12345,deleted_at:null}];localStorage.setItem(KEY,'2027-01');
 render(<SpendingOutlook snapshot={s} today={new Date(2027,1,2)}/>);expect(screen.getByRole('status')).toHaveTextContent('Limited history: 1 observed completed month');expect(screen.queryByText(/Estimated range/)).not.toBeInTheDocument();expect(screen.getAllByText('About $123')).toHaveLength(3);
});

it('states overflow rather than claiming learning or precise estimates',()=>{
 const s=createTestSnapshot(today);s.recurring_rules=[];const tx={...s.transactions[0],occurred_on:'2027-01-05',amount_cents:Number.MAX_SAFE_INTEGER,deleted_at:null};s.transactions=[tx,{...tx,id:'synthetic-extra',amount_cents:1}];localStorage.setItem(KEY,'2027-01');
 render(<SpendingOutlook snapshot={s} today={new Date(2027,1,2)}/>);expect(screen.getByRole('status')).toHaveTextContent('Recorded history exceeds the supported exact amount range');expect(screen.getAllByText('History exceeds the supported amount range.')).toHaveLength(3);expect(screen.queryByText(/Estimated range:/)).not.toBeInTheDocument();
});

it('actual Overview recent activity separately badges unconfirmed expected entries, excludes them from actual sums and keeps manual pending behaviour',()=>{
 const s=createTestSnapshot(today);const sample={...s.transactions[0],occurred_on:'2027-01-02',status:'Pending' as const,amount_cents:9999};
 s.transactions=[{...sample,id:'expected-synthetic',merchant:'Expected bill synthetic',tags:['recurring','recurring-expected-v1']},{...sample,id:'manual-synthetic',merchant:'Manual pending synthetic',tags:[],amount_cents:4321}];s.recurring_rules=[];
 const summary=computeMonthlySummary(s,2027,1,'2027-01-02');expect(summary.total_expense_cents).toBe(4321);
 render(<OverviewView snapshot={s} summary={summary} onEditTransaction={vi.fn()} onOpenCreateTx={vi.fn()} onGoToAccounts={vi.fn()}/>);
 const expected=screen.getByRole('button',{name:/Expected bill synthetic/}),manual=screen.getByRole('button',{name:/Manual pending synthetic/});
 expect(within(expected).getByText('Expected',{exact:true})).toBeInTheDocument();expect(within(manual).queryByText('Expected',{exact:true})).not.toBeInTheDocument();
});
