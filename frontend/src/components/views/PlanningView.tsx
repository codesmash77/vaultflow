import { ConfirmRecordAction, type RecordAction } from '@/components/ui/confirm-record-action';
import React, { useState } from 'react';
import { ProgressBar } from '@/components/charts/SimpleVisuals';
import { CalendarClock, Pencil, Play, Plus, Target, Trash2 } from 'lucide-react';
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
import { Switch } from '@/components/ui/controls';
import { PORTFOLIO_MODE } from '@/lib/mode';
import { todayLedgerDay } from '@/lib/calendar';
import { validActivation, validCivilDate } from '@/lib/recurring-auto';
import { computeGoalProjection, goalHasInvalidAmounts } from '@/lib/analytics';
import { AMOUNT_INPUT_HELP, centsToInputString, formatCents, parseMoneyToCents } from '@/lib/money';
import type {
  LedgerSnapshot,
  RecurrenceCadence,
  RecurringRule,
  SavingsGoal,
  TransactionKind,
} from '@/types/budget';

interface PlanningViewProps {
  snapshot: LedgerSnapshot;
  onSaveGoal: (goal: SavingsGoal) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onSaveRule: (rule: RecurringRule, expected?: RecurringRule) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onMaterializeRule: (ruleId: string) => Promise<number>;
}

export function PlanningView({
  snapshot,
  onSaveGoal,
  onDeleteGoal,
  onSaveRule,
  onDeleteRule,
  onMaterializeRule,
}: PlanningViewProps) {
  const currency = snapshot.settings.default_currency;
  const activeAccounts = snapshot.accounts.filter((a) => !a.deleted_at && !a.archived);
  const activeCategories = snapshot.categories.filter((c) => !c.deleted_at);
  const activeGoals = snapshot.goals.filter((g) => !g.deleted_at);
  const activeRules = snapshot.recurring_rules.filter((r) => !r.deleted_at);

  const [remove, setRemove] = useState<RecordAction | null>(null);
  const [planningError, setPlanningError] = useState('');
  const [contributingGoal, setContributingGoal] = useState<SavingsGoal | null>(null);
  const [deltaAmount, setDeltaAmount] = useState('100.00');

  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('1000.00');
  const [goalSaved, setGoalSaved] = useState('0.00');
  const [goalMonthly, setGoalMonthly] = useState('150.00');
  const [goalTargetDate, setGoalTargetDate] = useState('');

  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [ruleMerchant, setRuleMerchant] = useState('');
  const [ruleKind, setRuleKind] = useState<TransactionKind>('Expense');
  const [ruleAmount, setRuleAmount] = useState('75.00');
  const [ruleCadence, setRuleCadence] = useState<RecurrenceCadence>('Monthly');
  const [ruleAccountId, setRuleAccountId] = useState('');
  const [ruleCategoryId, setRuleCategoryId] = useState('');
  const [ruleNextRun, setRuleNextRun] = useState(todayLedgerDay);
  const [ruleAuto, setRuleAuto] = useState(PORTFOLIO_MODE);

  const openCreateGoal = () => {
    setEditingGoal(null);
    setPlanningError('');
    setGoalName('');
    setGoalTarget('1000.00');
    setGoalSaved('0.00');
    setGoalMonthly('150.00');
    setGoalTargetDate('');
    setGoalDialogOpen(true);
  };

  const openEditGoal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setPlanningError(goalHasInvalidAmounts(goal) ? 'Invalid legacy amounts need explicit replacement, not a blank field. Nothing has been changed.' : '');
    setGoalName(goal.name);
    setGoalTarget(centsToInputString(goal.target_cents));
    setGoalSaved(centsToInputString(goal.saved_cents));
    setGoalMonthly(centsToInputString(goal.monthly_contribution_cents));
    setGoalTargetDate(goal.target_date ?? '');
    setGoalDialogOpen(true);
  };

  const openCreateRule = () => {
    setEditingRule(null);
    setRuleMerchant('');
    setRuleKind('Expense');
    setRuleAmount('75.00');
    setRuleCadence('Monthly');
    setRuleAccountId(activeAccounts[0]?.id ?? '');
    setRuleCategoryId(activeCategories.find((c) => c.kind === 'Expense')?.id ?? '');
    setRuleNextRun(todayLedgerDay());
    setRuleAuto(PORTFOLIO_MODE);
    setRuleDialogOpen(true);
  };

  const openEditRule = (rule: RecurringRule) => {
    setEditingRule(rule);
    setRuleMerchant(rule.template_merchant);
    setPlanningError('');
    setRuleKind(rule.kind === 'Transfer' ? 'Expense' : rule.kind);
    setRuleAmount(centsToInputString(rule.amount_cents));
    setRuleCadence(rule.cadence);
    setRuleAccountId(rule.account_id);
    setRuleCategoryId(rule.category_id);
    setRuleNextRun(rule.next_run_on);
    setRuleAuto(PORTFOLIO_MODE && rule.auto_post && validActivation(rule));
    setRuleDialogOpen(true);
  };

  const handleContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributingGoal || goalHasInvalidAmounts(contributingGoal)) return;
    const cents = parseMoneyToCents(deltaAmount);
    if (cents === null || cents <= 0 || !Number.isSafeInteger(contributingGoal.saved_cents + cents)) {
      setPlanningError(`Enter a positive contribution that keeps the saved goal amount within the exact supported cent range. Nothing was saved. ${AMOUNT_INPUT_HELP}`); return;
    }
    setPlanningError('');
    await onSaveGoal({
      ...contributingGoal,
      saved_cents: contributingGoal.saved_cents + cents,
      updated_at: new Date().toISOString(),
    });
    setContributingGoal(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCents = parseMoneyToCents(goalTarget);
    const savedCents = goalSaved.trim() ? parseMoneyToCents(goalSaved) : editingGoal && (!Number.isSafeInteger(editingGoal.saved_cents)||editingGoal.saved_cents<0) ? null : 0;
    const monthlyCents = goalMonthly.trim() ? parseMoneyToCents(goalMonthly) : editingGoal && (!Number.isSafeInteger(editingGoal.monthly_contribution_cents)||editingGoal.monthly_contribution_cents<0) ? null : 0;
    if (!goalName.trim() || targetCents === null || targetCents <= 0 || savedCents === null || monthlyCents === null || savedCents < 0 || monthlyCents < 0) {
      setPlanningError(`Enter a target and nonnegative amounts within the exact supported cent range. Invalid legacy amounts need explicit replacement, not a blank field. Nothing was saved. ${AMOUNT_INPUT_HELP}`); return;
    }
    setPlanningError('');
    const now = new Date().toISOString();
    await onSaveGoal({
      id: editingGoal?.id ?? crypto.randomUUID(),
      name: goalName.trim(),
      target_cents: targetCents,
      saved_cents: savedCents,
      monthly_contribution_cents: monthlyCents,
      target_date: goalTargetDate || null,
      color: editingGoal?.color ?? 'emerald',
      created_at: editingGoal?.created_at ?? now,
      updated_at: now,
      deleted_at: null,
    });
    setGoalDialogOpen(false);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = parseMoneyToCents(ruleAmount);
    const accountId = ruleAccountId || activeAccounts[0]?.id;
    const categoryId = activeCategories.find((c) => c.id === ruleCategoryId && c.kind === ruleKind)?.id;
    if (!ruleMerchant.trim() || amountCents === null || amountCents <= 0 || !accountId || !categoryId || !validCivilDate(ruleNextRun)) {
      setPlanningError(`Enter a name, positive amount, next date, active account, and a matching category. ${AMOUNT_INPUT_HELP}`);
      return;
    }
    const now = new Date().toISOString();
    const hadActivation=!!editingRule&&validActivation(editingRule);
    const activating=ruleAuto&&!hadActivation;
    if(activating && (ruleNextRun<todayLedgerDay() || (editingRule && ruleNextRun<editingRule.next_run_on))) {
      setPlanningError('Review overdue entries manually or choose today or a future date at or after the existing next due date. Automatic posting never silently backfills an old schedule.');
      return;
    }
    const metadata=hadActivation?{
      auto_post_from:editingRule!.auto_post_from,
      auto_anchor_day:editingRule!.next_run_on===ruleNextRun&&editingRule!.cadence===ruleCadence?editingRule!.auto_anchor_day:Number(ruleNextRun.slice(-2)),
    }:activating?{auto_post_from:todayLedgerDay(),auto_anchor_day:Number(ruleNextRun.slice(-2))}:{};
    try {
    await onSaveRule({
      id: editingRule?.id ?? crypto.randomUUID(),
      template_merchant: ruleMerchant.trim(),
      account_id: accountId,
      category_id: categoryId,
      kind: ruleKind,
      amount_cents: amountCents,
      cadence: ruleCadence,
      next_run_on: ruleNextRun,
      ...metadata,
      auto_post: ruleAuto,
      active: editingRule?.active ?? true,
      created_at: editingRule?.created_at ?? now,
      updated_at: now,
      deleted_at: null,
    },editingRule??undefined);
    setRuleDialogOpen(false);
    setPlanningError('');
    } catch (cause) {
      setPlanningError(cause instanceof Error ? cause.message : 'Could not save the recurring schedule.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Savings Goals</h2>
          <p className="text-xs text-zinc-400">Track milestones and projected completion timelines</p>
        </div>
        <Button size="sm" onClick={openCreateGoal}>
          <Plus className="h-3.5 w-3.5" /> New Goal
        </Button>
      </div>

      {activeGoals.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-xs text-zinc-400">
              No savings goals yet. Set a target for an emergency fund, trip, or purchase.
            </p>
            <Button size="sm" variant="outline" onClick={openCreateGoal}>
              <Plus className="h-3.5 w-3.5" /> Create First Goal
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {activeGoals.map((goal) => {
            const invalidGoal=goalHasInvalidAmounts(goal);
            const proj = computeGoalProjection(goal);
            const pct = Math.round(proj.progress_bps / 100);
            return (
              <CardSpotlight className="vf-money-surface" key={goal.id}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
                      <Target className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-100">{goal.name}</h3>
                      <p className="text-xs text-zinc-400">
                        {invalidGoal ? 'Goal progress unavailable' : proj.completed
                          ? 'Goal reached!'
                          : proj.estimated_months !== null
                            ? `Est. ${proj.estimated_months} mo remaining`
                            : 'Set monthly plan'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Badge variant={invalidGoal ? 'secondary' : proj.completed ? 'default' : 'info'}>{invalidGoal?'Unavailable':`${pct}%`}</Badge>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Edit ${goal.name}`}
                      onClick={() => openEditGoal(goal)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${goal.name}`}
                      onClick={() => setRemove({ title: 'Delete goal: ' + goal.name + '?', detail: 'This removes goal progress tracking. It does not delete any ledger transactions.', run: () => onDeleteGoal(goal.id) })}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    </Button>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="vf-money-pair flex justify-between text-xs tabular-nums">
                    <span className="vf-money-wrap font-semibold text-emerald-400">
                      {formatCents(goal.saved_cents, currency)}
                    </span>
                    <span className="vf-money-wrap text-zinc-400">
                      Target: {formatCents(goal.target_cents, currency)}
                    </span>
                  </div>
                  {invalidGoal ? <p role="note" className="text-xs text-zinc-300">Saved goal amounts are invalid or outside the exact range. Progress is withheld; edit the amounts explicitly to correct them.</p> : <ProgressBar value={pct} color="emerald" label={`${goal.name} progress`} />}
                </div>

                <div className="vf-money-pair mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                  <span className="vf-money-wrap text-xs text-zinc-400 tabular-nums">
                    Plan: {formatCents(goal.monthly_contribution_cents, currency)}/mo
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={invalidGoal}
                    onClick={() => {
                      setContributingGoal(goal);
                      setPlanningError('');
                      setDeltaAmount('100.00');
                    }}
                  >
                    + Contribute
                  </Button>
                </div>
              </CardSpotlight>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-cyan-400" />
              Recurring Schedules
            </CardTitle>
            <CardDescription>
              Automatically log expected bills and paychecks when VaultFlow is open. No money is moved.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={openCreateRule}>
            <Plus className="h-3.5 w-3.5" /> New Rule
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeRules.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 py-8 text-center">
              <p className="text-xs text-zinc-400">
                No recurring schedules yet. Automate rent, subscriptions, or paychecks.
              </p>
            </div>
          ) : (
            activeRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col gap-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-zinc-100">{rule.template_merchant}</p>
                    <Badge variant="secondary">{rule.cadence}</Badge>
                    <Badge variant={rule.kind === 'Income' ? 'default' : 'info'}>{rule.kind}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 tabular-nums">
                    Next due: {rule.next_run_on} · {formatCents(rule.amount_cents, snapshot.accounts.find(a => a.id === rule.account_id)?.currency ?? currency)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">{!rule.active?'Paused':PORTFOLIO_MODE&&rule.auto_post&&validActivation(rule)?'Automatic pending entries':PORTFOLIO_MODE?'Manual posting — edit to enable automatic logging':'Manual posting'}</p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <Switch
                      aria-label="Recurring rule active" checked={rule.active}
                      onCheckedChange={(active) =>
                        void onSaveRule({
                          ...rule,
                          active,
                          updated_at: new Date().toISOString(),
                        },rule).catch((cause:unknown)=>setPlanningError(cause instanceof Error?cause.message:'Could not change the schedule.'))
                      }
                    />
                    Active
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void onMaterializeRule(rule.id).catch((cause: unknown) => setPlanningError(cause instanceof Error ? cause.message : 'Could not generate entries.'))}
                  >
                    <Play className="h-3.5 w-3.5" /> Post Due
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Edit ${rule.template_merchant}`}
                    onClick={() => openEditRule(rule)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${rule.template_merchant}`}
                    onClick={() => setRemove({ title: 'Delete schedule: ' + rule.template_merchant + '?', detail: 'This stops future entries for the rule. Transactions already recorded stay in the ledger.', run: () => onDeleteRule(rule.id) })}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(contributingGoal)}
        onOpenChange={(o) => !o && setContributingGoal(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contribute to Goal</DialogTitle>
            <DialogDescription>{contributingGoal?.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleContribution} className="space-y-4">
            {planningError && <p role="alert" className="text-sm text-rose-400">{planningError}</p>}
            <div className="space-y-1.5">
              <Label htmlFor="contrib-amt">Contribution Amount ({currency})</Label>
              <Input
                id="contrib-amt"
                value={deltaAmount}
                onChange={(e) => setDeltaAmount(e.target.value)}
                className="tabular-nums"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setContributingGoal(null)}>
                Cancel
              </Button>
              <Button type="submit">Add Funds</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
      {planningError && <p role="alert" className="text-sm text-rose-400">{planningError}</p>}
      <Dialog open={goalDialogOpen} onOpenChange={setGoalDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}</DialogTitle>
            <DialogDescription>Set a target and monthly contribution plan</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveGoal} className="space-y-4">
            {planningError && <p role="alert" className="text-sm text-rose-400">{planningError}</p>}
            <div className="space-y-1.5"><Label htmlFor="goal-deadline">Target Date (optional)</Label><Input id="goal-deadline" type="date" value={goalTargetDate} onChange={(e) => setGoalTargetDate(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-name">Goal Name</Label>
              <Input
                id="goal-name"
                placeholder="Home Down Payment"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="goal-target">Target ({currency})</Label>
                <Input
                  id="goal-target"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="goal-saved">Saved ({currency})</Label>
                <Input
                  id="goal-saved"
                  value={goalSaved}
                  onChange={(e) => setGoalSaved(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="goal-monthly">Monthly ({currency})</Label>
                <Input
                  id="goal-monthly"
                  value={goalMonthly}
                  onChange={(e) => setGoalMonthly(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setGoalDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingGoal ? 'Save Goal' : 'Create Goal'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={ruleDialogOpen} onOpenChange={setRuleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingRule ? 'Edit Recurring Schedule' : 'Create Recurring Schedule'}
            </DialogTitle>
            <DialogDescription>Schedule expected ledger entries; no bank payment or transfer is made.</DialogDescription>
          </DialogHeader>
          {activeAccounts.length === 0 || activeCategories.length === 0 ? (
            <div className="space-y-3 text-xs text-amber-300">
              <p>
                Create at least one Account (in Accounts) and one Category (in Budgets) before
                adding a recurring schedule.
              </p>
              <div className="flex justify-end">
                <Button variant="ghost" onClick={() => setRuleDialogOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveRule} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="rule-merchant">Merchant / Title</Label>
                  <Input
                    id="rule-merchant"
                    placeholder="Cloud Backup"
                    value={ruleMerchant}
                    onChange={(e) => setRuleMerchant(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Kind</Label>
                  <Select
                    value={ruleKind}
                    onValueChange={(v) => { setRuleKind(v as TransactionKind); setRuleCategoryId(activeCategories.find((c) => c.kind === v)?.id ?? ''); }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Expense">Expense</SelectItem>
                      <SelectItem value="Income">Income</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="rule-amount">Amount ({snapshot.accounts.find(a => a.id === ruleAccountId)?.currency ?? currency})</Label>
                  <Input
                    id="rule-amount"
                    value={ruleAmount}
                    onChange={(e) => setRuleAmount(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rule-date">Next Run Date</Label>
                  <Input
                    id="rule-date"
                    type="date"
                    value={ruleNextRun}
                    onChange={(e) => setRuleNextRun(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Cadence</Label>
                  <Select
                    value={ruleCadence}
                    onValueChange={(v) => setRuleCadence(v as RecurrenceCadence)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Daily">Daily</SelectItem>
                      <SelectItem value="Weekly">Weekly</SelectItem>
                      <SelectItem value="Biweekly">Biweekly</SelectItem>
                      <SelectItem value="Monthly">Monthly</SelectItem>
                      <SelectItem value="Yearly">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Account</Label>
                  <Select value={ruleAccountId} onValueChange={setRuleAccountId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {activeAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={ruleCategoryId} onValueChange={setRuleCategoryId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {activeCategories.filter((c) => c.kind === ruleKind).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {PORTFOLIO_MODE && <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm"><Switch aria-label="Automatically log pending entries" checked={ruleAuto} onCheckedChange={setRuleAuto}/> Automatically log pending entries</label>
                <p className="text-xs text-zinc-400">Checks on open, focus and every 30 seconds while visible; catches up eligible dates while closed. No old overdue entries are posted on activation. Expected entries do not affect actual balances until cleared in the ledger. Confirm actual payments separately. For overdue or paused rules, edit the next date to skip forward.</p>
              </div>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setRuleDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">{editingRule ? 'Save Schedule' : 'Create Schedule'}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
