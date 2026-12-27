import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
test('deterministic public release descriptor is same schema/exact previous and excluded from signed shell; no ledger or account data',()=>{
 const fixture=mkdtempSync(join(tmpdir(),'vf-descriptor-fixture-')),build='aaaaaaaaaaaa';
 try{
  for(const p of ['scripts','dist/assets','dist/vf-handoff/v1'])mkdirSync(join(fixture,p),{recursive:true});
  for(const p of ['scripts/immutable-worker.mjs','scripts/immutable-worker.template.js','scripts/handoff-worker.template.js','cohort-base.json'])copyFileSync(resolve(p),join(fixture,p));
  for(const p of ['shell.txt','bridge.js','style.css'])copyFileSync(resolve('public/vf-handoff/v1/'+p),join(fixture,'dist/vf-handoff/v1/'+p));
  writeFileSync(join(fixture,'dist/index.html'),'<meta name="vaultflow-build" content="'+build+'"><script src="/assets/index-synthetic.js"></script>');
  writeFileSync(join(fixture,'dist/assets/index-synthetic.js'),'// synthetic empty application; no ledger data\n');
  writeFileSync(join(fixture,'dist/manifest.webmanifest'),'{}');
  const run=()=>execFileSync(process.execPath,['scripts/immutable-worker.mjs'],{cwd:fixture,encoding:'utf8'});
  run();const descriptor=readFileSync(join(fixture,'dist/release.json'),'utf8'),worker=readFileSync(join(fixture,'dist/sw.js'),'utf8');
  assert.equal(descriptor,JSON.stringify({build,previous:'f7df241b7c84',schema:1}));assert(Buffer.byteLength(descriptor)<100);
  const shell=JSON.parse(worker.match(/const SHELL=(.*?);\n/)[1]);assert(!shell.includes('/release.json'));assert(shell.includes('/index.html'));assert(shell.includes('/vf-handoff/v1/sw.js'));
  const integrity=JSON.parse(worker.match(/const INTEGRITY=(.*?);\n/)[1]);
  for(const p of shell)assert.equal(integrity[p],'sha256-'+createHash('sha256').update(readFileSync(join(fixture,'dist',p.slice(1)))).digest('base64'));
  assert(!Object.hasOwn(integrity,'/release.json'));assert.match(worker,/if\(allowed.has\(path\)\|\|priorAllowed.has\(path\)\)e.respondWith/);
  run();assert.equal(readFileSync(join(fixture,'dist/release.json'),'utf8'),descriptor);assert.equal(readFileSync(join(fixture,'dist/sw.js'),'utf8'),worker);
  const header=readFileSync(resolve('../netlify.toml'),'utf8');assert.match(header,/connect-src 'self'/);assert.match(header,/for = "\/release.json"[\s\S]*Cache-Control = "no-cache, no-store, must-revalidate"[\s\S]*Content-Type = "application\/json; charset=utf-8"/);
 }finally{rmSync(fixture,{recursive:true,force:true});}
});
