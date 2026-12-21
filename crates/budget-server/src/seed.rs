use budget_core::{BudgetSettings, LedgerSnapshot};
use chrono::Utc;

/// Creates an empty first-run ledger snapshot so users start with zero boilerplate data.
pub fn default_seed_snapshot() -> LedgerSnapshot {
    let now = Utc::now();
    LedgerSnapshot {
        accounts: Vec::new(),
        categories: Vec::new(),
        transactions: Vec::new(),
        recurring_rules: Vec::new(),
        goals: Vec::new(),
        settings: BudgetSettings {
            default_currency: "USD".into(),
            month_start_day: 1,
            locale: "en-US".into(),
            updated_at: now,
        },
        server_time: now,
    }
}
