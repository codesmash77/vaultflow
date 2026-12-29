import {readFile,writeFile,readdir,rm,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const prefix='dist',index=await readFile(join(prefix,'index.html'),'utf8');
const id=index.match(/<meta name="vaultflow-build" content="([a-f0-9]{12})"/)?.[1];
if(!id)throw Error('Missing app build identity in emitted HTML');
const prior=JSON.parse(await readFile('cohort-base.json','utf8'));
if(prior.build!==null&&(!/^[a-f0-9]{12}$/.test(prior.build)||prior.staleGuards!==true||!prior.shell.includes('/index.html')||!prior.shell.every(p=>/^sha256-[A-Za-z0-9+/=]{44}$/.test(prior.integrity[p]||''))))throw Error('Invalid exact predecessor');
if(prior.build===id)throw Error('Previous and current releases must differ');
const lineage=prior.ancestors??[];if((prior.build===null&&lineage.length)||!Array.isArray(lineage)||lineage.length>11||new Set([prior.build,...lineage.map(x=>x.build)]).size!==lineage.length+1||lineage.some(x=>!x||!/^([a-f0-9]{12})$/.test(x.build)||x.staleGuards!==true||!Array.isArray(x.shell)||!x.shell.includes('/index.html')||new Set(x.shell).size!==x.shell.length||!x.shell.every(p=>/^sha256-[A-Za-z0-9+/=]{44}$/.test(x.integrity?.[p]||''))))throw Error('Invalid exact retained cohort lineage');
if(prior.build===null&&(prior.staleGuards!==false||prior.shell.length!==0||Object.keys(prior.integrity).length!==0))throw Error('Invalid baseline marker');
const bridgeScope='/vf-handoff/v1/',bridgePaths=['shell.txt','style.css','bridge.js'].map(x=>bridgeScope+x);
const bridgeFiles=await Promise.all(bridgePaths.map(async p=>[p,createHash('sha256').update(await readFile(join(prefix,p.slice(1)))).digest('hex')]));
const bridgeTemplate=await readFile('scripts/handoff-worker.template.js','utf8'),bridgeId=createHash('sha256').update(JSON.stringify(bridgeFiles)+bridgeTemplate).digest('hex').slice(0,12);
await writeFile(join(prefix,bridgeScope.slice(1),'sw.js'),bridgeTemplate.replace('__BRIDGE_ID__',JSON.stringify(bridgeId)).replace('__BRIDGE_FILES__',JSON.stringify(bridgeFiles)));
// Netlify Pretty URLs may rewrite anchor hrefs in real .html responses.
 // Preserve exact recovery document bytes under text extensions, and only sign
 // those copies. The service worker restores HTML MIME and actual status.
const recoveryNames=['403','404','500','502','503','504','maintenance','offline'];
const recoveryHTML=new Set(recoveryNames.map(name=>name+'.html'));
await mkdir(join(prefix,'recovery-doc'),{recursive:true});
for(const name of recoveryNames)await writeFile(join(prefix,'recovery-doc',name+'.txt'),await readFile(join(prefix,name+'.html')));
const paths=[];
async function walk(dir,rel=''){
 for(const child of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  const name=rel+child.name;
  if(child.isDirectory())await walk(join(dir,child.name),name+'/');
  else if(child.isFile()&&!recoveryHTML.has(name)&&(/\.(?:html|js|css|svg|png|webp|woff2|webmanifest)$/.test(name)||name==='vf-handoff/v1/shell.txt'||/^recovery-doc\/(?:403|404|500|502|503|504|maintenance|offline)\.txt$/.test(name))&&!/^sw\.js$|^workbox-.*\.js$|^(?:safe-update-worker|retire-private-cache)\.js$/.test(name))paths.push('/'+name);
 }
}
await walk(prefix);
if(!paths.includes('/index.html')||!paths.includes('/manifest.webmanifest')||!paths.some(p=>/^\/assets\/index-.*\.js$/.test(p)))throw Error('Incomplete immutable app shell');
const digests=Object.fromEntries(await Promise.all(paths.map(async p=>[p,'sha256-'+createHash('sha256').update(await readFile(join(prefix,p.slice(1)))).digest('base64')])));
const source=await readFile('scripts/immutable-worker.template.js','utf8');
await writeFile(join(prefix,'sw.js'),source.replace("BUILD_ID",id).replace('__SHELL_ASSETS__',JSON.stringify(paths)).replace('__SHELL_INTEGRITY__',JSON.stringify(digests)).replace('__COHORT_BASE__',JSON.stringify(prior)).replace('__VF_BRIDGE_ID__',JSON.stringify(bridgeId)));
for(const f of await readdir(prefix))if(/^workbox-.*\.js$/.test(f))await rm(join(prefix,f));
// Public deterministic discovery hint only; deliberately outside SHELL/integrity.
await writeFile(join(prefix,'release.json'),JSON.stringify({build:id,previous:prior.build,schema:1}));
console.log('Immutable VaultFlow worker',id,'with',paths.length,'verified static paths. Prior compatible:',prior.build||'none (natural baseline)');
