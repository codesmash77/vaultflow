export const MONTH_NAMES = [
  'January','February','March','April','May','June','July','August','September','October','November','December',
] as const;
export const MIN_LEDGER_YEAR = 1900;
export const MAX_LEDGER_YEAR = 2200;

export function isLedgerPeriod(year: number, month: number) {
  return Number.isInteger(year) && year >= MIN_LEDGER_YEAR && year <= MAX_LEDGER_YEAR &&
    Number.isInteger(month) && month >= 1 && month <= 12;
}

export function todayLedgerPeriod(today = new Date()) {
  return { year: today.getFullYear(), month: today.getMonth() + 1 };
}

export function todayLedgerDay(today = new Date()) {
  const { year, month } = todayLedgerPeriod(today);
  return year + '-' + String(month).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
}
