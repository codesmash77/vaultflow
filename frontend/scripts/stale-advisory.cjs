const a=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({args:['--disable-dev-shm-usage']});try {
for(const fallback of [false,true]){
const c=await b.newContext({reducedMotion:'reduce',viewport:{width:390,height:850},acceptDownloads:true,isMobile:true,hasTouch:true});
if(fallback)await c.addInitScript(()=>{window.BroadcastChannel=undefined;});
const first=await c.newPage(),second=await c.newPage(),url='http://127.0.0.1:8846/', errors=[];
for(const x of [first,second]){x.setDefaultTimeout(30000);x.on('pageerror',e=>errors.push(e.message));await x.bringToFront();await x.goto(url);await x.getByText('Opening your ledger…').waitFor({state:'hidden'});await x.getByRole('button',{name:'Accounts',exact:true}).click();}
const open=async(x,name)=>{await x.getByRole('button',{name:'Add Account',exact:true}).click();await x.getByLabel('Account Name').fill(name);};
await second.bringToFront();await open(second,'Synthetic unsaved draft');
await first.bringToFront();await open(first,'Synthetic saved ledger');await first.getByRole('button',{name:'Create Account',exact:true}).click();await first.getByText('Synthetic saved ledger',{exact:true}).waitFor();
await second.bringToFront();if(fallback){await second.evaluate(()=>window.dispatchEvent(new Event('focus')));}
await second.getByText('Another tab updated this ledger. Your current view and edits have not been replaced.',{exact:true}).waitFor();
a.equal(await second.getByLabel('Account Name').inputValue(),'Synthetic unsaved draft');
await second.keyboard.press('Escape');let downloads=0;second.on('download',()=>downloads++);
await second.getByRole('button',{name:/JSON Backup/}).click();await second.getByText(/Reload this tab before exporting a backup/).waitFor();a.equal(downloads,0);
await second.getByRole('button',{name:'Ledger',exact:true}).click();await second.getByRole('button',{name:'Export CSV'}).click();await second.getByText(/Reload this tab before exporting a backup/).waitFor();a.equal(downloads,0);
second.once('dialog',d=>d.dismiss());await second.getByRole('button',{name:'Reload ledger'}).click();await second.getByRole('button',{name:'Reload ledger'}).waitFor();
second.once('dialog',d=>d.accept());await second.getByRole('button',{name:'Reload ledger'}).click();await second.getByRole('button',{name:'Reload ledger'}).waitFor({state:'detached'});
await second.getByRole('button',{name:'Accounts',exact:true}).click();await second.getByText('Synthetic saved ledger',{exact:true}).waitFor();
await open(second,'Synthetic reapplied draft');await second.getByRole('button',{name:'Create Account',exact:true}).click();await second.getByText('Synthetic reapplied draft',{exact:true}).waitFor();
const safeBackup=await second.evaluate(()=>document.querySelector('.vf-stale-panel')===null);a.equal(safeBackup,true);
const download=second.waitForEvent('download');await second.getByRole('button',{name:/JSON Backup/}).click();a.match((await download).suggestedFilename(),/\.json$/);a.deepEqual(errors,[]);
console.log('390px '+(fallback?'focus fallback':'BroadcastChannel')+': intact draft, stale JSON/CSV blocked, cancel/confirmed reload, reapply, fresh export');
await c.close();
}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
