import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

/** The workspace's historical report grouping changes only after an explicit
 * save; incomplete numeric edits must never immediately reclassify history. */
export function FiscalMonthStartControl({ savedDay, onApply }: {
  savedDay: number;
  onApply: (day: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState(String(savedDay));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const day = Number(draft);
  const valid = /^\d{1,2}$/.test(draft) && Number.isInteger(day) && day >= 1 && day <= 28;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || day === savedDay || busy.current) return;
    busy.current = true;
    setPending(true); setError('');
    try { await onApply(day); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the fiscal start day.'); }
    finally { busy.current = false; setPending(false); }
  };
  return (
    <form className="space-y-1.5" onSubmit={event => void submit(event)}>
      <Label htmlFor="month-start-day">Fiscal Month Start Day (1–28)</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="month-start-day" type="number" inputMode="numeric" min={1} max={28} step={1}
          disabled={pending} value={draft} aria-invalid={!valid} aria-describedby={valid ? "month-start-explanation" : "month-start-explanation month-start-validation"}
          onChange={event => { setDraft(event.target.value); setError(''); }} className="min-w-0 flex-1 tabular-nums" />
        <Button type="submit" size="sm" disabled={!valid || day === savedDay || pending}>{pending ? 'Applying…' : 'Apply'}</Button>
      </div>
      <p id="month-start-explanation" className="text-xs text-zinc-400">
        For example, day 15 means a February fiscal month begins Feb 15 and ends Mar 14. Applying changes regroup reports, including past periods, but never changes saved transaction dates.
      </p>
      {!valid && <p id="month-start-validation" className="text-xs text-amber-400">Enter a whole number from 1 to 28.</p>}
      {valid && day !== savedDay && !pending && <p role="status" className="text-xs text-zinc-400">Not applied yet.</p>}
      {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
    </form>
  );
}
