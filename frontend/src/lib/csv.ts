import { EXPECTED_RECURRING_TAG, isUnconfirmedExpected } from '@/lib/expected-recurring';
import { AMOUNT_INPUT_HELP, parseMoneyToCents } from '@/lib/money';
import type { Account, Category, LedgerSnapshot, Transaction, TransactionStatus } from '@/types/budget';

export const MAX_CSV_INPUT_BYTES = 2 * 1024 * 1024;

function csvEscape(value: string): string {
  if (/[,"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Preserve numeric export cells as numbers and keep untrusted text literal in spreadsheets.
function spreadsheetText(value: string): string {
  return csvEscape(/^[\t\r\n]|^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value);
}

export function exportTransactionsCsv(snapshot: LedgerSnapshot): string {
  const accounts = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const categories = new Map(snapshot.categories.map((c) => [c.id, c.name]));

  const lines = ['id,occurred_on,kind,merchant,category,account,amount,currency,status,note'];
  for (const tx of snapshot.transactions) {
    if (tx.deleted_at) continue;
    const category = categories.get(tx.category_id) ?? 'Uncategorized';
    const account = accounts.get(tx.account_id);
    const sign = tx.kind === 'Expense' ? '-' : '';
    const whole = Math.floor(Math.abs(tx.amount_cents) / 100);
    const frac = String(Math.abs(tx.amount_cents) % 100).padStart(2, '0');
    const amount = `${sign}${whole}.${frac}`;

    lines.push(
      [
        spreadsheetText(tx.id),
        spreadsheetText(tx.occurred_on),
        tx.kind,
        spreadsheetText(tx.merchant),
        spreadsheetText(category),
        spreadsheetText(account?.name ?? 'Unknown account'),
        amount,
        spreadsheetText(account?.currency ?? 'UNKNOWN'),
        isUnconfirmedExpected(tx)?'Expected':tx.status,
        spreadsheetText(tx.note),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}


export interface CsvIssue { line: number; reason: string }
interface CsvRow { line: number; fields: string[] }
export interface CsvImportResult { imported: Transaction[]; skippedRows: CsvIssue[] }
export interface CsvImportPlan extends CsvImportResult { accounts: Account[]; categories: Category[]; accountName: string; currency: string }
export interface CsvImportDependencies { accounts: Account[]; categories: Category[]; expectedAccountId:string; expectedAccountName:string; expectedCurrency:string; invalidRows:number; expectedRows:number }

// Bound input, support quoted comma/newline/escaped quotes, and fail closed on malformed quoting.
function parseRows(text: string): { rows: CsvRow[]; issues: CsvIssue[] } {
  if (new TextEncoder().encode(text).length > MAX_CSV_INPUT_BYTES) return {rows:[],issues:[{line:1,reason:'CSV imports must be 2 MB or less.'}]};
  const rows: CsvRow[]=[]; const issues: CsvIssue[]=[];
  let fields: string[]=[]; let field=''; let quoted=false; let closed=false; let line=1; let start=1; let bad=false;
  const finishField=()=>{ fields.push(field.trim());field='';closed=false; };
  const finishRow=()=>{ finishField();if(fields.some(Boolean)){if(bad) issues.push({line:start,reason:'Invalid CSV quoting'}); else rows.push({line:start,fields});} fields=[];bad=false; };
  const input=text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
  for(let i=0;i<input.length;i++){
    const ch=input[i];
    if(quoted){if(ch==='"'){if(input[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else{field+=ch;if(ch==='\n')line++;}continue;}
    if(ch==='\n'||ch==='\r'){ finishRow();line++;start=line;continue; }
    if(ch===','){finishField();continue;}
    if(ch==='"'){if(field.trim()||closed){bad=true;}else{field='';quoted=true;}continue;}
    if(closed && !/\s/.test(ch))bad=true;
    field+=ch;
  }
  if(quoted){issues.push({line:start,reason:'Unclosed CSV quote'});}else if(fields.length||field)finishRow();
  if(rows[0]?.fields[0]?.toLowerCase()==='id'&&rows[0]?.fields[1]?.toLowerCase()==='occurred_on')rows.shift();
  return {rows,issues};
}
export function validCsvDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
const key=(v:string)=>v.trim().toLocaleLowerCase('en-US');
const validId=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

type RowResolver = (cols:string[], kind:'Income'|'Expense') => {accountId:string;categoryId:string;currency?:string};
function resolveRows(text:string,resolve:RowResolver,nowIso:string,existingIds:Set<string>=new Set()):CsvImportResult {
  const parsed=parseRows(text), imported:Transaction[]=[]; const skippedRows=[...parsed.issues]; const seen=new Set(existingIds);
  for(const {line,fields:c} of parsed.rows){
    try {
      if(c.length<7||c.length>10)throw new Error('Expected 7–10 VaultFlow CSV columns');
      if(!validCsvDate(c[1]))throw new Error('Invalid calendar date');
      const cents=parseMoneyToCents(c[6]);if(cents===null||cents===0)throw new Error(`Invalid amount. ${AMOUNT_INPUT_HELP}`);
      const raw=key(c[2]);if(raw==='transfer')throw new Error('CSV transfers have no destination account. Use JSON backup or enter a transfer manually.');
      if(raw&&raw!=='expense'&&raw!=='income')throw new Error('Unknown transaction kind');
      const kind=raw==='income'||(!raw&&cents>0)?'Income':'Expense';
      if(kind==='Income'&&cents<0)throw new Error('Income cannot have a negative amount');
      const statusRaw=key(c[8]??'');if(statusRaw&&statusRaw!=='cleared'&&statusRaw!=='pending'&&statusRaw!=='expected')throw new Error('Unknown transaction status');
      const status:TransactionStatus=statusRaw==='pending'||statusRaw==='expected'?'Pending':'Cleared';
      const rawId=key(c[0]);if(rawId&&seen.has(rawId))throw new Error('Duplicate transaction ID: already in ledger or CSV');
      if(rawId)seen.add(rawId);
      const id=validId(c[0])?c[0]:crypto.randomUUID();
      const resolved=resolve(c,kind), rowCurrency=c[7]?.trim();
      if(resolved.currency&&rowCurrency&&key(rowCurrency)!==key(resolved.currency))throw new Error(`Currency ${rowCurrency} does not match destination account (${resolved.currency}). No conversion was made.`);
      imported.push({id,account_id:resolved.accountId,category_id:resolved.categoryId,transfer_account_id:null,kind,amount_cents:Math.abs(cents),merchant:c[3]||'Imported Entry',note:c[9]??'',occurred_on:c[1],status,tags:statusRaw==='expected'?['csv-import','recurring',EXPECTED_RECURRING_TAG]:['csv-import'],created_at:nowIso,updated_at:nowIso,deleted_at:null});
    }catch(error){skippedRows.push({line,reason:error instanceof Error?error.message:'Invalid CSV record'});}
  }
  return {imported,skippedRows:skippedRows.sort((a,b)=>a.line-b.line)};
}
// Compatibility for callers with an explicit single-account/category mapping.
export function importTransactionsCsv(csvText:string,defaultAccountId:string,fallbackCategoryId:string,categoryLookup:Map<string,string>,nowIso=new Date().toISOString(),expectedCurrency?:string):CsvImportResult {
  return resolveRows(csvText,c=>({accountId:defaultAccountId,categoryId:categoryLookup.get(key(c[4]))??fallbackCategoryId,currency:expectedCurrency}),nowIso);
}

// Plan only. On actual import the store revalidates the plan against the current snapshot and commits once.
export function planCsvImport(text:string,snapshot:LedgerSnapshot,selectedAccountId:string,nowIso=new Date().toISOString()):CsvImportPlan {
  const accounts:Account[]=[]; const categories:Category[]=[]; const active=snapshot.accounts.filter(a=>!a.deleted_at&&!a.archived);
  let selected=active.find(a=>a.id===selectedAccountId);
  const declaredAccounts=[...new Set(parseRows(text).rows.map(r=>r.fields[5]?.trim()).filter(Boolean))];
  if(!selected&&!active.length){
    if(declaredAccounts.length>1)return {imported:[],skippedRows:[{line:1,reason:'CSV names multiple accounts. Import one account at a time or use JSON backup.'}],accounts,categories,accountName:'',currency:snapshot.settings.default_currency};
    selected={id:crypto.randomUUID(),name:declaredAccounts[0]||'Primary Account',kind:'Checking',currency:snapshot.settings.default_currency,opening_balance_cents:0,archived:false,created_at:nowIso,updated_at:nowIso,deleted_at:null};accounts.push(selected);
  }
  if(!selected)return {imported:[],skippedRows:[{line:1,reason:'Select an active destination account.'}],accounts,categories,accountName:'',currency:snapshot.settings.default_currency};
  const destination=selected;
  const result=resolveRows(text,(cols,kind)=>{
    if(cols[5]&&key(cols[5])!==key(destination.name))throw new Error(`Account ${cols[5]} does not match destination account ${destination.name}.`);
    const name=cols[4]||`General ${kind}`;
    const candidates=[...snapshot.categories,...categories].filter(c=>!c.deleted_at&&key(c.name)===key(name));
    const exact=candidates.filter(c=>c.kind===kind);
    if(exact.length>1)throw new Error('Ambiguous category name. Rename duplicate categories before importing.');
    if(candidates.length&&!exact.length)throw new Error(`Category ${name} has the wrong type for ${kind}.`);
    let category=exact[0];if(!category){category={id:crypto.randomUUID(),name,kind,icon:'tag',color:kind==='Income'?'emerald':'cyan',monthly_limit_cents:null,rollover_enabled:false,created_at:nowIso,updated_at:nowIso,deleted_at:null};categories.push(category);}
    return {accountId:destination.id,categoryId:category.id,currency:destination.currency};
  },nowIso,new Set(snapshot.transactions.map(t=>key(t.id))));
  return {...result,accounts,categories,accountName:destination.name,currency:destination.currency};
}

export function validateCsvImportCommit(snapshot:LedgerSnapshot,imported:Transaction[],dependencies:CsvImportDependencies):LedgerSnapshot {
  if(dependencies.invalidRows!==0||dependencies.expectedRows!==imported.length||imported.length===0)throw new Error('Every CSV row must validate before import. Nothing was saved.');
  const ids=new Set(snapshot.transactions.map(t=>key(t.id))); const accountIds=new Set(snapshot.accounts.map(a=>a.id)); const catIds=new Set(snapshot.categories.map(c=>c.id));
  for(const a of dependencies.accounts){if(dependencies.accounts.length!==1||!imported.some(tx=>tx.account_id===a.id)||accountIds.has(a.id)||a.archived||a.deleted_at||a.opening_balance_cents!==0||snapshot.accounts.some(old=>!old.deleted_at&&!old.archived)||key(a.currency)!==key(snapshot.settings.default_currency))throw new Error('Import destination changed; review the CSV again.');accountIds.add(a.id);}
  const names=new Set(snapshot.categories.filter(c=>!c.deleted_at).map(c=>key(c.name)));
  for(const c of dependencies.categories){if(!imported.some(tx=>tx.category_id===c.id)||names.has(key(c.name))||catIds.has(c.id)||c.deleted_at||c.monthly_limit_cents!==null||c.rollover_enabled)throw new Error('Import category changed; review the CSV again.');catIds.add(c.id);names.add(key(c.name));}
  const accounts=[...snapshot.accounts,...dependencies.accounts],categories=[...snapshot.categories,...dependencies.categories];
  const destination=accounts.find(a=>a.id===dependencies.expectedAccountId&&!a.deleted_at&&!a.archived);
  if(!destination||key(destination.name)!==key(dependencies.expectedAccountName)||key(destination.currency)!==key(dependencies.expectedCurrency))throw new Error('Import destination changed; review the CSV again.');
  for(const tx of imported){
    if(!tx.id||ids.has(key(tx.id)))throw new Error('A transaction ID already exists. No CSV changes were saved.');ids.add(key(tx.id));
    const account=accounts.find(a=>a.id===tx.account_id&&!a.deleted_at&&!a.archived),cat=categories.find(c=>c.id===tx.category_id&&!c.deleted_at);
    if(!account||account.id!==destination.id||!cat||tx.kind==='Transfer'||cat.kind!==tx.kind||tx.transfer_account_id!==null||tx.deleted_at||!tx.merchant.trim()||!['Cleared','Pending'].includes(tx.status)||!validCsvDate(tx.occurred_on)||!Number.isSafeInteger(tx.amount_cents)||tx.amount_cents<=0)throw new Error('A CSV row has invalid account, category, date or amount. No CSV changes were saved.');
  }
  return {...snapshot,accounts,categories,transactions:[...imported,...snapshot.transactions]};
}
