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

  // Optional single leading symbol is legacy input syntax only; the selected
  // account/workspace still determines denomination. Never treat it as FX.
  rest = rest.replace(/^[$€£¥₹]/, '');
  if (!rest) return null;

  const parts = rest.split('.');
  if (parts.length > 2) return null;

  const [wholeStr, fracStr] = parts;
  if (!wholeStr && !fracStr) return null;
  // Accept plain digits plus consistent valid thousands groups (Western or
  // Indian comma grouping; underscore groups of three). No decimal commas,
  // mixed separators, short/trailing groups, or embedded currency symbols.
  const grouped = /^\d{1,3}(,\d{3})+$/.test(wholeStr) || /^\d{1,2}(,\d{2})+,\d{3}$/.test(wholeStr) || /^\d{1,3}(_\d{3})+$/.test(wholeStr);
  if (wholeStr && !/^\d+$/.test(wholeStr) && !grouped) return null;
  if (fracStr !== undefined && (fracStr.length > 2 || (fracStr.length > 0 && !/^\d+$/.test(fracStr)))) {
    return null;
  }

  const normalizedWhole = wholeStr.replace(/[,_]/g, '').replace(/^0+/, '') || '0';
  if (normalizedWhole.length > 14) return null;
  const whole = BigInt(normalizedWhole);
  const frac = BigInt((fracStr ?? '').padEnd(2, '0'));
  const absCents = whole * 100n + frac;
  if (absCents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const cents = Number(absCents);
  return cents===0?0:negative ? -cents : cents;
}

export const AMOUNT_INPUT_HELP = 'Use digits 0–9 with a dot and up to 2 decimal places (e.g. 1234.56 or 1,234.56). Commas are for valid thousands grouping, not decimals.';

export const MONEY_UNAVAILABLE = 'Unavailable (outside exact amount range)';

/** Fixed-cent ledger contract: two decimal places for every stored denomination.
 * Keep the integer and remainder separate; never divide to a binary decimal. */
export function centsToInputString(cents: number): string {
  if (!Number.isSafeInteger(cents)) return '';
  const magnitude = BigInt(Math.abs(cents));
  return `${cents < 0 ? '-' : ''}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, '0')}`;
}

export function formatCents(cents: number, currency = 'USD', locale = 'en-US'): string {
  if (!Number.isSafeInteger(cents)) return MONEY_UNAVAILABLE;
  const magnitude = BigInt(Math.abs(cents));
  const whole = magnitude / 100n;
  const fraction = magnitude % 100n;
  // A signed zero Number is used *only* as the formatting scaffold for -0.xx.
  const signedWhole = cents < 0 ? whole === 0n ? -0 : -whole : whole;
  const exact = (activeLocale: string) => {
    const formatter = new Intl.NumberFormat(activeLocale, {
      style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
    const fractionFormatter = new Intl.NumberFormat(formatter.resolvedOptions().locale, {
      useGrouping: false, minimumIntegerDigits: 2, maximumFractionDigits: 0,
      numberingSystem: formatter.resolvedOptions().numberingSystem,
    });
    return formatter.formatToParts(signedWhole).map(p => p.type === 'fraction' ? fractionFormatter.format(fraction) : p.value).join('');
  };
  try { return exact(locale); }
  catch { try { return exact('en-US'); } catch { return `${currency || 'Unknown currency'} ${centsToInputString(cents)}`; } }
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
