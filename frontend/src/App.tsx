import { isUnconfirmedExpected } from '@/lib/expected-recurring';
import { readVaultPreferences, writeVaultPreferences, readAutoReloadContext, clearAutoReloadContext, type VaultView } from '@/lib/preferences';
import { FloatingScrollTools, canLeaveView } from '@/components/dashboard/FloatingScrollTools';
import { LedgerColophon } from '@/components/dashboard/LedgerColophon';
import { UpdateCenter } from '@/components/dashboard/UpdateCenter';
import { hasDismissedVaultGuide, markVaultGuideSeen, VaultGuideDialog, VaultGuideNudge } from '@/components/dashboard/VaultGuide';
import { AppearanceMenu } from '@/components/aceternity/AppearanceMenu';
import { MonthNavigator } from '@/components/dashboard/MonthNavigator';
import { PORTFOLIO_MODE } from '@/lib/mode';
import { WoodlandBackdrop, WoodlandGlimmers, WoodlandMark } from '@/components/aceternity/Woodland';
import './woodland.css';
import './vault-theme.css';
import './precision-ledger.css';
import './highland-reserve.css';
import { useVaultTheme } from '@/hooks/useVaultTheme';
import { useAmbientMotion } from '@/hooks/useAmbientMotion';
import { useWoodlandAudio } from '@/hooks/useWoodlandAudio';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CloudOff,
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
import { OverviewView } from '@/components/views/OverviewView';
import { useBudgetStore } from '@/hooks/useBudgetStore';
import type { Transaction } from '@/types/budget';

// Secondary views are loaded only when selected; the worker still precaches every
// versioned chunk, so installed/offline users retain access to all views.
const AccountsView = lazy(() => import('@/components/views/AccountsView').then(m => ({default:m.AccountsView})));
const BudgetsView = lazy(() => import('@/components/views/BudgetsView').then(m => ({default:m.BudgetsView})));
const LedgerView = lazy(() => import('@/components/views/LedgerView').then(m => ({default:m.LedgerView})));
const PlanningView = lazy(() => import('@/components/views/PlanningView').then(m => ({default:m.PlanningView})));

class ViewLoadBoundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError() {return {failed:true};}
  render() {
    if(!this.state.failed) return this.props.children;
    return <div className="vf-boot-panel"><p role="alert">This view couldn’t finish loading. Your saved ledger has not been changed. Try another tab or reload when connected.</p></div>;
  }
}

export function App({ updateWaiting = false }: { updateWaiting?: boolean } = {}) {
  const [activeTab, chooseActiveTab] = useState<VaultView>(() => readAutoReloadContext()?.view??readVaultPreferences().view);
  useEffect(()=>{clearAutoReloadContext();},[]);
  const [returnOverview, setReturnOverview] = useState(false);
  const overviewScroll = useRef(0);
  const setActiveTab = (view: VaultView) => {
    if(view===activeTab){setReturnOverview(false);return;}
    setReturnOverview(false); chooseActiveTab(view); writeVaultPreferences({ view });
    if(window.scrollY!==0)window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const openAccountsFromOverview = () => {
    overviewScroll.current=window.scrollY; setActiveTab('accounts'); setReturnOverview(true);
  };
  const returnToOverview = () => {
    if(!returnOverview||activeTab!=='accounts'||!canLeaveView())return;
    setActiveTab('overview'); requestAnimationFrame(()=>{window.scrollTo({top:overviewScroll.current,behavior:'instant'});document.querySelector<HTMLButtonElement>('.vf-brand-home')?.focus({preventScroll:true});});
  };
  const periodView = activeTab === 'overview' || activeTab === 'budgets' ? activeTab : null;
  const {
    snapshot,
    writeIssue,
    recurringNotice,
    staleSnapshot,
    checkFreshExport,
    hydrated,
    loadFailed,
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

  const ambient = useAmbientMotion(true);
  const audio = useWoodlandAudio();
  const { theme, chooseTheme } = useVaultTheme();
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideSeen, setGuideSeen] = useState(hasDismissedVaultGuide);
  const helpRef = useRef<HTMLButtonElement>(null);
  const guideFromNudge = useRef(false);
  const ledgerReady = hydrated && !loadFailed;
  const verifyLedgerForUpdate=async()=>{
    if(!ledgerReady||staleSnapshot||writeIssue||pendingCount>0||syncStatus==='syncing')throw new Error('Resolve current ledger or save issues before updating.');
    if(txDialogOpen||csvOpen||guideOpen||document.querySelector('[role="dialog"][data-state="open"]'))throw new Error('Finish or close the open form before updating.');
    await checkFreshExport(snapshot);
  };

  function dismissGuideHint() {
    setGuideSeen(true);
    markVaultGuideSeen();
  }
  function focusLogButton() {
    document.querySelector<HTMLButtonElement>('.vf-main-header button:not([disabled])')?.focus({ preventScroll: true });
  }
  function openGuide(fromNudge = false) {
    guideFromNudge.current = fromNudge;
    dismissGuideHint();
    setGuideOpen(true);
  }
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
    if (!ledgerReady) return;
    setEditingTx(null);
    setTxDialogOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxDialogOpen(true);
  };

  return (
    <div className="vf-shell" data-still={ambient.still} data-motion={ambient.motion}><WoodlandBackdrop /><WoodlandGlimmers />

      <div className="vf-workspace mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 lg:px-8">
        <header className="vf-masthead vf-main-header">
          <h1 className="vf-brand-heading"><button type="button" className="vf-brand vf-brand-home" aria-label="VaultFlow home: overview" onClick={() => setActiveTab('overview')}>
            <WoodlandMark />
            <span className="vf-wordmark">VaultFlow</span>
          </button></h1>
          <div className="vf-primary-actions">
            <HoverBorderGradient onClick={openCreateTx} disabled={!ledgerReady} containerClassName="min-h-11 shrink-0" className="vf-primary-log-label">
              <Plus className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="vf-primary-log-full">Log Transaction</span>
              <span className="vf-primary-log-short">Log</span>
            </HoverBorderGradient>
            <AppearanceMenu theme={theme} chooseTheme={chooseTheme} audio={audio} />
          </div>
        </header>
        {staleSnapshot && <div className="vf-stale-panel"><p role="alert">Another tab updated this ledger. Your current view and edits have not been replaced.</p><button type="button" onClick={() => { if (window.confirm("Reload this tab and discard any unsaved form changes? Saved ledger changes are kept.")) window.location.reload(); }}>Reload ledger</button></div>}
        {writeIssue && <p role="alert" className="vf-footer">{writeIssue}</p>}
        {recurringNotice && <p role="status" className="text-xs text-zinc-400">{recurringNotice}</p>}
        {snapshot.transactions.some(t=>!t.deleted_at&&isUnconfirmedExpected(t)) && <p className="text-xs text-zinc-400">Scheduled expected entries are excluded from actual balances and spending until explicitly cleared. Review them in the ledger.</p> }
        <div className="vf-command-row"><div className="vf-update-strip"><UpdateCenter triggerClass="vf-update-trigger" availableHint={updateWaiting} getReloadContext={()=>({view:activeTab,...(periodView?{period:{year:selectedYear,month:selectedMonth}}:{})})} beforeReload={verifyLedgerForUpdate} beforeAutoReload={async()=>{
          if(!canLeaveView()||document.querySelector('dialog[open],[role="menu"][data-state="open"],[role="listbox"][data-state="open"],[aria-haspopup][aria-expanded="true"]'))throw new Error('The update will finish after the current form is closed or saved.');
          await verifyLedgerForUpdate();
          if(!canLeaveView()||document.querySelector('dialog[open],[role="menu"][data-state="open"],[role="listbox"][data-state="open"],[aria-haspopup][aria-expanded="true"]'))throw new Error('The update will finish after the current form is closed or saved.');
        }} /></div>
        {(periodView || !PORTFOLIO_MODE) && <div className="vf-period-toolbar" role="group" aria-label={periodView ? "Ledger period" : "Ledger utilities"}>
          {periodView && <MonthNavigator key={periodView} year={selectedYear} month={selectedMonth} startDay={snapshot.settings.month_start_day} onStep={stepMonth} onSelect={selectMonth} />}
          <div className="flex items-center gap-2">
            {!PORTFOLIO_MODE && <button
              type="button"
              onClick={() => void flushSync()}
              disabled={!ledgerReady}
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


          </div>
        </div>}
        </div>
        <main aria-busy={!hydrated} data-vf-view={activeTab}>
          {!hydrated && <div className="vf-boot-panel"><p role="status">Opening your ledger…</p></div>}
          {loadFailed && <div className="vf-boot-panel"><p role="alert">VaultFlow couldn’t read your saved ledger. Refresh to try again. Nothing has been changed.</p></div>}
          {ledgerReady && <ViewLoadBoundary key={activeTab}><Suspense fallback={<div className="vf-boot-panel"><p role="status">Opening view…</p></div>}>
          {activeTab === 'overview' && (
            <OverviewView
              snapshot={snapshot}
              summary={monthlySummary}
              onEditTransaction={openEditTx}
              onOpenCreateTx={openCreateTx}
              onGoToAccounts={openAccountsFromOverview}
              guideHint={!guideSeen && <VaultGuideNudge onOpen={() => openGuide(true)} onSkip={() => {
                dismissGuideHint();
                focusLogButton();
              }} />}
            />
          )}
          {activeTab === 'ledger' && (
            <LedgerView
              snapshot={snapshot}
              onEdit={openEditTx}
              onDelete={deleteTransaction}
              onOpenCsvImport={() => setCsvOpen(true)}
              onCheckExport={checkFreshExport}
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
              onCheckExport={checkFreshExport}
            />
          )}
          </Suspense></ViewLoadBoundary>}
        </main>
        <LedgerColophon localOnly={PORTFOLIO_MODE} onHelp={() => openGuide()} helpRef={helpRef} />
        <VaultGuideDialog open={guideOpen} setOpen={setGuideOpen} restoreFocus={() => {
          if (guideFromNudge.current) focusLogButton();
          else helpRef.current?.focus({ preventScroll: true });
        }} />
      </div>

      <FloatingDock items={dockItems} />
      <FloatingScrollTools back={returnOverview&&activeTab==='accounts' ? returnToOverview : undefined} reduced={ambient.still} />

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
        snapshot={snapshot}
        onImport={batchImportTransactions}
      />
    </div>
  );
}

export default App;
