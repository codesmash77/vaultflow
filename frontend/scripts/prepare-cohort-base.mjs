import {readFile,writeFile} from 'node:fs/promises';
const [file,out='cohort-base.json']=process.argv.slice(2);
if(!file)throw Error('Usage: node scripts/prepare-cohort-base.mjs exact-previous-dist/sw.js [output]');
const s=await readFile(file,'utf8');
const one=(re,label)=>{const m=s.match(re);if(!m)throw Error('Missing '+label+' in verified immutable previous worker');return m[1]};
const build=one(/const BUILD='([a-f0-9]{12})'/,'build'),shell=JSON.parse(one(/const SHELL=(.*?);\n/,'shell')),integrity=JSON.parse(one(/const INTEGRITY=(.*?);\n/,'integrity'));
if(!/const COHORT_STALE_GUARDS=true;/.test(s)||!Array.isArray(shell)||!shell.includes('/index.html')||!shell.every(p=>typeof p==='string'&&p.startsWith('/')&&/^sha256-[A-Za-z0-9+/=]{44}$/.test(integrity[p]||'')))throw Error('Previous immutable build lacks exact shell/stale-save proof declaration');
await writeFile(out,JSON.stringify({build,shell,integrity,staleGuards:true})+'\n');
console.log('Previous verified exact VaultFlow build',build,shell.length,'paths');
