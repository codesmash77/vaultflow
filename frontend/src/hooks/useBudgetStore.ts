import { EXPECTED_RECURRING_TAG } from '@/lib/expected-recurring';
import { isAccountKind } from '@/types/budget';
import { categoryNameError } from '@/lib/category-name';
import { readSavedLedgerPeriods, writeVaultPreferences, readAutoReloadContext } from '@/lib/preferences';
import { isLedgerPeriod, todayLedgerPeriod, todayLedgerDay, shiftedLedgerMonth } from '@/lib/calendar';
import { assertLedgerBackup } from '@/lib/backup';
import { PORTFOLIO_MODE } from '@/lib/mode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchServerHealth, postSync, type ServerHealth } from '@/lib/api';
import { validateCsvImportCommit, type CsvImportDependencies } from '@/lib/csv';
import { assertWorkspaceCurrencyChange } from '@/lib/summary-currency';
import { planActivatedRule, validActivation, validCivilDate } from '@/lib/recurring-auto';
import { computeMonthlySummary, materializeDueRuleLocally } from '@/lib/analytics';
import {
  completeSync,
  STALE_LEDGER_MESSAGE,
  getClientId,
  initializeLocalSnapshot,
  loadLastSyncedAt,
  loadLocalSnapshot,
  loadOutbox,
  mergeDeltaIntoSnapshot,
  saveSnapshotAndQueue,
} from '@/lib/offline-db';
import { createEmptySnapshot } from '@/lib/seed';
import type {
  Account,
  BudgetSettings,
  Category,
  LedgerSnapshot,
  MonthlySummary,
  RecurringRule,
  SavingsGoal,
  SyncMutation,
  Transaction,
  TransactionDependencies,
} from '@/types/budget';

export type SyncStatus = 'synced' | 'offline' | 'syncing' | 'local';

export function useBudgetStore(periodView: "overview" | "budgets" = "overview") {
  const now = useMemo(() => new Date(), []);
  const [viewPeriods, setViewPeriods] = useState(() => { const periods=readSavedLedgerPeriods(),context=readAutoReloadContext();if(context?.period&&(context.view==='overview'||context.view==='budgets'))return {...periods,[context.view]:context.period};return periods; });
  const changedPeriodRef = useRef(false);
  useEffect(() => {
    if (changedPeriodRef.current) writeVaultPreferences({ periods: viewPeriods });
  }, [viewPeriods]);
  const [snapshot, setSnapshot] = useState<LedgerSnapshot>(() => createEmptySnapshot(now));
  const currentFiscalPeriod = todayLedgerPeriod(new Date(), snapshot.settings.month_start_day);
  const { year: selectedYear, month: selectedMonth } = viewPeriods[periodView] ?? currentFiscalPeriod;
  const snapshotRef = useRef<LedgerSnapshot>(snapshot);
  const durablePortfolioSnapshot = useRef<LedgerSnapshot | null>(null);
  const portfolioWriting = useRef(false);
  const [recurringNotice, setRecurringNotice] = useState<string | null>(null);
  const recurringRunning = useRef(false);
  const [writeIssue, setWriteIssue] = useState<string | null>(null);
  const hasUserMutatedRef = useRef(false);
  const syncRunningRef = useRef(false);
  const syncRequestedRef = useRef(false);
  const workspaceEpochRef = useRef(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    PORTFOLIO_MODE ? 'local' : 'offline'
  );
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const [staleSnapshot, setStaleSnapshot] = useState(false);
  const advisorySequence = useRef(0);
  const advisoryChannel = useRef<BroadcastChannel | null>(null);
  const checkFreshExport = useCallback(async (shown: LedgerSnapshot) => {
    if (!PORTFOLIO_MODE) return true;
    if (!hydrated || loadFailed || portfolioWriting.current) throw new Error('VaultFlow could not verify this backup yet. Try again after the ledger is ready.');
    const expected = durablePortfolioSnapshot.current;
    const actual = await loadLocalSnapshot();
    if (expected !== durablePortfolioSnapshot.current || shown !== snapshotRef.current || portfolioWriting.current) {
      throw new Error('The ledger changed while preparing this export. Try again.');
    }
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      setStaleSnapshot(true);
      throw new Error('Another tab updated the ledger. Reload this tab before exporting a backup.');
    }
    return true;
  }, [hydrated, loadFailed]);

  useEffect(() => {
    if (!PORTFOLIO_MODE || !hydrated || loadFailed) return;
    let active = true;
    const recheck = () => {
      if (document.visibilityState === 'hidden' || portfolioWriting.current) return;
      const ticket = ++advisorySequence.current;
      const expected = durablePortfolioSnapshot.current;
      void loadLocalSnapshot().then(actual => {
        if (active && ticket === advisorySequence.current && expected === durablePortfolioSnapshot.current &&
            !portfolioWriting.current && JSON.stringify(actual) !== JSON.stringify(expected)) setStaleSnapshot(true);
      }).catch(() => { /* advisory failures do not alter the working snapshot */ });
    };
    let channel: BroadcastChannel | null = null;
    try { if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('vaultflow-ledger-committed-v1'); } catch { /* focus still works */ }
    advisoryChannel.current = channel;
    if (channel) channel.onmessage = event => { if (event.data === 'committed') recheck(); };
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    document.addEventListener('visibilitychange', recheck);
    recheck();
    return () => {
      active = false;
      if (advisoryChannel.current === channel) advisoryChannel.current = null;
      channel?.close();
      window.removeEventListener('focus', recheck);
      window.removeEventListener('pageshow', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [hydrated, loadFailed]);

  const applySnapshot = useCallback((next: LedgerSnapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const flushSync = useCallback(async () => {
    if (PORTFOLIO_MODE) return;
    if(snapshotRef.current.recurring_rules.some(r=>r.auto_post_from!==undefined||r.auto_anchor_day!==undefined)||snapshotRef.current.transactions.some(t=>t.tags.includes(EXPECTED_RECURRING_TAG))){setSyncStatus('offline');setWriteIssue('Local automatic schedules are not supported by server sync. Nothing was sent.');return;}
    if (!navigator.onLine) {
      setSyncStatus('offline');
      setServerHealth(null);
      return;
    }
    syncRequestedRef.current = true;
    if (syncRunningRef.current) return;
    syncRunningRef.current = true;
    try {
      while (syncRequestedRef.current && navigator.onLine) {
        syncRequestedRef.current = false;
        const epoch = workspaceEpochRef.current;
        setSyncStatus('syncing');
        await initializeLocalSnapshot(snapshotRef.current);
        if (epoch !== workspaceEpochRef.current) continue;

        const [outbox, clientId, lastSyncedAt, health] = await Promise.all([
          loadOutbox(),
          getClientId(),
          loadLastSyncedAt(),
          fetchServerHealth().catch(() => null),
        ]);
        if (epoch !== workspaceEpochRef.current) continue;
        setPendingCount(outbox.length);
        setServerHealth(health);
        const res = await postSync({
          client_id: clientId,
          last_synced_at: lastSyncedAt,
          mutations: outbox.map((entry) => entry.mutation),
        });
        if (epoch !== workspaceEpochRef.current) continue;
        const completed = await completeSync(
          clientId, outbox.map((entry) => entry.id), res.delta, res.server_time,
        );
        if (!completed || epoch !== workspaceEpochRef.current) continue;
        applySnapshot(mergeDeltaIntoSnapshot(snapshotRef.current, res.delta, res.server_time));
        setPendingCount(completed.pendingCount);
        setSyncStatus('synced');
      }
    } catch {
      setSyncStatus('offline');
      setServerHealth(null);
    } finally {
      syncRunningRef.current = false;
    }
  }, [applySnapshot]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [local, outbox] = await Promise.all([loadLocalSnapshot(), loadOutbox()]);
        if (!active) return;

        if (hasUserMutatedRef.current) {
          setHydrated(true);
          return;
        }
        durablePortfolioSnapshot.current = local;
        applySnapshot(local ?? createEmptySnapshot());
        setPendingCount(outbox.length);
        setHydrated(true);

        if (local && navigator.onLine) {
          void flushSync();
        }
      } catch {
        if (active) {
          setLoadFailed(true);
          setHydrated(true);
        }
      }
    })();

    const onOnline = () => {
      void flushSync();
    };
    const onOffline = () => {
      setSyncStatus('offline');
      setServerHealth(null);
    };

    if (PORTFOLIO_MODE) return () => { active = false; };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [applySnapshot, flushSync]);

  const writePortfolio = useCallback(async (next: LedgerSnapshot, replace = false) => {
    if (portfolioWriting.current) throw new Error('A VaultFlow save is in progress. Try again shortly.');
    portfolioWriting.current = true;
    try {
      await saveSnapshotAndQueue(next, [], replace, durablePortfolioSnapshot.current);
      ++advisorySequence.current;
      durablePortfolioSnapshot.current = next;
      try { advisoryChannel.current?.postMessage('committed'); } catch { /* confirmation is already durable */ }
      applySnapshot(next);
      setPendingCount(0);
      setWriteIssue(null);
    } catch (error) {
      if (error instanceof Error && error.message === STALE_LEDGER_MESSAGE) setStaleSnapshot(true);
      setWriteIssue(error instanceof Error ? error.message : 'VaultFlow could not save to this browser.');
      throw error;
    } finally {
      portfolioWriting.current = false;
    }
  }, [applySnapshot]);

  const commitMutations = useCallback(
    async (mutations: SyncMutation[], nextSnapshot: LedgerSnapshot) => {
      hasUserMutatedRef.current = true;
      if (PORTFOLIO_MODE) return writePortfolio(nextSnapshot);
      const previous = snapshotRef.current;
      applySnapshot(nextSnapshot);
      let pending: number;
      try {
        pending = await saveSnapshotAndQueue(nextSnapshot, PORTFOLIO_MODE ? [] : mutations);
      } catch (error) {
        if (snapshotRef.current === nextSnapshot) applySnapshot(previous);
        throw error;
      }
      setPendingCount(pending);
      if (PORTFOLIO_MODE) return;
    if(snapshotRef.current.recurring_rules.some(r=>r.auto_post_from!==undefined||r.auto_anchor_day!==undefined)||snapshotRef.current.transactions.some(t=>t.tags.includes(EXPECTED_RECURRING_TAG))){setSyncStatus('offline');setWriteIssue('Local automatic schedules are not supported by server sync. Nothing was sent.');return;}
      if (navigator.onLine) {
        void flushSync();
      } else {
        setSyncStatus('offline');
      }
    },
    [applySnapshot, flushSync, writePortfolio]
  );

  const commitMutation = useCallback(
    (mutation: SyncMutation, nextSnapshot: LedgerSnapshot) =>
      commitMutations([mutation], nextSnapshot),
    [commitMutations]
  );

  const upsertTransaction = useCallback(
    async (tx: Transaction, dependencies: TransactionDependencies = {}) => {
      if(!PORTFOLIO_MODE && tx.tags.includes(EXPECTED_RECURRING_TAG))throw new Error('Expected scheduled entries require the local portfolio ledger.');
      const base = snapshotRef.current;
      const existing = base.transactions.find((item) => item.id === tx.id);
      if(existing?.tags.includes(EXPECTED_RECURRING_TAG)){
        if(!PORTFOLIO_MODE)throw new Error('Expected scheduled entries require the local portfolio ledger.');
        // Keep the durable occurrence identity/denomination even if an editor
        // omitted tags. The user may adjust amount or merchant and explicitly
        // clear, but a different event must be separately logged/reviewed.
        if(tx.occurred_on!==existing.occurred_on||tx.account_id!==existing.account_id||
          tx.category_id!==existing.category_id||tx.kind!==existing.kind)
          throw new Error('A scheduled occurrence date, account, category and kind are fixed. Delete or skip it and log the separate transaction instead.');
        tx={...tx,tags:[...new Set([...tx.tags,EXPECTED_RECURRING_TAG,'recurring'])]};
      }
      if (dependencies.account && !isAccountKind(dependencies.account.kind)) throw new Error('Choose a supported account type.');
      const accounts = dependencies.account ? [...base.accounts, dependencies.account] : base.accounts;
      if (dependencies.category) {
        const created = dependencies.category;
        if (base.categories.some(c => c.id === created.id) || created.deleted_at || tx.kind === 'Transfer' || created.id !== tx.category_id || created.kind !== tx.kind) {
          throw new Error('The new category no longer matches this transaction.');
        }
        const issue = categoryNameError(created.name, created.kind, base.categories);
        if (issue) throw new Error(issue);
      }
      const categories = dependencies.category ? [...base.categories, dependencies.category] : base.categories;
      const source = accounts.find((item) => item.id === tx.account_id && !item.deleted_at);
      const destination = accounts.find((item) => item.id === tx.transfer_account_id && !item.deleted_at);
      const category = categories.find((item) => item.id === tx.category_id && !item.deleted_at);
      if (!tx.deleted_at) {
        if (!source || (source.archived && existing?.account_id !== source.id)) {
          throw new Error('Choose an active account.');
        }
        if (tx.kind === 'Transfer') {
          if (!destination || destination.id === source.id ||
              (destination.archived && existing?.transfer_account_id !== destination.id)) {
            throw new Error('Choose two distinct accounts for a transfer.');
          }
          if (source.currency !== destination.currency) {
            throw new Error('Transfers between different currencies are not supported.');
          }
        } else if (!category || category.kind !== tx.kind) {
          throw new Error('Choose a category matching the transaction type.');
        }
      }
      const nextTransactions = existing
        ? base.transactions.map((item) => (item.id === tx.id ? tx : item))
        : [tx, ...base.transactions];
      const mutations: SyncMutation[] = [];
      if (dependencies.account) mutations.push({ entity: 'UpsertAccount', payload: dependencies.account });
      if (dependencies.category) mutations.push({ entity: 'UpsertCategory', payload: dependencies.category });
      mutations.push({ entity: 'UpsertTransaction', payload: tx });
      await commitMutations(mutations, { ...base, accounts, categories, transactions: nextTransactions });
    },
    [commitMutations]
  );

  const batchImportTransactions = useCallback(
    async (imported: Transaction[], dependencies: CsvImportDependencies) => {
      if (imported.length === 0) return;
      if(!PORTFOLIO_MODE && imported.some(t=>t.tags.includes(EXPECTED_RECURRING_TAG)))throw new Error('Expected scheduled entries require the local portfolio ledger.');
      const base = snapshotRef.current;
      const nextSnapshot = validateCsvImportCommit(base, imported, dependencies);
      const mutations: SyncMutation[] = [
        ...dependencies.accounts.map(account=>({entity:'UpsertAccount' as const,payload:account})),
        ...dependencies.categories.map(category=>({entity:'UpsertCategory' as const,payload:category})),
        ...imported.map(tx=>({entity:'UpsertTransaction' as const,payload:tx})),
      ];
      await commitMutations(mutations,nextSnapshot);
    },
    [commitMutations]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      const target = snapshotRef.current.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertTransaction({ ...target, deleted_at: nowIso, updated_at: nowIso });
    },
    [upsertTransaction]
  );

  const upsertCategory = useCallback(
    async (category: Category) => {
      const base = snapshotRef.current;
      const previous = base.categories.find(c => c.id === category.id);
      const exists = Boolean(previous);
      if (!category.deleted_at && (!previous || previous.deleted_at || previous.name !== category.name || previous.kind !== category.kind)) {
        const issue = categoryNameError(category.name, category.kind, base.categories, category.id);
        if (issue) throw new Error(issue);
      }
      const nextCategories = exists
        ? base.categories.map((c) => (c.id === category.id ? category : c))
        : [...base.categories, category];
      await commitMutation(
        { entity: 'UpsertCategory', payload: category },
        { ...base, categories: nextCategories }
      );
    },
    [commitMutation]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      const target = snapshotRef.current.categories.find((c) => c.id === categoryId);
      if (!target) return;
      const base = snapshotRef.current;
      if (base.transactions.some((tx) => !tx.deleted_at && tx.kind !== 'Transfer' && tx.category_id === categoryId) ||
          base.recurring_rules.some((rule) => !rule.deleted_at && rule.category_id === categoryId)) {
        throw new Error('Move or remove linked transactions and schedules before deleting this category.');
      }
      const nowIso = new Date().toISOString();
      await upsertCategory({ ...target, deleted_at: nowIso, updated_at: nowIso });
    },
    [upsertCategory]
  );

  const upsertAccount = useCallback(
    async (account: Account) => {
      if (!isAccountKind(account.kind)) throw new Error('Choose a supported account type.');
      const base = snapshotRef.current;
      const existing = base.accounts.find((a) => a.id === account.id);
      const hasHistory = base.transactions.some((tx) => !tx.deleted_at &&
        (tx.account_id === account.id || tx.transfer_account_id === account.id));
      const hasSchedule = base.recurring_rules.some((rule) => !rule.deleted_at && rule.account_id === account.id);
      if ((account.archived || account.deleted_at) && hasSchedule) {
        throw new Error('Move or delete the linked schedules before archiving or deleting this account.');
      }
      if (account.deleted_at && hasHistory) throw new Error('This account has transaction history. Archive it instead.');
      if (existing && existing.currency !== account.currency && (hasHistory || hasSchedule)) {
        throw new Error('An account currency cannot change while transactions or schedules reference it.');
      }
      const nextAccounts = existing
        ? base.accounts.map((a) => (a.id === account.id ? account : a))
        : [...base.accounts, account];
      await commitMutation(
        { entity: 'UpsertAccount', payload: account },
        { ...base, accounts: nextAccounts }
      );
    },
    [commitMutation]
  );

  const deleteAccount = useCallback(
    async (accountId: string) => {
      const target = snapshotRef.current.accounts.find((a) => a.id === accountId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertAccount({ ...target, deleted_at: nowIso, updated_at: nowIso });
    },
    [upsertAccount]
  );

  const upsertGoal = useCallback(
    async (goal: SavingsGoal) => {
      const base = snapshotRef.current;
      const exists = base.goals.some((g) => g.id === goal.id);
      const nextGoals = exists
        ? base.goals.map((g) => (g.id === goal.id ? goal : g))
        : [...base.goals, goal];
      await commitMutation(
        { entity: 'UpsertGoal', payload: goal },
        { ...base, goals: nextGoals }
      );
    },
    [commitMutation]
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      const target = snapshotRef.current.goals.find((g) => g.id === goalId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertGoal({ ...target, deleted_at: nowIso, updated_at: nowIso });
    },
    [upsertGoal]
  );

  const upsertRecurringRule = useCallback(
    async (rule: RecurringRule, expected?: RecurringRule) => {
      const base = snapshotRef.current;
      const old = base.recurring_rules.find(r=>r.id===rule.id);
      if (expected && JSON.stringify(old)!==JSON.stringify(expected)) throw new Error('This schedule changed. Reopen it before saving.');
      if (!rule.deleted_at && (rule.auto_post_from !== undefined || rule.auto_anchor_day !== undefined)) {
        if (!PORTFOLIO_MODE || !validActivation(rule) || !validCivilDate(rule.next_run_on) || rule.next_run_on < rule.auto_post_from!)
          throw new Error('Review the automatic schedule start date.');
        if (old && (rule.next_run_on<old.next_run_on || (validActivation(old)&&rule.auto_post_from!==old.auto_post_from)))
          throw new Error('A posted schedule cannot be rewound. Choose a date on or after its current next due date.');
        if ((!old || !validActivation(old) || !old.auto_post || !old.active) && rule.active && rule.auto_post && rule.next_run_on<todayLedgerDay())
          throw new Error('Choose today or a future next date before enabling automatic posting. Review overdue entries manually first.');
        if ((!old || !validActivation(old)) && rule.auto_post_from!<todayLedgerDay())
          throw new Error('Automatic posting starts today or later.');
        if (old && validActivation(old) && rule.active && rule.auto_post && rule.next_run_on<todayLedgerDay() &&
            (old.amount_cents!==rule.amount_cents || old.account_id!==rule.account_id || old.category_id!==rule.category_id ||
             old.kind!==rule.kind || old.cadence!==rule.cadence || old.template_merchant!==rule.template_merchant))
          throw new Error('Review due entries before changing their terms, or set a future next date to skip the old occurrences.');
      }
      if (!rule.deleted_at) {
        if (rule.kind === 'Transfer') throw new Error('Recurring transfers are not supported.');
        if (!base.accounts.some((a) => a.id === rule.account_id && !a.deleted_at && !a.archived) ||
            !base.categories.some((c) => c.id === rule.category_id && !c.deleted_at && c.kind === rule.kind)) {
          throw new Error('Select an active account and a matching category.');
        }
      }
      const exists = base.recurring_rules.some((r) => r.id === rule.id);
      const nextRules = exists
        ? base.recurring_rules.map((r) => (r.id === rule.id ? rule : r))
        : [...base.recurring_rules, rule];
      await commitMutation(
        { entity: 'UpsertRecurringRule', payload: rule },
        { ...base, recurring_rules: nextRules }
      );
    },
    [commitMutation]
  );

  const deleteRecurringRule = useCallback(
    async (ruleId: string) => {
      const target = snapshotRef.current.recurring_rules.find((r) => r.id === ruleId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      await upsertRecurringRule({ ...target, deleted_at: nowIso, updated_at: nowIso });
    },
    [upsertRecurringRule]
  );

  const materializeRule = useCallback(
    async (ruleId: string) => {
      const base = snapshotRef.current;
      const target = base.recurring_rules.find((r) => r.id === ruleId);
      if (!target || target.kind === 'Transfer') return 0;
      if (!base.accounts.some((a) => a.id === target.account_id && !a.deleted_at && !a.archived) ||
          !base.categories.some((c) => c.id === target.category_id && !c.deleted_at && c.kind === target.kind)) {
        throw new Error('Update the recurring schedule to an active account and matching category first.');
      }
      const nowIso = new Date().toISOString();
      const todayIso = todayLedgerDay();
      let updatedRule: RecurringRule, generated: Transaction[];
      if (validActivation(target)) {
        if(!PORTFOLIO_MODE) throw new Error('Activated recurring schedules are available only in the local portfolio ledger.');
        const plan = await planActivatedRule(base,target,todayIso,nowIso,false);
        if (!plan.advanced) return 0;
        updatedRule=plan.rule; generated=plan.generated;
        if (snapshotRef.current!==base || portfolioWriting.current) throw new Error('The ledger changed while preparing entries. Try again.');
      } else {
        if(target.auto_post_from!==undefined||target.auto_anchor_day!==undefined)throw new Error('Review invalid activation metadata first.');
        ({updatedRule,generated}=materializeDueRuleLocally(target,todayIso,nowIso));
        if (!generated.length) return 0;
      }

      const nextSnapshot: LedgerSnapshot = {
        ...base,
        recurring_rules: base.recurring_rules.map((r) =>
          r.id === ruleId ? updatedRule : r
        ),
        transactions: [...generated, ...base.transactions],
      };
      await commitMutations([
        { entity: 'UpsertRecurringRule', payload: updatedRule },
        ...generated.map((tx): SyncMutation => ({ entity: 'UpsertTransaction', payload: tx })),
      ], nextSnapshot);
      return generated.length;
    },
    [commitMutations]
  );

  useEffect(() => {
    if (!PORTFOLIO_MODE || !hydrated || loadFailed || staleSnapshot) return;
    let alive=true;
    const hidden=()=>document.visibilityState==='hidden';
    const scan=async()=>{
      if(!alive||recurringRunning.current||portfolioWriting.current||hidden()||
        document.querySelector('[role="dialog"],dialog[open]')) return;
      const base=snapshotRef.current;
      const today=todayLedgerDay(), now=new Date().toISOString();
      let next=base, added=0,advanced=0,held=0;
      recurringRunning.current=true;
      try {
        for (const rule of base.recurring_rules) {
          if(!rule.active||rule.deleted_at||!rule.auto_post||rule.next_run_on>today)continue;
          if(!validActivation(rule)){held++;continue;}
          try {
            const plan=await planActivatedRule(next,rule,today,now,true);
            if(plan.advanced){
              if(advanced+plan.advanced>60){held++;continue;}
              next={...next,transactions:[...plan.generated,...next.transactions],recurring_rules:next.recurring_rules.map(r=>r.id===rule.id?plan.rule:r)};
              added+=plan.generated.length;advanced+=plan.advanced;
            }
          }catch{held++;}
        }
        if(!alive||snapshotRef.current!==base||portfolioWriting.current||hidden()||document.querySelector('[role="dialog"],dialog[open]'))return;
        if(advanced)await writePortfolio(next);
        if(!alive)return;
        if(advanced||held)setRecurringNotice([added?added+' scheduled pending ledger entr'+(added===1?'y':'ies')+' added.':advanced?'Scheduled occurrences already recorded; next dates advanced.':'',held?held+' schedule(s) need review in Goals & Bills.':''].filter(Boolean).join(' '));
      }catch{if(alive)setRecurringNotice('Automatic posting was not saved. Review the ledger or retry when ready.');}
      finally{recurringRunning.current=false;}
    };
    const check=()=>{void scan();};
    const timer=window.setInterval(check,30000);
    window.addEventListener('focus',check);window.addEventListener('pageshow',check);document.addEventListener('visibilitychange',check);
    check();
    return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',check);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check);};
  },[hydrated,loadFailed,staleSnapshot,snapshot,writePortfolio]);

  const updateSettings = useCallback(
    async (settings: BudgetSettings) => {
      const base = snapshotRef.current;
      assertWorkspaceCurrencyChange(base, settings.default_currency);
      await commitMutation(
        { entity: 'UpdateSettings', payload: settings },
        { ...base, settings }
      );
    },
    [commitMutation]
  );

  const restoreSnapshot = useCallback(
    async (imported: LedgerSnapshot) => {
      assertLedgerBackup(imported);
      if(!PORTFOLIO_MODE && (imported.recurring_rules.some(r=>r.auto_post_from!==undefined||r.auto_anchor_day!==undefined)||imported.transactions.some(t=>t.tags.includes(EXPECTED_RECURRING_TAG))))throw new Error('This backup contains local automatic schedules. Restore it only in the local portfolio ledger.');
      hasUserMutatedRef.current = true;
      workspaceEpochRef.current += 1;
      syncRequestedRef.current = false;

      const mutations: SyncMutation[] = [
        ...imported.accounts.map((a): SyncMutation => ({ entity: 'UpsertAccount', payload: a })),
        ...imported.categories.map((c): SyncMutation => ({ entity: 'UpsertCategory', payload: c })),
        ...imported.transactions.map(
          (t): SyncMutation => ({ entity: 'UpsertTransaction', payload: t })
        ),
        ...imported.recurring_rules.map(
          (r): SyncMutation => ({ entity: 'UpsertRecurringRule', payload: r })
        ),
        ...imported.goals.map((g): SyncMutation => ({ entity: 'UpsertGoal', payload: g })),
        { entity: 'UpdateSettings', payload: imported.settings },
      ];
      if (PORTFOLIO_MODE) return writePortfolio(imported, true);
      const pending = await saveSnapshotAndQueue(imported, mutations, true);
      applySnapshot(imported);
      setPendingCount(pending);
      if (navigator.onLine) void flushSync();
    },
    [applySnapshot, flushSync, writePortfolio]
  );

  const resetWorkspace = useCallback(async () => {
    hasUserMutatedRef.current = true;
    workspaceEpochRef.current += 1;
    syncRequestedRef.current = false;
    const empty = createEmptySnapshot();
    if (PORTFOLIO_MODE) return writePortfolio(empty, true);
    await saveSnapshotAndQueue(empty, [], true);
    applySnapshot(empty);
    setPendingCount(0);
    setSyncStatus(PORTFOLIO_MODE ? 'local' : 'offline');
  }, [applySnapshot, writePortfolio]);

  const selectMonth = useCallback((year: number, month: number) => {
    if (!isLedgerPeriod(year, month)) return;
    changedPeriodRef.current = true;
    setViewPeriods((views) => ({ ...views, [periodView]: { year, month } }));
  }, [periodView]);

  const stepMonth = useCallback((delta: -1 | 1) => {
    changedPeriodRef.current = true;
    setViewPeriods((views) => {
      const previous = views[periodView] ?? todayLedgerPeriod(new Date(), snapshot.settings.month_start_day);
      const next = shiftedLedgerMonth(previous.year, previous.month, delta);
      return isLedgerPeriod(next.year, next.month) ? { ...views, [periodView]: next } : views;
    });
  }, [periodView, snapshot.settings.month_start_day]);

  const todayIso = todayLedgerDay();
  const monthlySummary: MonthlySummary = useMemo(
    () => computeMonthlySummary(snapshot, selectedYear, selectedMonth, todayIso),
    [snapshot, selectedYear, selectedMonth, todayIso]
  );

  return {
    snapshot,
    writeIssue,
    recurringNotice,
    staleSnapshot,
    checkFreshExport,
    monthlySummary,
    selectedYear,
    selectedMonth,
    stepMonth,
    selectMonth,
    syncStatus,
    pendingCount,
    serverHealth,
    hydrated,
    loadFailed,
    flushSync: () => flushSync(),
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
  };
}
