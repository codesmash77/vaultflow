import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {useBudgetStore} from './useBudgetStore';
import {loadLocalSnapshot,loadOutbox} from '@/lib/offline-db';
import {planCsvImport} from '@/lib/csv';
vi.mock('@/lib/mode',()=>({PORTFOLIO_MODE:true}));
it('saves dependency graph and all rows atomically; invalid or duplicate batch leaves disk unchanged',async()=>{
 const {result}=renderHook(()=>useBudgetStore());await waitFor(()=>expect(result.current.hydrated).toBe(true),{timeout:10000});
 const p=planCsvImport(',2026-02-14,Expense,Test,Food,Checking,-12.50,USD,Cleared,\n,2026-02-15,Income,Pay,Salary,Checking,100,USD,Cleared,',result.current.snapshot,'');expect(p.skippedRows).toEqual([]);
 const deps={accounts:p.accounts,categories:p.categories,expectedAccountId:p.imported[0].account_id,expectedCurrency:p.currency,expectedAccountName:p.accountName,invalidRows:p.skippedRows.length,expectedRows:p.imported.length};
 await expect(result.current.batchImportTransactions([p.imported[0],{...p.imported[1],category_id:'missing'}],deps)).rejects.toThrow('Import category changed');expect(await loadLocalSnapshot()).toBeNull();
 await act(async()=>result.current.batchImportTransactions(p.imported,deps));const saved=await loadLocalSnapshot();expect(saved?.transactions).toHaveLength(2);expect(saved?.accounts).toHaveLength(1);expect(saved?.categories.every(c=>c.monthly_limit_cents===null)).toBe(true);expect(await loadOutbox()).toEqual([]);
 await expect(result.current.batchImportTransactions(p.imported,{...deps,accounts:[],categories:[]})).rejects.toThrow('ID already exists');expect(await loadLocalSnapshot()).toEqual(saved);
},30000);
