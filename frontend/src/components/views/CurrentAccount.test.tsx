import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {AccountsView} from './AccountsView';
import {TransactionDialog} from '@/components/dashboard/TransactionDialog';
import {createTestSnapshot} from '@/test/fixtures';
import {ACCOUNT_KINDS} from '@/types/budget';
vi.mock('@/components/aceternity',()=>({CardSpotlight:({children}:{children:React.ReactNode})=><div>{children}</div>}));
const priorScroll=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'scrollIntoView');
beforeEach(()=>{Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:vi.fn()});});
afterEach(()=>{if(priorScroll)Object.defineProperty(HTMLElement.prototype,'scrollIntoView',priorScroll);else Reflect.deleteProperty(HTMLElement.prototype,'scrollIntoView');});
const props=()=>({syncStatus:'local' as const,pendingCount:0,serverHealth:null,onForceSync:vi.fn(),onSaveAccount:vi.fn().mockResolvedValue(undefined),onDeleteAccount:vi.fn(),onUpdateSettings:vi.fn(),onRestoreSnapshot:vi.fn(),onResetWorkspace:vi.fn()});
async function selectCurrent(control:HTMLElement){fireEvent.keyDown(control,{key:'ArrowDown'});for(const kind of ACCOUNT_KINDS)expect(await screen.findByRole('option',{name:kind})).toBeInTheDocument();const option=screen.getByRole('option',{name:'Current'});fireEvent.click(option);await waitFor(()=>expect(control).toHaveTextContent('Current'));}
it('offers Current alongside all existing account types, defaults Checking, creates explicitly selected Current',async()=>{
 const s=createTestSnapshot(),p=props();render(<AccountsView snapshot={s} {...p}/>);fireEvent.click(screen.getByRole('button',{name:'Add Account'}));
 const d=screen.getByRole('dialog'),control=within(d).getByRole('combobox',{name:'Account Type'});expect(control).toHaveTextContent('Checking');
 fireEvent.change(within(d).getByLabelText('Account Name'),{target:{value:'Synthetic Current'}});await selectCurrent(control);fireEvent.click(within(d).getByRole('button',{name:'Create Account'}));await waitFor(()=>expect(p.onSaveAccount).toHaveBeenCalledTimes(1));
 expect(p.onSaveAccount.mock.calls[0][0]).toMatchObject({name:'Synthetic Current',kind:'Current'});expect(s.accounts[0].kind).toBe('Checking');
});
it('shows and edits a Current account with same ID, type, currency and cents',async()=>{
 const s=createTestSnapshot(),p=props();s.accounts[0].kind='Current';const original={...s.accounts[0]};
 render(<AccountsView snapshot={s} {...p}/>);expect(screen.getByText('Current · USD')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Edit '+original.name}));
 const d=screen.getByRole('dialog');expect(within(d).getByRole('combobox',{name:'Account Type'})).toHaveTextContent('Current');fireEvent.change(within(d).getByLabelText('Account Name'),{target:{value:'Renamed Current'}});
 fireEvent.click(within(d).getByRole('button',{name:'Save Account'}));await waitFor(()=>expect(p.onSaveAccount).toHaveBeenCalledTimes(1));expect(p.onSaveAccount.mock.calls[0][0]).toMatchObject({id:original.id,kind:'Current',currency:original.currency,opening_balance_cents:original.opening_balance_cents,name:'Renamed Current'});
});
it('first transaction can explicitly create Current; dependency ID is the exact transaction account',async()=>{
 const s=createTestSnapshot(),save=vi.fn().mockResolvedValue(undefined);
 render(<TransactionDialog open onOpenChange={vi.fn()} accounts={[]} categories={s.categories} currency="USD" onSave={save} onCreateAccount={vi.fn()} onCreateCategory={vi.fn()}/>);
 const control=screen.getByRole('combobox',{name:'Account Type'});expect(control).toHaveTextContent('Checking');await selectCurrent(control);
 fireEvent.change(screen.getByPlaceholderText('New account (e.g. Checking)'),{target:{value:'Synthetic Current'}});fireEvent.change(screen.getByLabelText(/Merchant/),{target:{value:'Synthetic expense'}});fireEvent.change(screen.getByLabelText(/Amount/),{target:{value:'12.50'}});
 fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));const [tx,deps]=save.mock.calls[0];expect(deps.account).toMatchObject({kind:'Current',name:'Synthetic Current',opening_balance_cents:0});expect(tx.account_id).toBe(deps.account.id);
});
