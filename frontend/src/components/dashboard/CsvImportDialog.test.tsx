import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {createEmptySnapshot} from '@/lib/seed';
import {CsvImportDialog} from './CsvImportDialog';
it('blocks any invalid row from reaching the store, then submits one atomic plan when fixed',async()=>{
 const onImport=vi.fn().mockResolvedValue(undefined),onOpenChange=vi.fn();render(<CsvImportDialog open snapshot={createEmptySnapshot()} onImport={onImport} onOpenChange={onOpenChange}/>);
 const text=screen.getByPlaceholderText(/uuid,2026/),valid=',2026-02-14,Expense,Fixture,Food,Checking,-12.50,USD,Cleared,',bad=',2026-02-30,Expense,Bad,Food,Checking,-2,USD,Cleared,';
 fireEvent.change(text,{target:{value:valid+'\n'+bad}});expect(screen.getByRole('button',{name:'Import 1 Rows'})).toBeDisabled();expect(screen.getByText(/Invalid calendar date/)).toBeVisible();expect(onImport).not.toHaveBeenCalled();
 fireEvent.change(text,{target:{value:valid}});expect(screen.getByText(/without budget limits/)).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Import 1 Rows'}));await waitFor(()=>expect(onImport).toHaveBeenCalledTimes(1));
 const [rows,dependencies]=onImport.mock.calls[0];expect(rows).toHaveLength(1);expect(dependencies.accounts[0].opening_balance_cents).toBe(0);expect(dependencies.categories[0].monthly_limit_cents).toBeNull();expect(onOpenChange).toHaveBeenCalledWith(false);
});
