const a=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({args:['--disable-dev-shm-usage']});try{
const ctx=await b.newContext({viewport:{width:390,height:850},reducedMotion:'reduce',isMobile:true,hasTouch:true});
const p=await ctx.newPage(), errors=[]; p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:8846/');await p.getByText('Opening your ledger…').waitFor({state:'hidden'});
const chartLoads=()=>p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/LedgerCharts-')).map(r=>r.name));
const nav=async(name)=>p.getByRole('button',{name,exact:true}).click();
await nav('Accounts');await p.getByRole('button',{name:'Add Account',exact:true}).click();await p.getByLabel('Account Name').fill('Synthetic account');await p.getByLabel('Opening Balance').fill('250');await p.getByRole('button',{name:'Create Account',exact:true}).click();
const bars=p.locator('.vf-simple-bars');await bars.getByText('Synthetic account (Checking)',{exact:true}).waitFor();a.equal(await bars.locator('dd').textContent(),'$250');a.deepEqual(await chartLoads(),[]);
await nav('Goals & Bills');await p.getByRole('button',{name:'New Goal',exact:true}).click();await p.getByLabel('Goal Name').fill('Synthetic goal');await p.getByLabel(/^Target \(/).fill('100');await p.getByLabel(/^Saved \(/).fill('50');await p.getByLabel(/^Monthly \(/).fill('10');await p.getByRole('button',{name:'Create Goal',exact:true}).click();const progress=p.getByRole('progressbar',{name:'Synthetic goal progress'});await progress.waitFor();a.equal(await progress.getAttribute('aria-valuenow'),'50');a.deepEqual(await chartLoads(),[]);
console.log('390px accounts/goal native visuals verified; no page chart chunk loaded');
await nav('Overview');await p.getByRole('button',{name:/Log Transaction/}).click();await p.getByLabel(/Amount/).fill('10');await p.getByLabel(/Merchant/).fill('Synthetic expense');await p.getByPlaceholder(/New category/i).fill('Synthetic groceries');await p.getByRole('button',{name:'Add Transaction',exact:true}).click();await p.getByText('Synthetic expense',{exact:true}).waitFor();
await p.locator('.recharts-wrapper').first().waitFor();a.ok((await chartLoads()).length>0);
const slider=p.getByRole('slider',{name:'Inspect day in pacing tracker'});await slider.waitFor();await slider.focus();await slider.press('ArrowRight');a.ok((await slider.getAttribute('aria-valuetext')).includes('2026') || (await slider.getAttribute('aria-valuetext')).includes('pace'));await p.locator('.vf-simple-tracker-detail').waitFor();a.ok((await p.locator('.vf-simple-tracker-detail').textContent()).includes('$'));
console.log('390px populated overview loads actual charts; keyboard pacing detail works');
await p.evaluate(()=>navigator.serviceWorker.ready);if(!await p.evaluate(()=>Boolean(navigator.serviceWorker.controller)))await p.reload();await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
await ctx.setOffline(true);await p.reload();await p.getByText('Synthetic expense',{exact:true}).waitFor();await p.locator('.recharts-wrapper').first().waitFor();await nav('Accounts');await bars.getByText('Synthetic account (Checking)',{exact:true}).waitFor();await nav('Goals & Bills');await progress.waitFor();a.equal(await progress.getAttribute('aria-valuenow'),'50');a.deepEqual(errors,[]);
console.log('offline refresh retains ledger and simple/native and actual chart views');await ctx.close();
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
