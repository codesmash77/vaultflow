import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import { expect, it } from 'vitest';

const parse = (file: string) => postcss.parse(readFileSync(resolve(process.cwd(), 'src', file), 'utf8'));
function value(file: string, selector: string, prop: string, exact = false): string {
  let result = '';
  parse(file).walkRules(rule => {
    if (exact ? rule.selector === selector : rule.selector.includes(selector)) {
      rule.walkDecls(prop, declaration => { result = declaration.value });
    }
  });
  if (!result) throw new Error(`Missing ${prop} in ${selector}`);
  return result;
}
function luminance(hex: string): number {
  if (!/^#[a-f0-9]{6}$/i.test(hex)) throw new Error('Expected opaque six-digit RGB: ' + hex);
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
    .reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
}
function contrast(a: string, b: string): number {
  const l = [luminance(a), luminance(b)].sort((a, b) => a - b);
  return (l[1] + .05) / (l[0] + .05);
}

it('maps current light text roles to AA contrast on opaque pale and muted mint card tokens', () => {
  const file = 'vault-theme.css';
  const surfaces = [
    value(file, "[class~='bg-zinc-950']", 'background-color'),
    value(file, "[class~='bg-zinc-900/60']", 'background-color'),
  ];
  for (const token of ['zinc-100', 'zinc-400', 'emerald-400', 'cyan-400', 'amber-400', 'rose-400', 'violet-400']) {
    const text = value(file, "[class~='text-" + token + "']", 'color');
    for (const surface of surfaces) expect(contrast(text, surface), token).toBeGreaterThanOrEqual(4.5);
  }
  const foreground = value(file, "[class~='bg-emerald-500'][class~='text-zinc-950']", 'color');
  const cta = "html[data-vf-theme='light'] [class~='bg-emerald-500'][class~='text-zinc-950']";
  for (const selector of [cta, cta + ':hover']) {
    expect(contrast(foreground, value(file, selector, 'background-color', true))).toBeGreaterThanOrEqual(4.5);
  }
});

it('gives light inputs a clearly visible non-text boundary', () => {
  const fg = value('vault-theme.css', "button[aria-haspopup='listbox']", 'border-color');
  for (const bg of ['#f3f8f4', '#deebe2']) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
});

it('matches footer and update surfaces with explicit mint text contrast', () => {
  const file = 'components/dashboard/LedgerColophon.css';
  for (const text of ['--vf-end-title', '--vf-end-copy', '--vf-end-accent']) {
    const fg = value(file, "html[data-vf-theme='light'] .vf-colophon", text);
    for (const surface of ['--vf-end-bg', '--vf-end-deep', '--vf-end-wash']) {
      expect(contrast(fg, value(file, "html[data-vf-theme='light'] .vf-colophon", surface))).toBeGreaterThanOrEqual(4.5);
    }
  }
  expect(contrast('#263c31', value('components/dashboard/UpdateCenter.css', '.safe-update-dialog button', 'background'))).toBeGreaterThanOrEqual(4.5);
});

it('retains a full safe-area dock and shortcut stack reserve', () => {
  expect(value('woodland.css', '.vf-workspace', 'padding-bottom')).toContain('10rem + env(safe-area-inset-bottom,0px)');
  expect(value('woodland.css', 'html', 'scroll-padding-block-end')).toContain('10rem + env(safe-area-inset-bottom,0px)');
  expect(value('woodland.css', '.vf-footer a', 'min-height')).toBe('44px');
});

it('uses the same mint canvas at initial paint, theme restoration and React updates', () => {
  const mint = value('woodland.css', 'html[data-vf-theme="light"] .vf-shell', 'background', true);
  expect(mint).toBe('#e1ede6');
  for (const f of ['index.html', 'public/theme-init.js', 'src/hooks/useVaultTheme.ts']) {
    const source = readFileSync(resolve(process.cwd(), f), 'utf8');
    expect(source).toContain(mint);
    expect(source).not.toContain('#f1e7cc');
  }
});
