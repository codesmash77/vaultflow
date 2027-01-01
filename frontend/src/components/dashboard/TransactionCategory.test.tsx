import { fireEvent,render,screen,waitFor } from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {TransactionDialog} from './TransactionDialog';
import {createTestSnapshot} from '@/test/fixtures';
import type {Category, Transaction} from '@/types/budget';

function setup(editing?:Transaction, categories?:Category[]) {
  const s=createTestSnapshot();
  const save=vi.fn().mockResolvedValue(undefined), close=vi.fn(), create=vi.fn();
  const props={open:true,onOpenChange:close,accounts:s.accounts,categories:categories??s.categories,currency:'USD',editing,onSave:save,onCreateAccount:vi.fn(),onCreateCategory:create};
  const result=render(<TransactionDialog {...props}/>);
  if(!editing){
    fireEvent.change(screen.getByLabelText(/Amount/),{target:{value:'12.34'}});
    fireEvent.change(screen.getByLabelText(/Merchant/),{target:{value:'Synthetic merchant'}});
  }
  return {s,save,close,create,result,props};
}
const chooseNew=()=>fireEvent.click(screen.getByRole('button',{name:'+ New category'}));
const name=(value:string)=>fireEvent.change(screen.getByLabelText('New category name'),{target:{value}});
it('creates atomic additional Expense category with existing options and preserves them',async()=>{
 const {s,save,create,close}=setup();
 chooseNew();name('  Books  ');fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 const [tx,deps]=save.mock.calls[0];
 expect(deps.category).toMatchObject({name:'Books',kind:'Expense',deleted_at:null});
 expect(tx.category_id).toBe(deps.category.id);expect(tx.amount_cents).toBe(1234);
 expect(create).not.toHaveBeenCalled();expect(close).toHaveBeenCalledWith(false);expect(s.categories).toHaveLength(3);
});
it('rejects duplicate and blank name without consuming form or creating a record',()=>{
 const {save}=setup();chooseNew();name('  GROCERIES  ');fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));
 expect(screen.getByRole('alert')).toHaveTextContent('already exists');expect(save).not.toHaveBeenCalled();
 name('   ');fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));
 expect(screen.getByRole('alert')).toHaveTextContent('Enter a category name');expect(save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Choose existing category'}));
 expect(screen.queryByLabelText('New category name')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));expect(save.mock.calls[0][1].category).toBeUndefined();
});
it('creates new Income category with existing Income option and clears stale Expense draft',async()=>{
 const {save}=setup();chooseNew();name('Discard this Expense draft');
 fireEvent.mouseDown(screen.getByRole('tab',{name:'Income'}),{button:0,ctrlKey:false});
 chooseNew();expect(screen.getByLabelText('New category name')).toHaveValue('');
 name('Groceries'); // A matching label in the other transaction type is allowed.
 fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][1].category).toMatchObject({name:'Groceries',kind:'Income'});
 expect(save.mock.calls[0][0].kind).toBe('Income');
});
it('edits a transaction into a newly created category without changing its id or original creation time',async()=>{
 const s=createTestSnapshot(),tx=s.transactions.find(t=>t.kind==='Expense')!;
 const {save}=setup(tx);chooseNew();name('Transport');fireEvent.click(screen.getByRole('button',{name:'Save Changes'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][0]).toMatchObject({id:tx.id,created_at:tx.created_at,category_id:save.mock.calls[0][1].category.id});
});
it('keeps first-category creation when no type-matching category exists',async()=>{
 const {save}=setup(undefined,[]);expect(screen.getByLabelText('New category name')).toBeVisible();
 name('First expense');fireEvent.click(screen.getByRole('button',{name:'Add Transaction'}));
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
 expect(save.mock.calls[0][1].category).toMatchObject({name:'First expense',kind:'Expense'});
});
