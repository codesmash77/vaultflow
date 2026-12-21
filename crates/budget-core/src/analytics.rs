use std::collections::HashMap;

use chrono::{Datelike, NaiveDate};
use uuid::Uuid;

use crate::error::DomainError;
use crate::models::{
    Account, BudgetAlert, CategoryEnvelopeSummary, CategoryKind, DailyCashflowPoint,
    EnvelopeStatus, GoalProjection, LedgerSnapshot, MonthlySummary, SavingsGoal, Transaction,
    TransactionKind,
};

/// Computes the current balance for a single account in integer cents.
pub fn compute_account_balance(account: &Account, transactions: &[Transaction]) -> i64 {
    let mut balance = account.opening_balance_cents;
    for tx in transactions {
        if tx.deleted_at.is_some() {
            continue;
        }
        match tx.kind {
            TransactionKind::Income if tx.account_id == account.id => {
                balance = balance.saturating_add(tx.amount_cents);
            }
            TransactionKind::Expense if tx.account_id == account.id => {
                balance = balance.saturating_sub(tx.amount_cents);
            }
            TransactionKind::Transfer => {
                if tx.account_id == account.id {
                    balance = balance.saturating_sub(tx.amount_cents);
                }
                if tx.transfer_account_id == Some(account.id) {
                    balance = balance.saturating_add(tx.amount_cents);
                }
            }
            _ => {}
        }
    }
    balance
}

fn days_in_month(year: i32, month: u32) -> Result<u32, DomainError> {
    if !(1..=12).contains(&month) {
        return Err(DomainError::InvalidMonth(month));
    }
    let next = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)
    }
    .ok_or(DomainError::InvalidMonth(month))?;
    let first = NaiveDate::from_ymd_opt(year, month, 1).ok_or(DomainError::InvalidMonth(month))?;
    Ok((next - first).num_days() as u32)
}

fn previous_month(year: i32, month: u32) -> (i32, u32) {
    if month == 1 {
        (year - 1, 12)
    } else {
        (year, month - 1)
    }
}

/// Computes the complete monthly analytics summary for `year`/`month` using exact `i64` arithmetic.
pub fn compute_monthly_summary(
    snapshot: &LedgerSnapshot,
    year: i32,
    month: u32,
    today: NaiveDate,
) -> Result<MonthlySummary, DomainError> {
    let total_days = days_in_month(year, month)? as i64;
    let (prev_year, prev_month) = previous_month(year, month);

    let elapsed_days: i64 =
        if today.year() > year || (today.year() == year && today.month() > month) {
            total_days
        } else if today.year() == year && today.month() == month {
            (today.day() as i64).clamp(1, total_days)
        } else {
            1
        };

    let elapsed_ratio_bps = (elapsed_days * 10_000) / total_days;

    let mut total_income_cents: i64 = 0;
    let mut total_expense_cents: i64 = 0;
    let mut spent_by_category: HashMap<Uuid, i64> = HashMap::new();
    let mut prev_spent_by_category: HashMap<Uuid, i64> = HashMap::new();
    let mut daily_income: HashMap<u32, i64> = HashMap::new();
    let mut daily_expense: HashMap<u32, i64> = HashMap::new();

    for tx in &snapshot.transactions {
        if tx.deleted_at.is_some() {
            continue;
        }
        let tx_year = tx.occurred_on.year();
        let tx_month = tx.occurred_on.month();

        if tx_year == year && tx_month == month {
            match tx.kind {
                TransactionKind::Income => {
                    total_income_cents = total_income_cents.saturating_add(tx.amount_cents);
                    let entry = daily_income.entry(tx.occurred_on.day()).or_insert(0);
                    *entry = entry.saturating_add(tx.amount_cents);
                }
                TransactionKind::Expense => {
                    total_expense_cents = total_expense_cents.saturating_add(tx.amount_cents);
                    let cat_entry = spent_by_category.entry(tx.category_id).or_insert(0);
                    *cat_entry = cat_entry.saturating_add(tx.amount_cents);
                    let day_entry = daily_expense.entry(tx.occurred_on.day()).or_insert(0);
                    *day_entry = day_entry.saturating_add(tx.amount_cents);
                }
                TransactionKind::Transfer => {}
            }
        } else if tx_year == prev_year
            && tx_month == prev_month
            && tx.kind == TransactionKind::Expense
        {
            let prev_entry = prev_spent_by_category.entry(tx.category_id).or_insert(0);
            *prev_entry = prev_entry.saturating_add(tx.amount_cents);
        }
    }

    let net_savings_cents = total_income_cents.saturating_sub(total_expense_cents);
    let savings_rate_bps = if total_income_cents > 0 {
        (net_savings_cents * 10_000) / total_income_cents
    } else {
        0
    };

    let mut categories = Vec::new();
    let mut total_budget_limit_cents: i64 = 0;

    for cat in &snapshot.categories {
        if cat.deleted_at.is_some() || cat.kind != CategoryKind::Expense {
            continue;
        }
        let limit_cents = cat.monthly_limit_cents.unwrap_or(0).max(0);
        let rollover_cents = if cat.rollover_enabled && limit_cents > 0 {
            let prev_spent = prev_spent_by_category.get(&cat.id).copied().unwrap_or(0);
            (limit_cents - prev_spent).max(0)
        } else {
            0
        };
        let effective_limit_cents = limit_cents.saturating_add(rollover_cents);
        total_budget_limit_cents = total_budget_limit_cents.saturating_add(effective_limit_cents);

        let spent_cents = spent_by_category.get(&cat.id).copied().unwrap_or(0);
        let remaining_cents = effective_limit_cents.saturating_sub(spent_cents);
        let projected_cents = (spent_cents * total_days) / elapsed_days;
        let utilization_bps = if effective_limit_cents > 0 {
            (spent_cents * 10_000) / effective_limit_cents
        } else {
            0
        };

        let status = if effective_limit_cents > 0 && spent_cents > effective_limit_cents {
            EnvelopeStatus::OverBudget
        } else if effective_limit_cents > 0
            && (utilization_bps >= 8_000 || projected_cents > effective_limit_cents)
        {
            EnvelopeStatus::Warning
        } else {
            EnvelopeStatus::OnTrack
        };

        categories.push(CategoryEnvelopeSummary {
            category_id: cat.id,
            category_name: cat.name.clone(),
            color: cat.color.clone(),
            spent_cents,
            limit_cents,
            rollover_cents,
            effective_limit_cents,
            remaining_cents,
            projected_cents,
            utilization_bps,
            status,
        });
    }

    categories.sort_by(|a, b| b.spent_cents.cmp(&a.spent_cents));

    let mut daily_series = Vec::with_capacity(total_days as usize);
    let mut cumulative_net_cents: i64 = 0;
    for day in 1..=(total_days as u32) {
        let date =
            NaiveDate::from_ymd_opt(year, month, day).ok_or(DomainError::InvalidMonth(month))?;
        let inc = daily_income.get(&day).copied().unwrap_or(0);
        let exp = daily_expense.get(&day).copied().unwrap_or(0);
        cumulative_net_cents = cumulative_net_cents.saturating_add(inc - exp);
        daily_series.push(DailyCashflowPoint {
            date,
            income_cents: inc,
            expense_cents: exp,
            cumulative_net_cents,
        });
    }

    let total_balance_cents = snapshot
        .accounts
        .iter()
        .filter(|a| a.deleted_at.is_none() && !a.archived)
        .map(|a| compute_account_balance(a, &snapshot.transactions))
        .fold(0_i64, |acc, x| acc.saturating_add(x));

    let mut summary = MonthlySummary {
        year,
        month,
        total_income_cents,
        total_expense_cents,
        net_savings_cents,
        savings_rate_bps,
        total_budget_limit_cents,
        total_balance_cents,
        categories,
        daily_series,
        alerts: Vec::new(),
    };
    summary.alerts = detect_budget_alerts(&summary, elapsed_ratio_bps);
    Ok(summary)
}

/// Generates actionable pacing & over-budget alerts for categories in a monthly summary.
pub fn detect_budget_alerts(summary: &MonthlySummary, elapsed_ratio_bps: i64) -> Vec<BudgetAlert> {
    let mut alerts = Vec::new();
    for cat in &summary.categories {
        if cat.effective_limit_cents <= 0 {
            continue;
        }
        if cat.status == EnvelopeStatus::OverBudget {
            alerts.push(BudgetAlert {
                category_id: cat.category_id,
                category_name: cat.category_name.clone(),
                severity: EnvelopeStatus::OverBudget,
                message: format!("{} exceeded its monthly envelope.", cat.category_name),
            });
        } else if cat.utilization_bps >= 8_000 && elapsed_ratio_bps <= 6_000 {
            alerts.push(BudgetAlert {
                category_id: cat.category_id,
                category_name: cat.category_name.clone(),
                severity: EnvelopeStatus::Warning,
                message: format!(
                    "{} reached {}% of budget early in the month.",
                    cat.category_name,
                    cat.utilization_bps / 100
                ),
            });
        } else if cat.status == EnvelopeStatus::Warning {
            alerts.push(BudgetAlert {
                category_id: cat.category_id,
                category_name: cat.category_name.clone(),
                severity: EnvelopeStatus::Warning,
                message: format!(
                    "{} is pacing above its monthly envelope.",
                    cat.category_name
                ),
            });
        }
    }
    alerts
}

/// Computes completion progress and integer-month ETA for a savings goal.
pub fn compute_goal_projection(goal: &SavingsGoal) -> GoalProjection {
    let remaining_cents = (goal.target_cents - goal.saved_cents).max(0);
    let progress_bps = if goal.target_cents > 0 {
        ((goal.saved_cents * 10_000) / goal.target_cents).clamp(0, 10_000)
    } else {
        10_000
    };
    let completed = remaining_cents == 0;
    let estimated_months = if completed {
        Some(0)
    } else if goal.monthly_contribution_cents > 0 {
        Some(
            (remaining_cents + goal.monthly_contribution_cents - 1)
                / goal.monthly_contribution_cents,
        )
    } else {
        None
    };

    GoalProjection {
        goal_id: goal.id,
        remaining_cents,
        progress_bps,
        estimated_months,
        completed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AccountKind, BudgetSettings, TransactionStatus};
    use chrono::Utc;

    #[test]
    fn computes_rollover_transfers_and_alerts() {
        let now = Utc::now();
        let checking_id = Uuid::new_v4();
        let savings_id = Uuid::new_v4();
        let groceries_id = Uuid::new_v4();
        let salary_id = Uuid::new_v4();

        let snapshot = LedgerSnapshot {
            accounts: vec![
                Account {
                    id: checking_id,
                    name: "Checking".into(),
                    kind: AccountKind::Checking,
                    currency: "USD".into(),
                    opening_balance_cents: 100_000,
                    archived: false,
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
                Account {
                    id: savings_id,
                    name: "Savings".into(),
                    kind: AccountKind::Savings,
                    currency: "USD".into(),
                    opening_balance_cents: 50_000,
                    archived: false,
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
            ],
            categories: vec![
                Category {
                    id: groceries_id,
                    name: "Groceries".into(),
                    icon: "shopping-cart".into(),
                    color: "emerald".into(),
                    kind: CategoryKind::Expense,
                    monthly_limit_cents: Some(50_000),
                    rollover_enabled: true,
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
                Category {
                    id: salary_id,
                    name: "Salary".into(),
                    icon: "wallet".into(),
                    color: "cyan".into(),
                    kind: CategoryKind::Income,
                    monthly_limit_cents: None,
                    rollover_enabled: false,
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
            ],
            transactions: vec![
                // Previous month spent $400 of $500 => $100 rollover
                Transaction {
                    id: Uuid::new_v4(),
                    account_id: checking_id,
                    category_id: groceries_id,
                    transfer_account_id: None,
                    kind: TransactionKind::Expense,
                    amount_cents: 40_000,
                    merchant: "Fresh Market".into(),
                    note: String::new(),
                    occurred_on: NaiveDate::from_ymd_opt(2026, 1, 15).unwrap(),
                    status: TransactionStatus::Cleared,
                    tags: vec![],
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
                // Current month income $3,000
                Transaction {
                    id: Uuid::new_v4(),
                    account_id: checking_id,
                    category_id: salary_id,
                    transfer_account_id: None,
                    kind: TransactionKind::Income,
                    amount_cents: 300_000,
                    merchant: "Employer".into(),
                    note: String::new(),
                    occurred_on: NaiveDate::from_ymd_opt(2026, 2, 1).unwrap(),
                    status: TransactionStatus::Cleared,
                    tags: vec![],
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
                // Current month groceries $520 (within $600 effective limit, 86% by day 10 => Warning)
                Transaction {
                    id: Uuid::new_v4(),
                    account_id: checking_id,
                    category_id: groceries_id,
                    transfer_account_id: None,
                    kind: TransactionKind::Expense,
                    amount_cents: 52_000,
                    merchant: "Whole Foods".into(),
                    note: String::new(),
                    occurred_on: NaiveDate::from_ymd_opt(2026, 2, 8).unwrap(),
                    status: TransactionStatus::Cleared,
                    tags: vec![],
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
                // Transfer between accounts must NOT inflate income or expense
                Transaction {
                    id: Uuid::new_v4(),
                    account_id: checking_id,
                    category_id: salary_id,
                    transfer_account_id: Some(savings_id),
                    kind: TransactionKind::Transfer,
                    amount_cents: 25_000,
                    merchant: "Vault Transfer".into(),
                    note: String::new(),
                    occurred_on: NaiveDate::from_ymd_opt(2026, 2, 9).unwrap(),
                    status: TransactionStatus::Cleared,
                    tags: vec![],
                    created_at: now,
                    updated_at: now,
                    deleted_at: None,
                },
            ],
            recurring_rules: vec![],
            goals: vec![],
            settings: BudgetSettings::default(),
            server_time: now,
        };

        let summary = compute_monthly_summary(
            &snapshot,
            2026,
            2,
            NaiveDate::from_ymd_opt(2026, 2, 10).unwrap(),
        )
        .unwrap();

        assert_eq!(summary.total_income_cents, 300_000);
        assert_eq!(summary.total_expense_cents, 52_000);
        assert_eq!(summary.net_savings_cents, 248_000);
        assert_eq!(summary.categories[0].rollover_cents, 10_000);
        assert_eq!(summary.categories[0].effective_limit_cents, 60_000);
        assert_eq!(summary.categories[0].status, EnvelopeStatus::Warning);
        assert_eq!(summary.alerts.len(), 1);
    }

    #[test]
    fn computes_goal_eta_with_ceiling_division() {
        let now = Utc::now();
        let goal = SavingsGoal {
            id: Uuid::new_v4(),
            name: "Emergency Fund".into(),
            target_cents: 100_000,
            saved_cents: 25_000,
            monthly_contribution_cents: 20_000,
            target_date: None,
            color: "emerald".into(),
            created_at: now,
            updated_at: now,
            deleted_at: None,
        };
        let proj = compute_goal_projection(&goal);
        assert_eq!(proj.remaining_cents, 75_000);
        assert_eq!(proj.progress_bps, 2_500);
        assert_eq!(proj.estimated_months, Some(4));
        assert!(!proj.completed);
    }
}
