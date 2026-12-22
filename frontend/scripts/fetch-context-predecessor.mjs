import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';
const manifest=JSON.parse(await fs.readFile('cohort-base.json','utf8')),base='https://vaultflow-ledger.netlify.app',dir='/tmp/vf-context-old';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const sw=Buffer.from(await (await fetch(base+'/sw.js',{cache:'no-store'})).arrayBuffer());
if(sha(sw)!=='e030344d7ffa13d4412bf758b3a7001e77bd35f485ee3b0fee83ae65c384b384')throw Error('Public predecessor changed');
await fs.mkdir(dir,{recursive:true});await fs.writeFile(dir+'/sw.js',sw);
for(const p of manifest.shell){if(!/^\/[A-Za-z0-9._/-]+$/.test(p)||p.includes('..'))throw Error('Path invalid');const response=await fetch(base+p,{cache:'no-store'});if(!response.ok)throw Error('Missing predecessor path '+p);const bytes=Buffer.from(await response.arrayBuffer());if('sha256-'+crypto.createHash('sha256').update(bytes).digest('base64')!==manifest.integrity[p])throw Error('Predecessor bytes changed '+p);const to=path.join(dir,p.slice(1));await fs.mkdir(path.dirname(to),{recursive:true});await fs.writeFile(to,bytes);}
console.log('Exact verified predecessor',manifest.build,manifest.shell.length,'public shell files');
