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
import { importTransactionsCsv, MAX_CSV_INPUT_BYTES } from '@/lib/csv';
import { formatCents } from '@/lib/money';
import type { Account, Category, Transaction } from '@/types/budget';

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: Account[];
  categories: Category[];
  currency: string;
  onImport: (txs: Transaction[]) => Promise<void>;
  onCreateAccount: (account: Account) => Promise<void>;
  onCreateCategory: (category: Category) => Promise<void>;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  accounts,
  categories,
  currency,
  onImport,
  onCreateAccount,
  onCreateCategory,
}: CsvImportDialogProps) {
  const [csvText, setCsvText] = useState('');
  const [inputError, setInputError] = useState('');

  const activeAccount = accounts.find((a) => !a.deleted_at);
  const fallbackExpenseCategory = categories.find((c) => !c.deleted_at && c.kind === 'Expense');

  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    const defaultAccountId = activeAccount?.id ?? 'pending-account';
    const fallbackCategoryId = fallbackExpenseCategory?.id ?? 'pending-category';
    const lookup = new Map(
      categories.filter((c) => !c.deleted_at).map((c) => [c.name.toLowerCase(), c.id])
    );
    return importTransactionsCsv(csvText, defaultAccountId, fallbackCategoryId, lookup);
  }, [csvText, activeAccount?.id, fallbackExpenseCategory?.id, categories]);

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
    if (!preview || preview.imported.length === 0) return;
    const nowIso = new Date().toISOString();

    let accountId = activeAccount?.id;
    if (!accountId) {
      const createdAcc: Account = {
        id: crypto.randomUUID(),
        name: 'Primary Account',
        kind: 'Checking',
        currency,
        opening_balance_cents: 0,
        archived: false,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      };
      await onCreateAccount(createdAcc);
      accountId = createdAcc.id;
    }

    let categoryId = fallbackExpenseCategory?.id;
    if (!categoryId) {
      const createdCat: Category = {
        id: crypto.randomUUID(),
        name: 'General',
        icon: 'tag',
        color: 'cyan',
        kind: 'Expense',
        monthly_limit_cents: 50_000,
        rollover_enabled: false,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      };
      await onCreateCategory(createdCat);
      categoryId = createdCat.id;
    }

    const finalized = preview.imported.map((tx) => ({
      ...tx,
      account_id: tx.account_id === 'pending-account' ? accountId! : tx.account_id,
      category_id: tx.category_id === 'pending-category' ? categoryId! : tx.category_id,
    }));

    await onImport(finalized);
    setCsvText('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import Ledger CSV</DialogTitle>
          <DialogDescription>
            Paste or upload VaultFlow CSV (`id,occurred_on,kind,merchant,category,account,amount`).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-100 hover:file:bg-zinc-700"
          />

          <textarea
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
                  <Badge variant="warning">{preview.skippedRows.length} skipped</Badge>
                )}
              </div>
              {preview.imported.slice(0, 3).map((tx) => (
                <div key={tx.id} className="flex justify-between text-zinc-300">
                  <span>
                    {tx.occurred_on} · {tx.merchant}
                  </span>
                  <span className="tabular-nums font-medium">
                    {formatCents(tx.amount_cents, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={!preview || preview.imported.length === 0}
              onClick={handleConfirm}
            >
              Import {preview?.imported.length ?? 0} Rows
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
