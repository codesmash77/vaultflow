export const MONTH_NAMES = [
  'January','February','March','April','May','June','July','August','September','October','November','December',
] as const;
export const MIN_LEDGER_YEAR = 1900;
export const MAX_LEDGER_YEAR = 2200;

export function isLedgerPeriod(year: number, month: number) {
  return Number.isInteger(year) && year >= MIN_LEDGER_YEAR && year <= MAX_LEDGER_YEAR &&
    Number.isInteger(month) && month >= 1 && month <= 12;
}

export function fiscalStartDay(day: number): number {
  return Number.isInteger(day) && day >= 1 && day <= 28 ? day : 1;
}

/** Month labels name the calendar month in which the fiscal period starts.
 * Calendar-day arithmetic, never local midnight durations (DST-safe). */
export function shiftedLedgerMonth(year: number, month: number, delta: number) {
  const ordinal = year * 12 + month - 1 + delta;
  return { year: Math.floor(ordinal / 12), month: ((ordinal % 12 + 12) % 12) + 1 };
}

export function todayLedgerPeriod(today = new Date(), startDay = 1) {
  const year = today.getFullYear(), month = today.getMonth() + 1;
  return today.getDate() < fiscalStartDay(startDay)
    ? shiftedLedgerMonth(year, month, -1) : { year, month };
}

const DAY_MS = 86_400_000;
const dateIso = (dayMs: number) => new Date(dayMs).toISOString().slice(0, 10);
export function fiscalLedgerRange(year: number, month: number, startDay = 1) {
  const day = fiscalStartDay(startDay);
  const next = shiftedLedgerMonth(year, month, 1);
  const startMs = Date.UTC(year, month - 1, day);
  const endExclusiveMs = Date.UTC(next.year, next.month - 1, day);
  const totalDays = (endExclusiveMs - startMs) / DAY_MS;
  const dates = Array.from({ length: totalDays }, (_, index) => dateIso(startMs + index * DAY_MS));
  const start = dates[0], end = dates[dates.length - 1];
  const elapsedDays = (todayIso: string) => {
    if (todayIso <= start) return 1;
    if (todayIso >= end) return totalDays;
    const index = dates.indexOf(todayIso);
    return index < 0 ? 1 : index + 1;
  };
  return { start, end, dates, totalDays, elapsedDays };
}

export function todayLedgerDay(today = new Date()) {
  const { year, month } = todayLedgerPeriod(today);
  return year + '-' + String(month).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
}
