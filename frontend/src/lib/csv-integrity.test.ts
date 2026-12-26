import {describe,it,expect} from 'vitest';
import {createEmptySnapshot} from './seed';
import {createTestSnapshot} from '@/test/fixtures';
import {planCsvImport,validateCsvImportCommit,importTransactionsCsv,type CsvImportPlan} from './csv';
const header='id,occurred_on,kind,merchant,category,account,amount,currency,status,note';
const line=(opts:Partial<{id:string,date:string,kind:string,merchant:string,category:string,account:string,amount:string,currency:string,status:string,note:string}>={})=>{const v={id:'',date:'2026-02-14',kind:'Expense',merchant:'Fixture',category:'Food',account:'Checking',amount:'-12.50',currency:'USD',status:'Cleared',note:'',...opts};return Object.values(v).join(',');};
const deps=(p:CsvImportPlan)=>({accounts:p.accounts,categories:p.categories,expectedAccountId:p.imported[0].account_id,expectedAccountName:p.accountName,expectedCurrency:p.currency,invalidRows:p.skippedRows.length,expectedRows:p.imported.length});
describe('atomic CSV plan integrity',()=>{
 it('creates typed budget-free dependencies only as part of a single new snapshot',()=>{
   const base=createEmptySnapshot(),before=JSON.stringify(base),p=planCsvImport([header,line(),line({kind:'Income',category:'Payroll',amount:'50',merchant:'Pay'})].join('\n'),base,'');
   expect(p.skippedRows).toEqual([]);expect(p.accounts.map(a=>a.name)).toEqual(['Checking']);expect(p.categories.map(c=>[c.kind,c.monthly_limit_cents,c.rollover_enabled])).toEqual([['Expense',null,false],['Income',null,false]]);
   const next=validateCsvImportCommit(base,p.imported,deps(p));expect(next.transactions).toHaveLength(2);expect(next.accounts).toHaveLength(1);expect(next.categories).toHaveLength(2);expect(JSON.stringify(base)).toBe(before);
 });
 it('rejects ambiguous transfers, duplicate IDs including current and tombstones, invalid dates and currency/account/category type mismatches',()=>{
   const base=createTestSnapshot();const account=base.accounts[0];const duplicate=base.transactions[0].id; const arbitrary='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
   const rows=[header,line({account:account.name,kind:'Transfer'}),line({account:account.name,id:duplicate}),line({account:account.name,id:arbitrary}),line({account:account.name,id:arbitrary}),line({account:account.name,date:'2026-02-30'}),line({account:'Wrong account'}),line({account:account.name,currency:'AED'}),line({account:account.name,category:'Salary'}),line({account:account.name,status:'maybe'})];
   const p=planCsvImport(rows.join('\n'),base,account.id);expect(p.imported).toHaveLength(1);expect(p.skippedRows).toHaveLength(8);expect(()=>validateCsvImportCommit(base,p.imported,deps(p))).toThrow('Every CSV row');expect(p.skippedRows.map(x=>x.reason).join(' ')).toMatch(/destination.*Duplicate.*Duplicate.*date.*Account.*Currency.*wrong type.*status/i);
 });
 it('revalidates entire commit and leaves original untouched on changed currency or invalid second row',()=>{
   const base=createTestSnapshot(),a=base.accounts[0],before=JSON.stringify(base), p=planCsvImport([line({account:a.name,category:'Groceries'}),line({account:a.name,category:'Groceries',merchant:'Second'})].join('\n'),base,a.id);
   expect(p.skippedRows).toEqual([]);const invalid=[p.imported[0],{...p.imported[1],category_id:base.categories.find(c=>c.kind==='Income')!.id}];
   expect(()=>validateCsvImportCommit(base,invalid,deps(p))).toThrow('invalid account');expect(JSON.stringify(base)).toBe(before);
   expect(()=>validateCsvImportCommit({...base,accounts:base.accounts.map(x=>x.id===a.id?{...x,currency:'AED'}:x)},p.imported,deps(p))).toThrow('destination changed');
   expect(()=>validateCsvImportCommit(base,[p.imported[0],p.imported[0]],deps(p))).toThrow('ID already exists');
 });
 it('retains quoted commas/escaped quotes and multiline notes, rejects malformed unclosed quotes',()=>{
   const b=createEmptySnapshot(),p=planCsvImport(line({merchant:'"Bistro, ""North"""',note:'"first\nsecond"'}),b,'');expect(p.skippedRows).toEqual([]);expect(p.imported[0].merchant).toBe('Bistro, "North"');expect(p.imported[0].note).toBe('first\nsecond');
   expect(planCsvImport(line({note:'"broken'}),b,'').skippedRows[0].reason).toBe('Unclosed CSV quote');
   const legacy=importTransactionsCsv(line({kind:'',amount:'7.50'}),'account','category',new Map());expect(legacy.imported[0].kind).toBe('Income');
 });
 it('rejects malformed grouped CSV amount instead of relabeling, and accepts quoted valid thousands groups',()=>{
   const b=createEmptySnapshot();const bad=planCsvImport(line({amount:'"1,23"'}),b,'');expect(bad.imported).toHaveLength(0);expect(bad.skippedRows[0].reason).toContain('Commas are for valid thousands grouping');
   const valid=planCsvImport(line({amount:'"-1,234.56"'}),b,'');expect(valid.skippedRows).toEqual([]);expect(valid.imported[0].amount_cents).toBe(123456);
 });

});
