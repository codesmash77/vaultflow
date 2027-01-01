use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AccountKind {
    Checking,
    Current,
    Savings,
    Credit,
    Cash,
    Investment,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    pub id: Uuid,
    pub name: String,
    pub kind: AccountKind,
    pub currency: String,
    pub opening_balance_cents: i64,
    pub archived: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CategoryKind {
    Expense,
    Income,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Category {
    pub id: Uuid,
    pub name: String,
    pub icon: String,
    pub color: String,
    pub kind: CategoryKind,
    pub monthly_limit_cents: Option<i64>,
    pub rollover_enabled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TransactionKind {
    Expense,
    Income,
    Transfer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TransactionStatus {
    Cleared,
    Pending,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Transaction {
    pub id: Uuid,
    pub account_id: Uuid,
    pub category_id: Uuid,
    pub transfer_account_id: Option<Uuid>,
    pub kind: TransactionKind,
    pub amount_cents: i64,
    pub merchant: String,
    pub note: String,
    pub occurred_on: NaiveDate,
    pub status: TransactionStatus,
    pub tags: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RecurrenceCadence {
    Daily,
    Weekly,
    Biweekly,
    Monthly,
    Yearly,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecurringRule {
    pub id: Uuid,
    pub template_merchant: String,
    pub account_id: Uuid,
    pub category_id: Uuid,
    pub kind: TransactionKind,
    pub amount_cents: i64,
    pub cadence: RecurrenceCadence,
    pub next_run_on: NaiveDate,
    pub auto_post: bool,
    pub active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SavingsGoal {
    pub id: Uuid,
    pub name: String,
    pub target_cents: i64,
    pub saved_cents: i64,
    pub monthly_contribution_cents: i64,
    pub target_date: Option<NaiveDate>,
    pub color: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BudgetSettings {
    pub default_currency: String,
    pub month_start_day: u8,
    pub locale: String,
    pub updated_at: DateTime<Utc>,
}

impl Default for BudgetSettings {
    fn default() -> Self {
        Self {
            default_currency: "USD".to_string(),
            month_start_day: 1,
            locale: "en-US".to_string(),
            updated_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct LedgerSnapshot {
    pub accounts: Vec<Account>,
    pub categories: Vec<Category>,
    pub transactions: Vec<Transaction>,
    pub recurring_rules: Vec<RecurringRule>,
    pub goals: Vec<SavingsGoal>,
    pub settings: BudgetSettings,
    pub server_time: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EnvelopeStatus {
    OnTrack,
    Warning,
    OverBudget,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CategoryEnvelopeSummary {
    pub category_id: Uuid,
    pub category_name: String,
    pub color: String,
    pub spent_cents: i64,
    pub limit_cents: i64,
    pub rollover_cents: i64,
    pub effective_limit_cents: i64,
    pub remaining_cents: i64,
    pub projected_cents: i64,
    pub utilization_bps: i64,
    pub status: EnvelopeStatus,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DailyCashflowPoint {
    pub date: NaiveDate,
    pub income_cents: i64,
    pub expense_cents: i64,
    pub cumulative_net_cents: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BudgetAlert {
    pub category_id: Uuid,
    pub category_name: String,
    pub severity: EnvelopeStatus,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MonthlySummary {
    pub year: i32,
    pub month: u32,
    pub total_income_cents: i64,
    pub total_expense_cents: i64,
    pub net_savings_cents: i64,
    pub savings_rate_bps: i64,
    pub total_budget_limit_cents: i64,
    pub total_balance_cents: i64,
    pub categories: Vec<CategoryEnvelopeSummary>,
    pub daily_series: Vec<DailyCashflowPoint>,
    pub alerts: Vec<BudgetAlert>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GoalProjection {
    pub goal_id: Uuid,
    pub remaining_cents: i64,
    pub progress_bps: i64,
    pub estimated_months: Option<i64>,
    pub completed: bool,
}

#[cfg(test)]
mod account_kind_tests {
    use super::AccountKind;
    #[test]
    fn current_is_distinct_and_old_serialized_kinds_are_unchanged() {
        for (value, text) in [(AccountKind::Checking, "Checking"), (AccountKind::Current, "Current"), (AccountKind::Savings, "Savings"), (AccountKind::Credit, "Credit"), (AccountKind::Cash, "Cash"), (AccountKind::Investment, "Investment")] {
            let raw = format!("\"{}\"", text);
            assert_eq!(serde_json::to_string(&value).unwrap(), raw);
            assert_eq!(serde_json::from_str::<AccountKind>(&raw).unwrap(), value);
        }
        assert_ne!(AccountKind::Current, AccountKind::Checking);
        assert!(serde_json::from_str::<AccountKind>("\"Unknown\"").is_err());
    }
}
