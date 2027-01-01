import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {useBudgetStore} from './useBudgetStore';
import {loadLocalSnapshot,loadOutbox} from '@/lib/offline-db';
import {createTestSnapshot} from '@/test/fixtures';
import {assertLedgerBackup,serializeLedgerBackup} from '@/lib/backup';
import {computeAccountBalance,computeMonthlySummary} from '@/lib/analytics';
import {planCsvImport,exportTransactionsCsv} from '@/lib/csv';
import {ACCOUNT_KINDS,isAccountKind,type AccountKind} from '@/types/budget';
vi.mock('@/lib/mode',()=>({PORTFOLIO_MODE:true}));
it('preserves old kinds, Current and exact backup metadata, rejects unknown, and never converts a CSV by account name',()=>{
 const s=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));const old=structuredClone(s),kinds=[...ACCOUNT_KINDS];
 expect(kinds).toEqual(['Checking','Current','Savings','Credit','Cash','Investment']);for(const kind of kinds){expect(isAccountKind(kind)).toBe(true);const copy=structuredClone(s);copy.accounts[0].kind=kind;const raw=serializeLedgerBackup(copy),parsed=JSON.parse(raw);expect(()=>assertLedgerBackup(parsed)).not.toThrow();expect(JSON.stringify(parsed,null,2)).toBe(raw);}
 const invalid=structuredClone(s);invalid.accounts[0].kind='Unknown' as AccountKind;expect(()=>assertLedgerBackup(invalid)).toThrow(/ledger was not changed/);expect(s).toEqual(old);
 const current=structuredClone(s);current.accounts[0].kind='Current';const id=current.accounts[0].id,name=current.accounts[0].name;expect(computeAccountBalance(current.accounts[0],current.transactions)).toBe(computeAccountBalance(s.accounts[0],s.transactions));expect(computeMonthlySummary(current,2026,2,'2026-02-10')).toEqual(computeMonthlySummary(s,2026,2,'2026-02-10'));
 const csv=exportTransactionsCsv(current);expect(csv).toBe(exportTransactionsCsv(s));const plan=planCsvImport(',2026-02-14,Expense,Fixture,Food,'+name+',-12.50,USD,Cleared,',current,id);expect(plan.skippedRows).toEqual([]);expect(plan.accounts).toEqual([]);expect(plan.imported[0].account_id).toBe(id);expect(current.accounts[0].kind).toBe('Current');
 const empty={...current,accounts:[],transactions:[],recurring_rules:[]};const inferred=planCsvImport(',2026-02-14,Expense,Fixture,Food,Current,-12.50,USD,Cleared,',empty,'');expect(inferred.accounts[0].kind).toBe('Checking');
});
it('real fake-IndexedDB persisted Current create/edit/transaction references/restore lifecycle and unknown refusal without writes',async()=>{
 const hook=renderHook(()=>useBudgetStore());await waitFor(()=>expect(hook.result.current.hydrated).toBe(true),{timeout:10000});const s=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));s.accounts[0].kind='Current';const first=structuredClone(s);
 await act(async()=>hook.result.current.restoreSnapshot(s));expect((await loadLocalSnapshot())?.accounts[0].kind).toBe('Current');const id=s.accounts[0].id,balance=computeAccountBalance(s.accounts[0],s.transactions);
 const edit={...s.accounts[0],name:'Renamed Current',updated_at:new Date().toISOString()};await act(async()=>hook.result.current.upsertAccount(edit));const edited=await loadLocalSnapshot();expect(edited?.accounts.find(a=>a.id===id)).toMatchObject({kind:'Current',name:'Renamed Current'});expect(edited?.transactions).toEqual(first.transactions);expect(computeAccountBalance(edited!.accounts[0],edited!.transactions)).toBe(balance);expect(await loadOutbox()).toEqual([]);
 await expect(hook.result.current.upsertAccount({...edit,kind:'Unknown' as AccountKind})).rejects.toThrow(/supported account type/);expect(await loadLocalSnapshot()).toEqual(edited);
 const raw=serializeLedgerBackup(edited!);const reopened=JSON.parse(raw);await act(async()=>hook.result.current.restoreSnapshot(reopened));expect(await loadLocalSnapshot()).toEqual(reopened);hook.unmount();const restart=renderHook(()=>useBudgetStore());await waitFor(()=>expect(restart.result.current.hydrated).toBe(true),{timeout:10000});expect(restart.result.current.snapshot.accounts.find(a=>a.id===id)?.kind).toBe('Current');expect(restart.result.current.snapshot.transactions).toEqual(first.transactions);
},30000);
