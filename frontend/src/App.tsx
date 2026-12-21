import { readVaultPreferences, writeVaultPreferences, type VaultView } from '@/lib/preferences';
import { LegalLink } from '@/components/dashboard/LegalLink';
import { AppearanceMenu } from '@/components/aceternity/AppearanceMenu';
import { MonthNavigator } from '@/components/dashboard/MonthNavigator';
import { PORTFOLIO_MODE } from '@/lib/mode';
import { WoodlandBackdrop, WoodlandGlimmers, WoodlandMark } from '@/components/aceternity/Woodland';
import './woodland.css';
import './vault-theme.css';
import { useVaultTheme } from '@/hooks/useVaultTheme';
import { useAmbientMotion } from '@/hooks/useAmbientMotion';
import { useWoodlandAudio } from '@/hooks/useWoodlandAudio';
import { useEffect, useState } from 'react';
import {
  CloudOff,
  Download,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  PieChart,
  Plus,
  RefreshCw,
  Target,
  Wifi,
} from 'lucide-react';
import {
  FloatingDock,
  HoverBorderGradient,
  type DockItem,
} from '@/components/aceternity';
import { CsvImportDialog } from '@/components/dashboard/CsvImportDialog';
import { TransactionDialog } from '@/components/dashboard/TransactionDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AccountsView } from '@/components/views/AccountsView';
import { BudgetsView } from '@/components/views/BudgetsView';
import { LedgerView } from '@/components/views/LedgerView';
import { OverviewView } from '@/components/views/OverviewView';
import { PlanningView } from '@/components/views/PlanningView';
import { useBudgetStore } from '@/hooks/useBudgetStore';
import type { Transaction } from '@/types/budget';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [activeTab, chooseActiveTab] = useState<VaultView>(() => readVaultPreferences().view);
  const setActiveTab = (view: VaultView) => {
    chooseActiveTab(view);
    writeVaultPreferences({ view });
  };
  const periodView = activeTab === 'overview' || activeTab === 'budgets' ? activeTab : null;
  const {
    snapshot,
    monthlySummary,
    selectedYear,
    selectedMonth,
    stepMonth,
    selectMonth,
    syncStatus,
    pendingCount,
    serverHealth,
    flushSync,
    upsertTransaction,
    batchImportTransactions,
    deleteTransaction,
    upsertCategory,
    deleteCategory,
    upsertAccount,
    deleteAccount,
    upsertGoal,
    deleteGoal,
    upsertRecurringRule,
    deleteRecurringRule,
    materializeRule,
    updateSettings,
    restoreSnapshot,
    resetWorkspace,
  } = useBudgetStore(periodView ?? "overview");

  const ambient = useAmbientMotion();
  const audio = useWoodlandAudio();
  const { theme, chooseTheme } = useVaultTheme();
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const dockItems: DockItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <LayoutDashboard className="h-4 w-4" />,
      active: activeTab === 'overview',
      onClick: () => setActiveTab('overview'),
    },
    {
      id: 'ledger',
      label: 'Ledger',
      icon: <ListOrdered className="h-4 w-4" />,
      active: activeTab === 'ledger',
      onClick: () => setActiveTab('ledger'),
    },
    {
      id: 'budgets',
      label: 'Budgets',
      icon: <PieChart className="h-4 w-4" />,
      active: activeTab === 'budgets',
      onClick: () => setActiveTab('budgets'),
    },
    {
      id: 'planning',
      label: 'Goals & Bills',
      icon: <Target className="h-4 w-4" />,
      active: activeTab === 'planning',
      onClick: () => setActiveTab('planning'),
    },
    {
      id: 'accounts',
      label: 'Accounts',
      icon: <Landmark className="h-4 w-4" />,
      active: activeTab === 'accounts',
      onClick: () => setActiveTab('accounts'),
    },
  ];

  const openCreateTx = () => {
    setEditingTx(null);
    setTxDialogOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxDialogOpen(true);
  };

  return (
    <div className="vf-shell" data-still={ambient.still} data-motion={ambient.motion}><WoodlandBackdrop /><WoodlandGlimmers />

      <div className="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 lg:px-8">
        <header className="vf-masthead vf-main-header">
          <div className="vf-brand">
            <WoodlandMark />
            <h1 className="vf-wordmark">VaultFlow</h1>
          </div>
          <div className="vf-primary-actions">
            <HoverBorderGradient onClick={openCreateTx} containerClassName="min-h-11 shrink-0" className="vf-primary-log-label">
              <Plus className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="vf-primary-log-full">Log Transaction</span>
              <span className="vf-primary-log-short">Log</span>
            </HoverBorderGradient>
            <AppearanceMenu theme={theme} chooseTheme={chooseTheme} ambient={ambient} audio={audio} />
          </div>
        </header>
        {(periodView || !PORTFOLIO_MODE || installPrompt) && <div className="vf-period-toolbar" role="group" aria-label={periodView ? "Ledger period" : "Ledger utilities"}>
          {periodView && <MonthNavigator key={periodView} year={selectedYear} month={selectedMonth} onStep={stepMonth} onSelect={selectMonth} />}
          <div className="flex items-center gap-2">
            {!PORTFOLIO_MODE && <button
              type="button"
              onClick={() => void flushSync()}
              className="inline-flex items-center"
              title="Sync now"
            >
              <Badge
                variant={
                  syncStatus === 'synced'
                    ? 'default'
                    : syncStatus === 'syncing'
                      ? 'info'
                      : 'warning'
                }
              >
                {syncStatus === 'synced' ? (
                  <Wifi className="h-3 w-3" />
                ) : syncStatus === 'syncing' ? (
                  <RefreshCw className="h-3 w-3 animate-spin" />
                ) : (
                  <CloudOff className="h-3 w-3" />
                )}
                {syncStatus === 'synced'
                  ? 'Synced'
                  : syncStatus === 'syncing'
                    ? 'Syncing...'
                    : `Offline${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`}
              </Badge>
            </button>}

            {installPrompt && (
              <Button size="sm" variant="outline" onClick={() => void handleInstallPwa()}>
                <Download className="h-3.5 w-3.5" /> Install App
              </Button>
            )}

          </div>
        </div>}
        <main>
          {activeTab === 'overview' && (
            <OverviewView
              snapshot={snapshot}
              summary={monthlySummary}
              onEditTransaction={openEditTx}
              onOpenCreateTx={openCreateTx}
              onGoToAccounts={() => setActiveTab('accounts')}
            />
          )}
          {activeTab === 'ledger' && (
            <LedgerView
              snapshot={snapshot}
              onEdit={openEditTx}
              onDelete={deleteTransaction}
              onOpenCsvImport={() => setCsvOpen(true)}
            />
          )}
          {activeTab === 'budgets' && (
            <BudgetsView
              snapshot={snapshot}
              summary={monthlySummary}
              onSaveCategory={upsertCategory}
              onDeleteCategory={deleteCategory}
            />
          )}
          {activeTab === 'planning' && (
            <PlanningView
              snapshot={snapshot}
              onSaveGoal={upsertGoal}
              onDeleteGoal={deleteGoal}
              onSaveRule={upsertRecurringRule}
              onDeleteRule={deleteRecurringRule}
              onMaterializeRule={materializeRule}
            />
          )}
          {activeTab === 'accounts' && (
            <AccountsView
              snapshot={snapshot}
              syncStatus={syncStatus}
              pendingCount={pendingCount}
              serverHealth={serverHealth}
              onForceSync={flushSync}
              onSaveAccount={upsertAccount}
              onDeleteAccount={deleteAccount}
              onUpdateSettings={updateSettings}
              onRestoreSnapshot={restoreSnapshot}
              onResetWorkspace={resetWorkspace}
            />
          )}
        </main>
        <footer className="vf-footer" aria-label="VaultFlow information">
          <div>
            <p>© 2026 codesmash77</p>
            {PORTFOLIO_MODE && <p>Your ledger stays in this browser. Export a backup to keep a copy.</p>}
          </div>
          <nav aria-label="Legal and creator">
            <LegalLink page="privacy" />
            <LegalLink page="terms" />
            <a href="https://github.com/codesmash77" aria-label="codesmash77 on GitHub">GitHub</a>
          </nav>
        </footer>
      </div>

      <FloatingDock items={dockItems} />

      <TransactionDialog
        open={txDialogOpen}
        onOpenChange={setTxDialogOpen}
        accounts={snapshot.accounts}
        categories={snapshot.categories}
        currency={snapshot.settings.default_currency}
        editing={editingTx}
        onSave={upsertTransaction}
        onDelete={deleteTransaction}
        onCreateAccount={upsertAccount}
        onCreateCategory={upsertCategory}
      />

      <CsvImportDialog
        open={csvOpen}
        onOpenChange={setCsvOpen}
        accounts={snapshot.accounts}
        categories={snapshot.categories}
        currency={snapshot.settings.default_currency}
        onImport={batchImportTransactions}
        onCreateAccount={upsertAccount}
        onCreateCategory={upsertCategory}
      />
    </div>
  );
}

export default App;
