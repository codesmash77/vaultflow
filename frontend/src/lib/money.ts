/**
 * Exact integer-cent monetary parser and formatter.
 * Mirrors `crates/budget-core/src/money.rs` with zero floating-point drift.
 */

export function parseMoneyToCents(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let rest = trimmed;
  let negative = false;
  if (rest.startsWith('-')) {
    negative = true;
    rest = rest.slice(1).trimStart();
  } else if (rest.startsWith('+')) {
    rest = rest.slice(1).trimStart();
  }

  rest = rest.replace(/^[$€£¥₹]+/, '');
  const cleaned = rest.replace(/[,_]/g, '');
  if (!cleaned) return null;

  const parts = cleaned.split('.');
  if (parts.length > 2) return null;

  const [wholeStr, fracStr] = parts;
  if (!wholeStr && fracStr === undefined) return null;
  if (wholeStr && !/^\d+$/.test(wholeStr)) return null;
  if (fracStr !== undefined && (fracStr.length > 2 || (fracStr.length > 0 && !/^\d+$/.test(fracStr)))) {
    return null;
  }

  const whole = wholeStr ? Number.parseInt(wholeStr, 10) : 0;
  let frac = 0;
  if (fracStr !== undefined && fracStr.length > 0) {
    frac = fracStr.length === 1 ? Number.parseInt(fracStr, 10) * 10 : Number.parseInt(fracStr, 10);
  }

  const absCents = whole * 100 + frac;
  if (!Number.isSafeInteger(absCents)) return null;
  return negative ? -absCents : absCents;
}

export function formatCents(cents: number, currency = 'USD', locale = 'en-US'): string {
  const wholeSign = cents < 0 ? -1 : 1;
  const abs = Math.abs(Math.trunc(cents));
  const value = (wholeSign * abs) / 100;

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    const sign = cents < 0 ? '-' : '';
    const whole = Math.floor(abs / 100).toLocaleString('en-US');
    const frac = String(abs % 100).padStart(2, '0');
    return `${sign}$${whole}.${frac}`;
  }
}

export function formatCompactCents(cents: number, currency = 'USD'): string {
  const abs = Math.abs(cents);
  if (abs >= 100_000_000) {
    const sign = cents < 0 ? '-' : '';
    return `${sign}$${(abs / 100_000_000).toFixed(1)}M`;
  }
  if (abs >= 100_000) {
    const sign = cents < 0 ? '-' : '';
    return `${sign}$${(abs / 100_000).toFixed(1)}k`;
  }
  return formatCents(cents, currency);
}
