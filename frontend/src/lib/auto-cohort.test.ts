// @vitest-environment node
import { expect,it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash,webcrypto } from 'node:crypto';
import { MessageChannel } from 'node:worker_threads';
import vm from 'node:vm';
const origin='https://vault.example',family='vaultflow-shell-',ids=['aaaaaaaaaaaa','bbbbbbbbbbbb','cccccccccccc','dddddddddddd'];
const sha=(s:string)=>'sha256-'+createHash('sha256').update(s).digest('base64');
const pathFor=(id:string)=>'/assets/index-'+id+'.js';
const manifest=(id:string)=>{const paths=['/index.html',pathFor(id),'/theme.js'],content={['/index.html']:'<meta name="vaultflow-build" content="'+id+'"><script src="'+pathFor(id)+'"></script>',[pathFor(id)]:'entry '+id,['/theme.js']:'theme '+id};return {build:id,shell:paths,integrity:Object.fromEntries(paths.map(p=>[p,sha(content[p])])),staleGuards:true,content};};
const ms=ids.map(manifest),base={build:ms[2].build,shell:ms[2].shell,integrity:ms[2].integrity,staleGuards:true,ancestors:[ms[1],ms[0]].map(({content,...m})=>m)};
const source=readFileSync('scripts/immutable-worker.template.js','utf8').replace('BUILD_ID',ids[3]).replace('__SHELL_ASSETS__',JSON.stringify(ms[3].shell)).replace('__SHELL_INTEGRITY__',JSON.stringify(ms[3].integrity)).replace('__VF_BRIDGE_ID__',JSON.stringify('fixture-bridge-test')).replace('__COHORT_BASE__',JSON.stringify(base));
const key=(p:string|Request)=>new URL(typeof p==='string'?p:p.url,origin).href;
class MemoryCache{data=new Map<string,Response>();async match(p:string|Request){return this.data.get(key(p))?.clone();}async put(p:string|Request,r:Response){this.data.set(key(p),r.clone());}async delete(p:string|Request){return this.data.delete(key(p));}async keys(){return [...this.data.keys()].map(x=>new Request(x));}}
class MemoryStorage{maps=new Map<string,MemoryCache>();async open(n:string){if(!this.maps.has(n))this.maps.set(n,new MemoryCache());return this.maps.get(n)!;}async keys(){return [...this.maps.keys()];}async has(n:string){return this.maps.has(n);}async delete(n:string){return this.maps.delete(n);}}
const marker='/__vf-cohort-v1__/state',client=(id:string)=>'/__vf-cohort-v1__/client/'+id;
async function seed(caches:MemoryStorage){
 for(const m of ms){const cache=await caches.open(family+m.build);for(const p of m.shell)await cache.put(p,new Response(m.content[p]));}
 for(let i=1;i<3;i++){const cache=await caches.open(family+ids[i]);await cache.put(marker,new Response(JSON.stringify({phase:'prepared',previous:family+ids[i-1],build:ids[i],token:'1234567890abcdef1234567890abcdef'})));await cache.put(client(i===1?'b-client':'c-client'),new Response('new'));}
}
function harness(caches:MemoryStorage){
 let skipped=0,network=0;const windows=['a-client','b-client','c-client','racing'].map(id=>({id,type:'window',url:origin+'/'}));
 const handlers=new Map<string,(event: any)=>void>();const self={location:{origin},registration:{active:{postMessage(_payload:unknown,ports:any[]){ports[0].postMessage({build:ids[2]});}}},clients:{matchAll:async()=>windows},skipWaiting:async()=>{skipped++;},addEventListener(n:string,f:(e:any)=>void){handlers.set(n,f);}};
 const ctx=vm.createContext({self,caches,crypto:webcrypto,MessageChannel,Response,Request,Headers,URL,TextEncoder,TextDecoder,Uint8Array,btoa,setTimeout,clearTimeout,fetch:async()=>{network++;throw Error('No network for old cohort');},console});vm.runInContext(source,ctx);
 const force=async(id='c-client')=>{let response:any;ctx.event={source:windows.find(w=>w.id===id),data:{currentBuild:ids[2],targetBuild:ids[3],token:'1234567890abcdef1234567890abcdef'},ports:[{postMessage(v:unknown){response=v;}}]};await vm.runInContext('prepareForce(event)',ctx);return response;};
 const route=async(id:string,path:string,nav=false,resulting='')=>{ctx.args=[{clientId:id,resultingClientId:resulting,request:{destination:nav?'document':'script'}},path,nav];return await vm.runInContext('shellResponse(...args)',ctx) as Response;};
 const activate=async()=>{let pending:Promise<unknown>|undefined;handlers.get('activate')?.({waitUntil(p:Promise<unknown>){pending=p;}});await pending;};
 return {force,route,activate,skipped:()=>skipped,network:()=>network};
}
it('four exact immutable cohorts, unknown defaults oldest, durable classification survives worker restart',async()=>{
 const caches=new MemoryStorage();await seed(caches);const h=harness(caches);expect((await h.force()).ok).toBe(true);expect(h.skipped()).toBe(1);await h.activate();expect((await caches.keys()).length).toBe(4);
 for(const [clientId,idx] of [['a-client',0],['b-client',1],['c-client',2],['racing',0]] as const){expect(await(await h.route(clientId,pathFor(ids[idx]))).text()).toBe('entry '+ids[idx]);expect((await h.route(clientId,pathFor(ids[3]))).status).toBe(404);}
 expect(await(await h.route('c-client','/index.html',true,'d-client')).text()).toContain(ids[3]);expect(await(await h.route('d-client',pathFor(ids[3]))).text()).toBe('entry '+ids[3]);expect((await h.route('d-client',pathFor(ids[0]))).status).toBe(404);
 const restarted=harness(caches);expect(await(await restarted.route('d-client',pathFor(ids[3]))).text()).toBe('entry '+ids[3]);expect(await(await restarted.route('b-client',pathFor(ids[1]))).text()).toBe('entry '+ids[1]);expect(restarted.network()).toBe(0);
});
it('refuses stale initiator, corrupt ancestor bytes, and missing lineage marker without activating',async()=>{
 for(const defect of ['stale','tamper','missing']){
  const caches=new MemoryStorage();await seed(caches);if(defect==='tamper')await(await caches.open(family+ids[0])).put(pathFor(ids[0]),new Response('tamper'));if(defect==='missing')await(await caches.open(family+ids[1])).delete(marker);
  const h=harness(caches);expect((await h.force(defect==='stale'?'b-client':'c-client')).ok).toBe(false);expect(h.skipped()).toBe(0);
 }
});
it('natural activation cleans only obsolete immutable app shells, not unrelated cache',async()=>{const caches=new MemoryStorage();await seed(caches);await(await caches.open('unrelated-user-cache')).put('/untouched',new Response('safe'));const h=harness(caches);await h.activate();expect(await caches.keys()).toEqual([family+ids[3],'unrelated-user-cache']);expect(await(await(await caches.open('unrelated-user-cache')).match('/untouched'))?.text()).toBe('safe');});
