import { readFileSync } from 'node:fs';
import { expect,it } from 'vitest';
import postcss from 'postcss';

it('keeps exact labels wrap-safe instead of imposing a one-line flex minimum',()=>{
 const root=postcss.parse(readFileSync('src/vault-theme.css','utf8'));
 const declarations=new Map<string,string>();
 root.walkRules(rule=>{if(rule.selector.includes('.vf-money-wrap'))rule.walkDecls(d=>{declarations.set(d.prop,d.value);});});
 expect(declarations.get('min-inline-size')).toBe('0');
 expect(declarations.get('max-inline-size')).toBe('100%');
 expect(declarations.get('overflow-wrap')).toBe('anywhere');
 expect(declarations.get('white-space')).toBe('normal');
 expect(declarations.get('text-overflow')).toBeUndefined();
 const barCSS=postcss.parse(readFileSync('src/components/charts/simple-visuals.css','utf8'));
 expect(barCSS.toString()).toContain('.vf-simple-bar-row dd{margin:0;font-variant-numeric:tabular-nums;font-weight:600;white-space:normal;overflow-wrap:anywhere');
 let narrow=false;
 barCSS.walkAtRules('media',rule=>{if(rule.params==='(max-width:480px)'&&rule.toString().includes('grid-template-columns:minmax(0,1fr)'))narrow=true;});
 expect(narrow).toBe(true);
});
