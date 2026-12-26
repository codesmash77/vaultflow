import { describe, expect, it } from 'vitest';
import { centsToInputString, MONEY_UNAVAILABLE, formatCents, parseMoneyToCents } from '@/lib/money';

describe('money integer-cent parser & formatter', () => {
  it('parses valid decimal money strings without floating-point drift', () => {
    expect(parseMoneyToCents('0.10')).toBe(10);
    expect(parseMoneyToCents('0.20')).toBe(20);
    expect(parseMoneyToCents('1,234.56')).toBe(123_456);
    expect(parseMoneyToCents('-$42.5')).toBe(-4_250);
    expect(parseMoneyToCents('100')).toBe(10_000);
    expect(parseMoneyToCents('.75')).toBe(75);
  });

  it('rejects invalid monetary inputs', () => {
    expect(parseMoneyToCents('')).toBeNull();
    expect(parseMoneyToCents('12.345')).toBeNull();
    expect(parseMoneyToCents('abc')).toBeNull();
    expect(parseMoneyToCents('1.2.3')).toBeNull();
  });

  it('formats signed integer cents cleanly', () => {
    expect(formatCents(123_456, 'USD')).toBe('$1,234.56');
    expect(formatCents(-4_250, 'USD')).toBe('-$42.50');
    expect(formatCents(5, 'USD')).toBe('$0.05');
  });

  it('preserves maximum safe cent, negative sub-dollar, and exact editable round-trip', () => {
    const max=Number.MAX_SAFE_INTEGER;
    expect(formatCents(max,'USD')).toBe('$90,071,992,547,409.91');
    expect(formatCents(-max,'USD')).toBe('-$90,071,992,547,409.91');
    expect(formatCents(-1,'USD')).toBe('-$0.01');
    expect(centsToInputString(max)).toBe('90071992547409.91');
    expect(centsToInputString(-max)).toBe('-90071992547409.91');
    for(const c of [0,1,-1,99,-99,100,-100,max,max-1,-max,-max+1,100002,-105]) expect(parseMoneyToCents(centsToInputString(c))).toBe(c);
    expect(parseMoneyToCents('90071992547409.92')).toBeNull();
    expect(parseMoneyToCents('9999999999999999999999999999999.00')).toBeNull();
    expect(formatCents(max+1)).toBe(MONEY_UNAVAILABLE);
    expect(formatCents(NaN)).toBe(MONEY_UNAVAILABLE);
    expect(centsToInputString(Infinity)).toBe('');
  });

  it('keeps existing fixed two-decimal denomination and locale digits/grouping', () => {
    expect(formatCents(105,'JPY','en-US')).toBe('¥1.05');
    expect(formatCents(105,'KWD','en-US')).toContain('1.05');
    expect(formatCents(105,'KWD','en-US')).not.toContain('1.050');
    expect(formatCents(123456,'EUR','de-DE')).toBe(new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(1234.56));
    expect(formatCents(-5,'USD','ar-EG')).toBe(new Intl.NumberFormat('ar-EG',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(-0.05));
    expect(formatCents(123456,'EUR','bad_locale')).toBe('€1,234.56');
    expect(formatCents(105,'INVALID','en-US')).toBe('INVALID 1.05');
  });

  it('requires valid grouping and dot-decimal syntax; never turns malformed currency text into money',()=>{
    for(const invalid of ['.','-.','+.','$','$.','-$.','$$1','€$1','1,23','12,34','1,','1,,234','1,234,56','1_23','1_234,567','1,234_567','1.234,56','1,23.45','1 234.56','12,50','0,01','1.2,3','١٢٫٥٠','12a','1,234.567'])expect(parseMoneyToCents(invalid),invalid).toBeNull();
    for(const [valid,cents] of [['0',0],['-0.00',0],['.75',75],['12.',1200],['1,234.56',123456],['1,23,456.78',12345678],['1_234_567.89',123456789],['-$42.5',-4250],['+€1,234.50',123450],['90,071,992,547,409.91',Number.MAX_SAFE_INTEGER]] as const) expect(parseMoneyToCents(valid),valid).toBe(cents);
  });

});
