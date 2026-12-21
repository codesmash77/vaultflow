import { describe, expect, it } from 'vitest';
import { formatCents, parseMoneyToCents } from '@/lib/money';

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
});
