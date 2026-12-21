import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { MAX_LEDGER_YEAR, MIN_LEDGER_YEAR, MONTH_NAMES, isLedgerPeriod, todayLedgerPeriod } from '@/lib/calendar';

interface MonthNavigatorProps {
  year: number;
  month: number;
  onStep: (delta: -1 | 1) => void;
  onSelect: (year: number, month: number) => void;
}

export function MonthNavigator({ year, month, onStep, onSelect }: MonthNavigatorProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const shell = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const monthInput = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (!open) return;
    monthInput.current?.focus();
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !shell.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);
  const [draftYear, setDraftYear] = useState(String(year));
  const [draftMonth, setDraftMonth] = useState(month);
  const candidateYear = Number(draftYear);
  const valid = draftYear.length === 4 && isLedgerPeriod(candidateYear, draftMonth);
  const currentLabel = MONTH_NAMES[month - 1] + ' ' + year;

  function select(nextYear: number, nextMonth: number) {
    if (!isLedgerPeriod(nextYear, nextMonth)) return;
    onSelect(nextYear, nextMonth);
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={shell} className="vf-period-anchor relative inline-flex min-w-0 items-center rounded-full border border-white/10 bg-zinc-900/80 px-1 py-0.5">
      <Button
        type="button" size="icon" variant="ghost" aria-label="Previous month"
        className="h-10 w-10 shrink-0 rounded-full" disabled={year === MIN_LEDGER_YEAR && month === 1}
        onClick={() => onStep(-1)}
      ><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
      <Button ref={trigger} type="button" variant="ghost" aria-label={'Choose month and year; showing ' + currentLabel}
        aria-controls={open ? id : undefined} aria-expanded={open} aria-haspopup="dialog"
        className="h-10 min-w-[7.25rem] rounded-full px-2 text-xs font-semibold" title="Jump to month and year"
        onClick={() => {
          if (!open) { setDraftYear(String(year)); setDraftMonth(month); }
          setOpen(!open);
        }}>
        <span aria-live="polite">{currentLabel}</span><ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      {open && <section id={id} className="vf-period-menu" role="dialog" aria-labelledby={id+'-title'}>
          <h2 id={id+'-title'}>Jump to a month</h2>
          <p className="vf-period-hint">Only changes the period shown here.</p>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (valid) select(candidateYear, draftMonth);
          }}>
            <div className="space-y-1.5">
              <Label htmlFor="ledger-period-month">Month</Label>
              <select ref={monthInput} id="ledger-period-month" value={draftMonth} onChange={(event) => setDraftMonth(Number(event.target.value))}
                className="block h-11 w-full rounded-lg border border-white/15 bg-zinc-900/90 px-3 text-sm text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {MONTH_NAMES.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ledger-period-year">Year</Label>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="icon" variant="outline" className="h-11 w-11 shrink-0"
                  aria-label="Previous year" disabled={!valid || candidateYear <= MIN_LEDGER_YEAR}
                  onClick={() => setDraftYear(String(candidateYear - 1))}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Input id="ledger-period-year" type="number" inputMode="numeric" className="h-11 min-w-0 text-center tabular-nums"
                  min={MIN_LEDGER_YEAR} max={MAX_LEDGER_YEAR} step={1} required value={draftYear}
                  onChange={(event) => setDraftYear(event.target.value)} />
                <Button type="button" size="icon" variant="outline" className="h-11 w-11 shrink-0"
                  aria-label="Next year" disabled={!valid || candidateYear >= MAX_LEDGER_YEAR}
                  onClick={() => setDraftYear(String(candidateYear + 1))}>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => {
                const current = todayLedgerPeriod();
                select(current.year, current.month);
              }}>This month</Button>
              <Button type="submit" disabled={!valid}>Go to month</Button>
            </div>
          </form>
      </section>}
      <Button
        type="button" size="icon" variant="ghost" aria-label="Next month"
        className="h-10 w-10 shrink-0 rounded-full" disabled={year === MAX_LEDGER_YEAR && month === 12}
        onClick={() => onStep(1)}
      ><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
    </div>
  );
}
