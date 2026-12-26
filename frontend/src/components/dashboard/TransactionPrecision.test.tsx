import { fireEvent,render,screen,waitFor } from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import { TransactionDialog } from './TransactionDialog';
import { createTestSnapshot } from '@/test/fixtures';
it('keeps every cent when editing the description of a maximum safe-cent record',async()=>{
 const s=createTestSnapshot();const tx={...s.transactions.find(t=>t.kind==='Expense')!,amount_cents:Number.MAX_SAFE_INTEGER};const save=vi.fn().mockResolvedValue(undefined);
 render(<TransactionDialog open onOpenChange={vi.fn()} accounts={s.accounts} categories={s.categories} currency="USD" editing={tx} onSave={save} onCreateAccount={vi.fn()} onCreateCategory={vi.fn()}/>);
 expect(screen.getByLabelText(/Amount/)).toHaveValue('90071992547409.91');fireEvent.change(screen.getByLabelText(/Merchant/),{target:{value:'Changed label'}});fireEvent.click(screen.getByRole('button',{name:'Save Changes'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0][0].amount_cents).toBe(Number.MAX_SAFE_INTEGER);
});

it('does not silently change a decimal-comma entry to a larger amount',()=>{
 const s=createTestSnapshot();const tx=s.transactions.find(t=>t.kind==='Expense')!;const save=vi.fn();
 render(<TransactionDialog open onOpenChange={vi.fn()} accounts={s.accounts} categories={s.categories} currency="USD" editing={tx} onSave={save} onCreateAccount={vi.fn()} onCreateCategory={vi.fn()}/>);
 fireEvent.change(screen.getByLabelText(/Amount/),{target:{value:'1,23'}});fireEvent.click(screen.getByRole('button',{name:'Save Changes'}));
 expect(screen.getByText(/Commas are for valid thousands grouping/)).toBeVisible();expect(save).not.toHaveBeenCalled();
});
