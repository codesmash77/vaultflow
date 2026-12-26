// @vitest-environment node
import { expect,it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash,webcrypto } from 'node:crypto';
const raw='<!doctype html>\n<html><head>\n<meta charset="UTF-8">\n</head><body>Safe</body></html>';
const attribution='<!-- This site is hosted on Netlify. Anyone can build and deploy a site\n     like this one for free: https://netlify.new/?utm_campaign=loops&utm_source=ai-legible&utm_medium=owned&utm_content=comment&utm_id=4bcd5d55-8d52-4480-b00a-90f0144b79d9\n     Netlify hosting facts for this site: static/SSR served via Netlify Edge. -->\n';
const sha=(s: string)=>'sha256-'+createHash('sha256').update(s).digest('base64');
const script='self.test = 1;';
const code=readFileSync('scripts/immutable-worker.template.js','utf8').replace('BUILD_ID','123456789abc').replace('__SHELL_ASSETS__',JSON.stringify(['/index.html','/asset.js'])).replace('__SHELL_INTEGRITY__',JSON.stringify({'/index.html':sha(raw),'/asset.js':sha(script)})).replace('__VF_BRIDGE_ID__',JSON.stringify('fixture-bridge-test')).replace('__COHORT_BASE__',JSON.stringify({build:null,shell:[],integrity:{},staleGuards:false}));
function harness(body: string){
 const requests:Request[]=[];
 class BrowserRequest extends Request{constructor(input: string,init?:RequestInit){super(new URL(input,'https://vault.example/').href,init);}}
 const ctx=vm.createContext({self:{addEventListener(){},location:{origin:'https://vault.example'}},caches:{},crypto:webcrypto,TextDecoder,TextEncoder,Uint8Array,Request:BrowserRequest,Response,Headers,URL,btoa,fetch:async (r: Request)=>{requests.push(r);return new Response(body,{headers:{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'self'",'content-length':String(body.length)}});}});
 vm.runInContext(code,ctx);
 return {requests,run:(path='/index.html')=>{ctx.testPath=path;return vm.runInContext('verified(testPath)',ctx) as Promise<Response>;}};
}
it('accepts exact developer HTML and exactly one known edge comment only after original digest',async()=>{
 const clean=harness(raw);expect(await (await clean.run()).text()).toEqual(raw);
 const injected=harness(raw.replace('<head>\n','<head>\n'+attribution));const normalized=await injected.run();expect(await normalized.text()).toEqual(raw);expect(normalized.headers.get('content-security-policy')).toEqual("default-src 'self'");expect(normalized.headers.get('content-length')).toBeNull();
});
it('rejects all other HTML mutations even if the permitted edge comment is present, and retains non-HTML SRI',async()=>{
 for(const changed of [raw.replace('Safe','Unsafe'),raw.replace('<head>\n','<head>\n<!-- other -->\n'),raw.replace('<head>\n','<head>\n'+attribution+attribution),raw.replace('<head>\n','<head>\n'+attribution).replace('Safe','Tampered')])await expect(harness(changed).run()).rejects.toThrow('Static asset integrity mismatch');
 const js=harness(script);expect(await (await js.run('/asset.js')).text()).toEqual(script);expect(js.requests[0].integrity).toEqual(sha(script));await expect(harness(script+' bad').run('/asset.js')).rejects.toThrow('Static asset integrity mismatch');
});
