use crate::error::DomainError;
use crate::models::{
    Account, BudgetSettings, Category, RecurringRule, SavingsGoal, Transaction, TransactionKind,
};

/// Validates an ISO 4217 3-letter currency code (ASCII alphabetic).
pub fn validate_currency_code(currency: &str) -> Result<(), DomainError> {
    if currency.len() != 3 || !currency.chars().all(|c| c.is_ascii_alphabetic()) {
        return Err(DomainError::InvalidCurrency(currency.to_string()));
    }
    Ok(())
}

pub fn validate_account(account: &Account) -> Result<(), DomainError> {
    if account.name.trim().is_empty() {
        return Err(DomainError::EmptyField("account.name"));
    }
    validate_currency_code(&account.currency)?;
    Ok(())
}

pub fn validate_category(category: &Category) -> Result<(), DomainError> {
    if category.name.trim().is_empty() {
        return Err(DomainError::EmptyField("category.name"));
    }
    if let Some(limit) = category.monthly_limit_cents {
        if limit < 0 {
            return Err(DomainError::NonPositiveAmount(limit));
        }
    }
    Ok(())
}

pub fn validate_transaction(tx: &Transaction) -> Result<(), DomainError> {
    if tx.amount_cents <= 0 {
        return Err(DomainError::NonPositiveAmount(tx.amount_cents));
    }
    if tx.merchant.trim().is_empty() {
        return Err(DomainError::EmptyField("transaction.merchant"));
    }
    if tx.kind == TransactionKind::Transfer {
        match tx.transfer_account_id {
            Some(dest) if dest != tx.account_id => {}
            _ => {
                return Err(DomainError::EmptyField("transaction.transfer_account_id"));
            }
        }
    }
    Ok(())
}

pub fn validate_recurring_rule(rule: &RecurringRule) -> Result<(), DomainError> {
    if rule.template_merchant.trim().is_empty() {
        return Err(DomainError::EmptyField("recurring_rule.template_merchant"));
    }
    if rule.amount_cents <= 0 {
        return Err(DomainError::NonPositiveAmount(rule.amount_cents));
    }
    Ok(())
}

pub fn validate_goal(goal: &SavingsGoal) -> Result<(), DomainError> {
    if goal.name.trim().is_empty() {
        return Err(DomainError::EmptyField("goal.name"));
    }
    if goal.target_cents <= 0 {
        return Err(DomainError::NonPositiveAmount(goal.target_cents));
    }
    if goal.saved_cents < 0 {
        return Err(DomainError::NonPositiveAmount(goal.saved_cents));
    }
    if goal.monthly_contribution_cents < 0 {
        return Err(DomainError::NonPositiveAmount(
            goal.monthly_contribution_cents,
        ));
    }
    Ok(())
}

pub fn validate_settings(settings: &BudgetSettings) -> Result<(), DomainError> {
    validate_currency_code(&settings.default_currency)?;
    if !(1..=28).contains(&settings.month_start_day) {
        return Err(DomainError::InvalidMonth(u32::from(
            settings.month_start_day,
        )));
    }
    if settings.locale.trim().is_empty() {
        return Err(DomainError::EmptyField("settings.locale"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TransactionStatus;
    use chrono::{NaiveDate, Utc};
    use uuid::Uuid;

    #[test]
    fn validates_transfer_requires_distinct_destination() {
        let now = Utc::now();
        let acc = Uuid::new_v4();
        let tx = Transaction {
            id: Uuid::new_v4(),
            account_id: acc,
            category_id: Uuid::new_v4(),
            transfer_account_id: Some(acc),
            kind: TransactionKind::Transfer,
            amount_cents: 1_000,
            merchant: "Self transfer".into(),
            note: String::new(),
            occurred_on: NaiveDate::from_ymd_opt(2026, 2, 1).unwrap(),
            status: TransactionStatus::Cleared,
            tags: vec![],
            created_at: now,
            updated_at: now,
            deleted_at: None,
        };
        assert!(validate_transaction(&tx).is_err());
    }

    #[test]
    fn validates_currency_codes() {
        assert!(validate_currency_code("USD").is_ok());
        assert!(validate_currency_code("EUR").is_ok());
        assert!(validate_currency_code("US").is_err());
        assert!(validate_currency_code("US1").is_err());
    }
}
