import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { planCsvImport, MAX_CSV_INPUT_BYTES, type CsvImportDependencies } from '@/lib/csv';
import { formatCents } from '@/lib/money';
import type { LedgerSnapshot, Transaction } from '@/types/budget';

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: LedgerSnapshot;
  onImport: (txs: Transaction[], dependencies: CsvImportDependencies) => Promise<void>;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  snapshot,
  onImport,
}: CsvImportDialogProps) {
  const [csvText, setCsvText] = useState('');
  const [inputError, setInputError] = useState('');
  const [selectedId,setSelectedId] = useState('');
  const [saving,setSaving] = useState(false);
  const activeAccounts=snapshot.accounts.filter(a=>!a.deleted_at&&!a.archived);
  const activeAccount=activeAccounts.find(a=>a.id===selectedId)??activeAccounts[0];
  const currency=snapshot.settings.default_currency;
  const preview = useMemo(()=>csvText.trim()?planCsvImport(csvText,snapshot,activeAccount?.id??''):null,[csvText,snapshot,activeAccount?.id]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_CSV_INPUT_BYTES) {
        rejectLargeCsv();
        return;
      }
      setCsvText(await file.text());
      setInputError('');
    } catch {
      setCsvText('');
      setInputError('Could not read this CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const rejectLargeCsv = () => {
    setCsvText('');
    setInputError('CSV imports must be 2 MB or less.');
  };

  const handleConfirm = async () => {
    if (!preview || preview.imported.length === 0 || preview.skippedRows.length || saving) return;
    setSaving(true);setInputError('');
    try {
      await onImport(preview.imported,{accounts:preview.accounts,categories:preview.categories,expectedAccountId:preview.imported[0].account_id,expectedAccountName:preview.accountName,expectedCurrency:preview.currency,invalidRows:preview.skippedRows.length,expectedRows:preview.imported.length});
      setCsvText('');onOpenChange(false);
    }catch(error){setInputError(error instanceof Error?error.message:'Could not import CSV. No changes were saved.');}
    finally{setSaving(false);}
  };

  return (
    <Dialog open={open} onOpenChange={value=>{if(!saving)onOpenChange(value);}}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import Ledger CSV</DialogTitle>
          <DialogDescription>
            Paste or upload VaultFlow CSV (`id,occurred_on,kind,merchant,category,account,amount`).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-xs text-zinc-400">Destination: {preview?.accountName || activeAccount?.name || 'New Primary Account'} ({preview?.currency ?? activeAccount?.currency ?? currency}). Rows without a currency use this denomination. All rows must validate before saving. Use JSON backup for full-account restoration.</p>
          {activeAccounts.length>0 && <label className="block text-xs text-zinc-400">Destination account<select className="mt-1 block w-full rounded-md border border-white/20 bg-zinc-900 p-2 text-zinc-100" value={activeAccount?.id??''} disabled={saving} onChange={e=>{setSelectedId(e.target.value);setInputError('');}}>{activeAccounts.map(a=><option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}</select></label>}
          <input
            disabled={saving}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-100 hover:file:bg-zinc-700"
          />

          <textarea
            disabled={saving}
            rows={6}
            value={csvText}
            onChange={(e) => {
              const text = e.target.value;
              if (text.length > MAX_CSV_INPUT_BYTES || new TextEncoder().encode(text).length > MAX_CSV_INPUT_BYTES) {
                rejectLargeCsv();
              } else {
                setCsvText(text);
                setInputError('');
              }
            }}
            placeholder="uuid,2026-02-14,Expense,Blue Bottle,Dining,Checking,-14.50,USD,Cleared,Latte"
            className="w-full rounded-xl border border-white/15 bg-zinc-900/90 p-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />

          {inputError && <p role="alert" className="text-xs text-amber-300">{inputError}</p>}

          {preview && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-zinc-900/60 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant="default">{preview.imported.length} valid rows</Badge>
                {preview.skippedRows.length > 0 && (
                  <Badge variant="warning">{preview.skippedRows.length} invalid</Badge>
                )}
              </div>
              {preview.skippedRows.length === 0 && (preview.accounts.length>0||preview.categories.length>0) && <p className="text-zinc-300">Will create {preview.accounts.length} account(s) and {preview.categories.length} categor{preview.categories.length===1?'y':'ies'} without budget limits, in one save.</p>}
              {preview.skippedRows.length > 0 && <ul className="list-disc pl-4 text-amber-300">{preview.skippedRows.slice(0, 5).map(row => <li key={row.line}>Row {row.line}: {row.reason}</li>)}{preview.skippedRows.length > 5 && <li>{preview.skippedRows.length - 5} more skipped rows</li>}</ul>}
              {preview.imported.slice(0, 3).map((tx) => (
                <div key={tx.id} className="flex justify-between text-zinc-300">
                  <span>
                    {tx.occurred_on} · {tx.merchant}
                  </span>
                  <span className="tabular-nums font-medium">
                    {formatCents(tx.amount_cents, preview.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !preview || preview.imported.length === 0 || preview.skippedRows.length > 0}
              onClick={handleConfirm}
            >
              {saving ? 'Saving…' : `Import ${preview?.imported.length ?? 0} Rows`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
