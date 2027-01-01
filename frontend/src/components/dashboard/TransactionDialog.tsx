import { isUnconfirmedExpected } from '@/lib/expected-recurring';
import { todayLedgerDay } from '@/lib/calendar';
import { ConfirmRecordAction, type RecordAction } from '@/components/ui/confirm-record-action';
import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch, Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { AMOUNT_INPUT_HELP, centsToInputString, parseMoneyToCents } from '@/lib/money';
import { categoryNameError } from '@/lib/category-name';
import type { Account, AccountKind, Category, Transaction, TransactionDependencies, TransactionKind } from '@/types/budget';
import { ACCOUNT_KINDS, isAccountKind } from '@/types/budget';

interface TransactionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: Account[];
  categories: Category[];
  currency: string;
  editing?: Transaction | null;
  onSave: (tx: Transaction, dependencies?: TransactionDependencies) => Promise<void>;
  onDelete?: (txId: string) => Promise<void>;
  onCreateAccount: (account: Account) => Promise<void>;
  onCreateCategory: (category: Category) => Promise<void>;
}

export function TransactionDialog({
  open,
  onOpenChange,
  accounts,
  categories,
  currency,
  editing,
  onSave,
  onDelete,
}: TransactionDialogProps) {
  const activeAccounts = accounts.filter((a) => !a.deleted_at && !a.archived);
  const activeCategories = categories.filter((c) => !c.deleted_at);
  const [remove, setRemove] = useState<RecordAction | null>(null);
  const sourceAccounts = accounts.filter((a) => !a.deleted_at && (!a.archived || a.id === editing?.account_id));
  const destinationAccounts = accounts.filter((a) => !a.deleted_at && (!a.archived || a.id === editing?.transfer_account_id));


  const [kind, setKind] = useState<TransactionKind>('Expense');
  const [merchant, setMerchant] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [accountId, setAccountId] = useState('');
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountKind, setNewAccountKind] = useState<AccountKind>('Checking');
  const [transferAccountId, setTransferAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [createCategory, setCreateCategory] = useState(false);
  const [occurredOn, setOccurredOn] = useState(todayLedgerDay);
  const [note, setNote] = useState('');
  const [cleared, setCleared] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCreateCategory(false);
    setNewAccountKind('Checking');
    if (editing) {
      setKind(editing.kind);
      setMerchant(editing.merchant);
      setAmountInput(centsToInputString(editing.amount_cents));
      setAccountId(editing.account_id);
      setTransferAccountId(editing.transfer_account_id ?? activeAccounts[1]?.id ?? '');
      setCategoryId(editing.category_id);
      setNewAccountName('');
      setNewCategoryName('');
      setOccurredOn(editing.occurred_on);
      setNote(editing.note);
      setCleared(editing.status === 'Cleared');
      setError(null);
    } else {
      setKind('Expense');
      setMerchant('');
      setAmountInput('');
      setAccountId(activeAccounts[0]?.id ?? '');
      setTransferAccountId(activeAccounts[1]?.id ?? '');
      setCategoryId(
        activeCategories.find((c) => c.kind === 'Expense')?.id ?? ''
      );
      setNewAccountName('');
      setNewCategoryName('');
      setOccurredOn(todayLedgerDay());
      setNote('');
      setCleared(true);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const filteredCategories = activeCategories.filter((c) =>
    kind === 'Income' ? c.kind === 'Income' : c.kind === 'Expense'
  );

  const needsNewCategory = createCategory || filteredCategories.length === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const cents = parseMoneyToCents(amountInput);
    if (cents === null || cents <= 0) {
      setError(`Enter a valid positive amount. ${AMOUNT_INPUT_HELP}`);
      return;
    }
    if (!merchant.trim()) {
      setError('Merchant or description is required.');
      return;
    }

    const nowIso = new Date().toISOString();

    const dependencies: TransactionDependencies = {};
    let resolvedAccountId = accountId;
    if (!resolvedAccountId) {
      const accName = newAccountName.trim();
      if (kind === 'Transfer' || !accName) {
        setError(kind === 'Transfer' ? 'Add two accounts before creating a transfer.' : 'Enter a name for your first account.');
        return;
      }
      if (!isAccountKind(newAccountKind)) { setError('Choose a supported account type.'); return; }
      dependencies.account = {
        id: crypto.randomUUID(), name: accName, kind: newAccountKind, currency,
        opening_balance_cents: 0, archived: false, created_at: nowIso, updated_at: nowIso, deleted_at: null,
      };
      resolvedAccountId = dependencies.account.id;
    }

    if (kind === 'Transfer' && (!transferAccountId || transferAccountId === resolvedAccountId)) {
      setError('Transfers require two distinct accounts.');
      return;
    }

    let resolvedCategoryId = filteredCategories.some((c) => c.id === categoryId)
      ? categoryId
      : '';
    if (kind !== 'Transfer' && needsNewCategory) {
      const catName = newCategoryName.trim();
      const nameIssue = categoryNameError(catName, kind, activeCategories);
      if (nameIssue) {
        setError(nameIssue);
        return;
      }
      dependencies.category = {
        id: crypto.randomUUID(), name: catName, icon: 'tag',
        color: kind === 'Income' ? 'emerald' : 'cyan',
        kind: kind === 'Income' ? 'Income' : 'Expense', monthly_limit_cents: null,
        rollover_enabled: false, created_at: nowIso, updated_at: nowIso, deleted_at: null,
      };
      resolvedCategoryId = dependencies.category.id;
    } else if (kind !== 'Transfer' && !resolvedCategoryId) {
      setError('Select an active category or create a new one.');
      return;
    }

    const nextTx: Transaction = {
      id: editing?.id ?? crypto.randomUUID(),
      account_id: resolvedAccountId,
      category_id: kind === 'Transfer' ? resolvedAccountId : resolvedCategoryId,
      transfer_account_id: kind === 'Transfer' ? transferAccountId : null,
      kind,
      amount_cents: cents,
      merchant: merchant.trim(),
      note: note.trim(),
      occurred_on: occurredOn,
      status: cleared ? 'Cleared' : 'Pending',
      tags: editing?.tags ?? [],
      created_at: editing?.created_at ?? nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };

    saving.current = true; setBusy(true);
    try {
      await onSave(nextTx, dependencies);
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the transaction.');
    } finally { saving.current = false; setBusy(false); }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Transaction' : 'Log Transaction'}</DialogTitle>
          <DialogDescription>
            Record an expense, income, or account transfer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Tabs
            value={kind}
            onValueChange={(v) => {
              const nextKind = v as TransactionKind;
              setKind(nextKind);
              setCreateCategory(false);
              setNewCategoryName('');
              setError(null);
              const matching = activeCategories.find((c) =>
                nextKind === 'Income' ? c.kind === 'Income' : c.kind === 'Expense'
              );
              setCategoryId(matching ? matching.id : '');
            }}
          >
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="Expense">Expense</TabsTrigger>
              <TabsTrigger value="Income">Income</TabsTrigger>
              <TabsTrigger value="Transfer">Transfer</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tx-amount">Amount ({accounts.find(a => a.id === accountId)?.currency ?? currency})</Label>
              <Input
                id="tx-amount"
                placeholder="42.50"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="tabular-nums"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tx-date">Date</Label>
              <Input
                id="tx-date"
                type="date"
                value={occurredOn}
                onChange={(e) => setOccurredOn(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-merchant">Merchant / Description</Label>
            <Input
              id="tx-merchant"
              placeholder="Whole Foods Market"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{kind === 'Transfer' ? 'From Account' : 'Account'}</Label>
              {sourceAccounts.length > 0 ? (
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Account" />
                  </SelectTrigger>
                  <SelectContent>
                    {sourceAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name} · {acc.currency}{acc.archived ? " (archived)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <>
                  <Input
                    placeholder="New account (e.g. Checking)"
                    value={newAccountName}
                    onChange={(e) => setNewAccountName(e.target.value)}
                    required
                  />
                  <Label htmlFor="tx-new-account-kind">Account Type</Label>
                  <Select value={newAccountKind} onValueChange={v => { if (isAccountKind(v)) setNewAccountKind(v); }}>
                    <SelectTrigger id="tx-new-account-kind"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_KINDS.map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </>
              )}
            </div>

            {kind === 'Transfer' ? (
              <div className="space-y-1.5">
                <Label>To Account</Label>
                {destinationAccounts.some((acc) => acc.id !== accountId) ? (
                  <Select value={transferAccountId} onValueChange={setTransferAccountId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Destination" />
                    </SelectTrigger>
                    <SelectContent>
                      {destinationAccounts.filter((acc) => acc.id !== accountId).map((acc) => (
                        <SelectItem key={acc.id} value={acc.id}>
                          {acc.name} · {acc.currency}{acc.archived ? " (archived)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="pt-2 text-xs text-amber-400">
                    Add a 2nd account in Accounts first.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor={needsNewCategory ? 'tx-new-category' : 'tx-category'}>Category</Label>
                {!needsNewCategory ? (
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger id="tx-category" aria-label="Category">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="tx-new-category"
                    aria-label="New category name"
                    placeholder={
                      kind === 'Income'
                        ? 'New category (e.g. Salary)'
                        : 'New category (e.g. Groceries)'
                    }
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    required
                  />
                )}
                {filteredCategories.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="min-h-[44px] w-full whitespace-normal" onClick={() => {
                    setCreateCategory(!createCategory); setNewCategoryName(''); setError(null);
                  }}>
                    {needsNewCategory ? 'Choose existing category' : '+ New category'}
                  </Button>
                )}
                {needsNewCategory && <p className="text-[11px] text-zinc-400">Saved with this transaction.</p>}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            {editing && isUnconfirmedExpected(editing) && <p className="text-xs text-amber-300">Expected scheduled entry. It is excluded from actual balances until you explicitly mark it Cleared and save. Its date, account, category and kind are fixed; delete or skip it and log a different event separately.</p>}
            <Label htmlFor="tx-note">Note (optional)</Label>
            <Input
              id="tx-note"
              placeholder="Receipt memo or split details"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2">
            <div>
              <p className="text-xs font-medium text-zinc-200">Cleared Transaction</p>
              <p className="text-[11px] text-zinc-400">Turn off for pending card holds</p>
            </div>
            <Switch aria-label="Cleared transaction" checked={cleared} onCheckedChange={setCleared} />
          </div>

          {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {editing && onDelete && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setRemove({
                    title: 'Delete this transaction?',
                    detail: 'This removes the entry from the ledger and recalculates balances and budgets.',
                    run: async () => { await onDelete(editing.id); onOpenChange(false); },
                  })}
                >
                  Delete
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>{editing ? 'Save Changes' : 'Add Transaction'}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
    </>
  );
}
