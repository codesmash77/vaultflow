import { describe, expect, it } from 'vitest';
import { createTestSnapshot } from '@/test/fixtures';
import { defaultLedgerFilters as defaults, filterLedger } from '@/lib/ledger-filter';
const data = () => createTestSnapshot(new Date(Date.UTC(2026, 1, 10)));
describe('ledger refinement', () => {
 it('includes both sides of a transfer and excludes transfer placeholder categories', () => {
   const s = data(), transfer = s.transactions.find(t => t.kind === 'Transfer')!;
   expect(filterLedger(s,{...defaults,account:s.accounts[1].id}).map(t=>t.id)).toEqual([transfer.id]);
   expect(filterLedger(s,{...defaults,category:s.categories[2].id}).map(t=>t.kind)).toEqual(['Income']);
   expect(filterLedger(s,{...defaults,search:'Test Savings'}).map(t=>t.id)).toEqual([transfer.id]);
 });
 it('uses inclusive date bounds, meaningful order and no invalid-range results', () => {
   const s=data();
   expect(filterLedger(s,{...defaults,from:'2026-02-04',to:'2026-02-06'}).map(t=>t.merchant)).toEqual(['Bistro','Whole Foods']);
   expect(filterLedger(s,{...defaults,sort:'oldest',from:'2026-02-04',to:'2026-02-06'}).map(t=>t.merchant)).toEqual(['Whole Foods','Bistro']);
   expect(filterLedger(s,{...defaults,from:'2026-03-01',to:'2026-02-01'})).toEqual([]);
 });
 it('combines status, kind, tags and account without changing the snapshot', () => {
   const s=data(); s.transactions[2].status='Pending'; s.transactions[2].tags=['weekly']; s.transactions[3].deleted_at='2026-02-10T00:00:00Z';
   const before=JSON.stringify(s);
   expect(filterLedger(s,{...defaults,status:'Pending',kind:'Expense',search:'WEEKLY',account:s.accounts[0].id}).map(t=>t.merchant)).toEqual(['Whole Foods']);
   expect(filterLedger(s,{...defaults,search:'bistro'})).toEqual([]);
   expect(JSON.stringify(s)).toEqual(before);
 });
});
