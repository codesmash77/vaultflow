export const ACCOUNT_KINDS = ['Checking', 'Current', 'Savings', 'Credit', 'Cash', 'Investment'] as const;
export type AccountKind = typeof ACCOUNT_KINDS[number];
export function isAccountKind(value: unknown): value is AccountKind {
  return typeof value === 'string' && ACCOUNT_KINDS.some(kind => kind === value);
}

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  opening_balance_cents: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type CategoryKind = 'Expense' | 'Income';

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  kind: CategoryKind;
  monthly_limit_cents: number | null;
  rollover_enabled: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type TransactionKind = 'Expense' | 'Income' | 'Transfer';
export type TransactionStatus = 'Cleared' | 'Pending';

export interface Transaction {
  id: string;
  account_id: string;
  category_id: string;
  transfer_account_id: string | null;
  kind: TransactionKind;
  amount_cents: number;
  merchant: string;
  note: string;
  occurred_on: string;
  status: TransactionStatus;
  tags: string[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TransactionDependencies {
  account?: Account;
  category?: Category;
}

export type RecurrenceCadence = 'Daily' | 'Weekly' | 'Biweekly' | 'Monthly' | 'Yearly';

export interface RecurringRule {
  id: string;
  template_merchant: string;
  account_id: string;
  category_id: string;
  kind: TransactionKind;
  amount_cents: number;
  cadence: RecurrenceCadence;
  next_run_on: string;
  auto_post: boolean;
  /** Explicit local activation; absent on legacy rules (manual only). */
  auto_post_from?: string;
  auto_anchor_day?: number;
  active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_cents: number;
  saved_cents: number;
  monthly_contribution_cents: number;
  target_date: string | null;
  color: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface BudgetSettings {
  default_currency: string;
  month_start_day: number;
  locale: string;
  updated_at: string;
}

export interface LedgerSnapshot {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring_rules: RecurringRule[];
  goals: SavingsGoal[];
  settings: BudgetSettings;
  server_time: string;
}

export type EnvelopeStatus = 'OnTrack' | 'Warning' | 'OverBudget';

export interface CategoryEnvelopeSummary {
  category_id: string;
  category_name: string;
  color: string;
  spent_cents: number;
  limit_cents: number;
  rollover_cents: number;
  effective_limit_cents: number;
  remaining_cents: number;
  projected_cents: number;
  utilization_bps: number;
  status: EnvelopeStatus;
}

export interface DailyCashflowPoint {
  date: string;
  income_cents: number;
  expense_cents: number;
  cumulative_net_cents: number;
}

export interface BudgetAlert {
  category_id: string;
  category_name: string;
  severity: EnvelopeStatus;
  message: string;
}

export interface MonthlySummary {
  year: number;
  month: number;
  total_income_cents: number;
  total_expense_cents: number;
  net_savings_cents: number;
  savings_rate_bps: number;
  total_budget_limit_cents: number;
  total_balance_cents: number;
  categories: CategoryEnvelopeSummary[];
  daily_series: DailyCashflowPoint[];
  alerts: BudgetAlert[];
}

export interface GoalProjection {
  goal_id: string;
  remaining_cents: number;
  progress_bps: number;
  estimated_months: number | null;
  completed: boolean;
}

export type SyncMutation =
  | { entity: 'UpsertAccount'; payload: Account }
  | { entity: 'UpsertCategory'; payload: Category }
  | { entity: 'UpsertTransaction'; payload: Transaction }
  | { entity: 'UpsertRecurringRule'; payload: RecurringRule }
  | { entity: 'UpsertGoal'; payload: SavingsGoal }
  | { entity: 'UpdateSettings'; payload: BudgetSettings };

export interface SyncRequest {
  client_id: string;
  last_synced_at: string | null;
  mutations: SyncMutation[];
}

export interface SyncDelta {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring_rules: RecurringRule[];
  goals: SavingsGoal[];
  settings: BudgetSettings | null;
}

export interface SyncResponse {
  server_time: string;
  applied_count: number;
  delta: SyncDelta;
}
