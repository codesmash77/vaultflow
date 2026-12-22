import { assertLedgerBackup, MAX_BACKUP_INPUT_BYTES } from '@/lib/backup';
import { ConfirmRecordAction, type RecordAction } from '@/components/ui/confirm-record-action';
import { PORTFOLIO_MODE } from '@/lib/mode';
import React, { useState } from 'react';
import { BarList, ChartBoundary } from '@/components/charts/lazy-ledger-charts';
import {
  Download,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { CardSpotlight } from '@/components/aceternity';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ServerHealth } from '@/lib/api';
import { computeAccountBalance } from '@/lib/analytics';
import { formatCents, parseMoneyToCents } from '@/lib/money';
import type { SyncStatus } from '@/hooks/useBudgetStore';
import type { Account, AccountKind, BudgetSettings, LedgerSnapshot } from '@/types/budget';

interface AccountsViewProps {
  snapshot: LedgerSnapshot;
  onCheckExport?: (shown: LedgerSnapshot) => Promise<boolean>;
  syncStatus: SyncStatus;
  pendingCount: number;
  serverHealth: ServerHealth | null;
  onForceSync: () => Promise<void>;
  onSaveAccount: (account: Account) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onUpdateSettings: (settings: BudgetSettings) => Promise<void>;
  onRestoreSnapshot: (snapshot: LedgerSnapshot) => Promise<void>;
  onResetWorkspace: () => Promise<void>;
}

export function AccountsView({
  snapshot,
  onCheckExport,
  syncStatus,
  pendingCount,
  serverHealth,
  onForceSync,
  onSaveAccount,
  onDeleteAccount,
  onUpdateSettings,
  onRestoreSnapshot,
  onResetWorkspace,
}: AccountsViewProps) {
  const activeAccounts = snapshot.accounts.filter((a) => !a.deleted_at && !a.archived);
  const archivedAccounts = snapshot.accounts.filter((a) => !a.deleted_at && a.archived);
  const [remove, setRemove] = useState<RecordAction | null>(null);
  const [accountError, setAccountError] = useState('');
  const currency = snapshot.settings.default_currency;

  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('Checking');
  const [accountCurrency, setAccountCurrency] = useState(currency);
  const [openingInput, setOpeningInput] = useState('0.00');
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const accountBalances = activeAccounts.map((acc) => ({
    account: acc,
    balanceCents: computeAccountBalance(acc, snapshot.transactions),
  }));

  const barListData = accountBalances.map((item) => ({
    name: `${item.account.name} (${item.account.kind})`,
    value: Math.max(Number((item.balanceCents / 100).toFixed(2)), 0),
  }));

  const openCreateAccount = () => {
    setEditingAccount(null);
    setAccountError('');
    setName('');
    setKind('Checking');
    setAccountCurrency(currency);
    setOpeningInput('0.00');
    setAccountDialogOpen(true);
  };

  const openEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccountError('');
    setName(acc.name);
    setKind(acc.kind);
    setAccountCurrency(acc.currency);
    setOpeningInput((acc.opening_balance_cents / 100).toFixed(2));
    setAccountDialogOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const openingCents = parseMoneyToCents(openingInput);
    if (!name.trim() || openingCents === null) return;
    const now = new Date().toISOString();
    try {
    await onSaveAccount({
      id: editingAccount?.id ?? crypto.randomUUID(),
      name: name.trim(),
      kind,
      currency: accountCurrency,
      opening_balance_cents: openingCents,
      archived: false,
      created_at: editingAccount?.created_at ?? now,
      updated_at: now,
      deleted_at: null,
    });
    setAccountDialogOpen(false);
    } catch (cause) {
      setAccountError(cause instanceof Error ? cause.message : "Could not save the account.");
    }
  };

  const confirmRemoveAccount = (account: Account) => {
    const hasHistory = snapshot.transactions.some((tx) => !tx.deleted_at &&
      (tx.account_id === account.id || tx.transfer_account_id === account.id));
    const hasSchedules = snapshot.recurring_rules.some((rule) => !rule.deleted_at && rule.account_id === account.id);
    if (hasSchedules) {
      setRemove({ title: 'Account has linked schedules', detail: 'Move or delete the linked recurring schedules before removing this account. Your ledger is unchanged.' });
    } else if (hasHistory) {
      setRemove({
        title: 'Archive account: ' + account.name + '?',
        detail: 'This account has transaction history. Archiving hides it from active accounts, keeps every transaction, and can be undone.',
        label: 'Archive Account',
        run: () => onSaveAccount({ ...account, archived: true, updated_at: new Date().toISOString() }),
      });
    } else {
      setRemove({
        title: 'Delete account: ' + account.name + '?',
        detail: 'This removes the account and its opening balance. There are no linked transactions or schedules.',
        run: () => onDeleteAccount(account.id),
      });
    }
  };

  const handleExportJsonBackup = async () => {
    try { if (onCheckExport) await onCheckExport(snapshot); }
    catch (error) { setBackupFeedback(error instanceof Error ? error.message : 'Could not verify the ledger. No file was exported.'); return; }
    setBackupFeedback('');
    const json = JSON.stringify(snapshot, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vaultflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setBackupFeedback('Downloaded full JSON backup.');
  };

  const handleRestoreJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_INPUT_BYTES) throw new Error("Backups must be 20 MB or less. Your ledger was not changed.");
      const parsed: unknown = JSON.parse(await file.text());
      assertLedgerBackup(parsed);
      setRemove({
        title: 'Replace this local ledger?',
        detail: 'The backup contains ' + parsed.accounts.length + ' accounts and ' + parsed.transactions.length +
          ' transactions. Export your current ledger first if you want to keep a copy.',
        label: 'Restore Backup',
        run: async () => {
          await onRestoreSnapshot(parsed);
          setBackupFeedback('Backup restored to this browser.');
        },
      });
    } catch (cause) {
      setBackupFeedback(cause instanceof Error ? cause.message : 'Could not read the backup. Nothing changed.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Accounts & Vault Settings</h2>
          <p className="text-xs text-zinc-400">
            Live integer-cent balances, portable backups, currency settings, and sync telemetry
          </p>
        </div>
        <Button size="sm" onClick={openCreateAccount}>
          <Plus className="h-3.5 w-3.5" /> Add Account
        </Button>
      </div>

      {accountBalances.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-xs text-zinc-400">
              No accounts added yet. Add your checking, savings, cash, or credit card accounts.
            </p>
            <Button size="sm" variant="outline" onClick={openCreateAccount}>
              <Plus className="h-3.5 w-3.5" /> Create First Account
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {accountBalances.map(({ account, balanceCents }) => (
            <CardSpotlight key={account.id}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-xl bg-cyan-500/15 p-2 text-cyan-400">
                    <Landmark className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">{account.name}</h3>
                    <p className="text-xs text-zinc-400">
                      {account.kind} · {account.currency}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Edit ${account.name}`}
                    onClick={() => openEditAccount(account)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${account.name}`}
                    onClick={() => confirmRemoveAccount(account)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  </Button>
                </div>
              </div>
              <p
                className={`mt-4 text-2xl font-bold tracking-tight tabular-nums ${
                  balanceCents < 0 ? 'text-rose-400' : 'text-zinc-50'
                }`}
              >
                {formatCents(balanceCents, account.currency)}
              </p>
            </CardSpotlight>
          ))}
        </div>
      )}

      <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
      {archivedAccounts.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Archived Accounts</CardTitle><CardDescription>Archives retain their full transaction history.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {archivedAccounts.map((account) => (
              <div key={account.id} className="flex items-center justify-between gap-2">
                <span>{account.name}</span>
                <Button variant="outline" size="sm" onClick={() => setRemove({
                  title: 'Restore account: ' + account.name + '?',
                  detail: 'This account will be available for new transactions again.',
                  label: 'Restore Account',
                  run: () => onSaveAccount({ ...account, archived: false, updated_at: new Date().toISOString() }),
                })}>Restore {account.name}</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Positive Asset Distribution</CardTitle>
            <CardDescription>Computed deterministically from ledger transactions</CardDescription>
          </CardHeader>
          <CardContent>
            {barListData.length === 0 ? (
              <p className="text-xs text-zinc-500">Add an account to view asset distribution.</p>
            ) : (
              <ChartBoundary height="h-32"><BarList
                data={barListData}
                valueFormatter={(n: number) => `$${n.toLocaleString('en-US')}`}
              /></ChartBoundary>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-emerald-400" />
              Workspace Preferences
            </CardTitle>
            <CardDescription>{PORTFOLIO_MODE ? "Saved in this browser" : "Synced across devices via /api/v1/sync"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Default Currency</Label>
              <Select
                value={snapshot.settings.default_currency}
                onValueChange={(nextCurrency) =>
                  void onUpdateSettings({
                    ...snapshot.settings,
                    default_currency: nextCurrency,
                    updated_at: new Date().toISOString(),
                  }).catch((error: unknown) => setBackupFeedback(error instanceof Error ? error.message : "Could not save settings."))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD ($)</SelectItem>
                  <SelectItem value="EUR">EUR (€)</SelectItem>
                  <SelectItem value="GBP">GBP (£)</SelectItem>
                  <SelectItem value="AED">AED</SelectItem>
                  <SelectItem value="INR">INR (₹)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Display Locale</Label>
              <Select
                value={snapshot.settings.locale}
                onValueChange={(locale) =>
                  void onUpdateSettings({
                    ...snapshot.settings,
                    locale,
                    updated_at: new Date().toISOString(),
                  }).catch((error: unknown) => setBackupFeedback(error instanceof Error ? error.message : "Could not save settings."))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en-US">en-US</SelectItem>
                  <SelectItem value="en-GB">en-GB</SelectItem>
                  <SelectItem value="de-DE">de-DE</SelectItem>
                  <SelectItem value="en-AE">en-AE</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="month-start-day">Fiscal Month Start Day (1–28)</Label>
              <Input
                id="month-start-day"
                type="number"
                min={1}
                max={28}
                value={snapshot.settings.month_start_day}
                onChange={(e) => {
                  const day = Number.parseInt(e.target.value, 10);
                  if (Number.isInteger(day) && day >= 1 && day <= 28) {
                    void onUpdateSettings({
                      ...snapshot.settings,
                      month_start_day: day,
                      updated_at: new Date().toISOString(),
                    }).catch((error: unknown) => setBackupFeedback(error instanceof Error ? error.message : "Could not save settings."));
                  }
                }}
                className="tabular-nums"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-cyan-400" />
              {PORTFOLIO_MODE ? "Local backup" : "Portable Backup & Sync"}
            </CardTitle>
            <CardDescription>{PORTFOLIO_MODE ? "Saved only in this browser" : "Local JSON backup or private Rust server sync"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Storage Mode</span>
              <Badge variant={syncStatus === 'synced' ? 'default' : 'warning'}>
                {syncStatus}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Queued Outbox</span>
              <span className="tabular-nums font-medium text-zinc-200">{pendingCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Engine</span>
              <span className="text-zinc-200">
                {serverHealth ? `${serverHealth.storage} v${serverHealth.version}` : 'IndexedDB local'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {!PORTFOLIO_MODE && <Button size="sm" variant="outline" onClick={() => void onForceSync()}>
                <RefreshCw className="h-3.5 w-3.5" /> Sync
              </Button>}
              <Button size="sm" variant="outline" onClick={handleExportJsonBackup}>
                <Download className="h-3.5 w-3.5" /> JSON Backup
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800">
                <Upload className="h-3.5 w-3.5" /> Restore JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreJsonFile}
                  className="hidden"
                />
              </label>

              <Button
                size="sm"
                variant="ghost"
                className="text-rose-400 hover:text-rose-300"
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Data
              </Button>
            </div>

            {backupFeedback && <p className="text-[11px] text-emerald-400">{backupFeedback}</p>}
          </CardContent>
        </Card>
      </div>

      <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingAccount ? 'Edit Account' : 'Add Ledger Account'}</DialogTitle>
            <DialogDescription>
              Create or update a checking, savings, card, or cash account
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAccount} className="space-y-4">
            {accountError && <p role="alert" className="text-sm text-rose-400">{accountError}</p>}
            <div className="space-y-1.5">
              <Label htmlFor="acc-name">Account Name</Label>
              <Input
                id="acc-name"
                placeholder="Main Checking"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Account Type</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as AccountKind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Checking">Checking</SelectItem>
                    <SelectItem value="Savings">Savings</SelectItem>
                    <SelectItem value="Credit">Credit</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Investment">Investment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select value={accountCurrency} onValueChange={setAccountCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="GBP">GBP</SelectItem>
                    <SelectItem value="AED">AED</SelectItem>
                    <SelectItem value="INR">INR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-opening">Opening Balance</Label>
                <Input
                  id="acc-opening"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAccountDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingAccount ? 'Save Account' : 'Create Account'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Local Workspace?</DialogTitle>
            <DialogDescription>
              This clears all local IndexedDB accounts, categories, transactions, goals, and
              queued sync items. Export a JSON backup first if you want to keep a copy.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmResetOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                try {
                  await onResetWorkspace();
                  setConfirmResetOpen(false);
                  setBackupFeedback('Local workspace cleared.');
                } catch (error) {
                  setConfirmResetOpen(false);
                  setBackupFeedback(error instanceof Error ? error.message : 'Could not reset the workspace.');
                }
              }}
            >
              Confirm Reset
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
