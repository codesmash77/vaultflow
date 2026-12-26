import { expect, it } from 'vitest';
import { assertLedgerBackup, serializeLedgerBackup } from '@/lib/backup';
import { createTestSnapshot } from '@/test/fixtures';

it('accepts a complete exported snapshot and rejects incomplete or invalid amounts', () => {
  const snapshot = createTestSnapshot();
  expect(() => assertLedgerBackup(JSON.parse(JSON.stringify(snapshot)))).not.toThrow();
  expect(() => assertLedgerBackup({ ...snapshot, goals: undefined })).toThrow('ledger was not changed');
  expect(() => assertLedgerBackup({ ...snapshot, transactions: [{ ...snapshot.transactions[0], amount_cents: 0.5 }] })).toThrow();
});


it('rejects live orphan account/category, wrong category type and cross-currency transfers without mutation',()=>{
  const fresh=()=>createTestSnapshot(new Date('2026-02-10T00:00:00Z'));
  const cases:[(s:ReturnType<typeof fresh>)=>void,string][]=[
    [s=>{s.transactions[0].account_id='missing'},'missing or deleted source account'],
    [s=>{s.transactions[0].category_id='missing'},'wrong-type category'],
    [s=>{s.transactions[0].category_id=s.categories.find(c=>c.kind==='Income')!.id},'wrong-type category'],
    [s=>{s.transactions.find(t=>t.kind==='Transfer')!.transfer_account_id='missing'},'destination account'],
    [s=>{s.accounts[1].currency='AED'},'different currencies'],
    [s=>{s.recurring_rules[0].account_id='missing'},'recurring rule refers to a missing'],
    [s=>{s.recurring_rules[0].kind='Transfer'},'recurring transfer has no destination'],
  ];
  for(const [mutate,reason] of cases){const snapshot=fresh();mutate(snapshot);const before=JSON.stringify(snapshot);expect(()=>assertLedgerBackup(snapshot)).toThrow(reason);expect(JSON.stringify(snapshot)).toBe(before);}
});

it('accepts legitimate legacy transfer placeholder and archived history; ignores tombstone links without deleting them',()=>{
 const s=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));
 s.accounts[1].archived=true; s.accounts[1].currency='usd';
 const transfer=s.transactions.find(t=>t.kind==='Transfer')!;transfer.category_id=transfer.account_id;
 const tombstone={...s.transactions[0],id:'legacy-deleted-row',account_id:'removed-account',category_id:'removed-category',deleted_at:s.server_time};s.transactions.push(tombstone);
 const inactive={...s.recurring_rules[0],id:'legacy-inactive-rule',account_id:s.accounts[1].id,active:false};s.recurring_rules.push(inactive);
 s.recurring_rules.push({...inactive,id:'legacy-inactive-transfer',kind:'Transfer',category_id:'legacy-placeholder'});
 const before=JSON.stringify(s);expect(()=>assertLedgerBackup(s)).not.toThrow();expect(JSON.stringify(s)).toBe(before);
});


it('preserves exact valid JSON serialization and rejects nonfinite legacy values without mutation',()=>{
  const clean=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));
  expect(serializeLedgerBackup(clean)).toBe(JSON.stringify(clean,null,2));
  for(const invalid of [Number.NaN,Infinity,-Infinity]) {
    const fixture=structuredClone(clean); fixture.accounts[0].opening_balance_cents=invalid;
    const before=structuredClone(fixture);
    expect(()=>serializeLedgerBackup(fixture)).toThrow(/No file was exported and your ledger was not changed/);
    expect(fixture).toEqual(before);
  }
  const finiteLegacy=structuredClone(clean);finiteLegacy.categories[0].monthly_limit_cents=0.25;
  expect(serializeLedgerBackup(finiteLegacy)).toBe(JSON.stringify(finiteLegacy,null,2));
});
