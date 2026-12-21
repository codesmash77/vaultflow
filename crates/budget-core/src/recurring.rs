use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc};
use uuid::Uuid;

use crate::models::{RecurrenceCadence, RecurringRule, Transaction, TransactionStatus};

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

fn last_day_of_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 28,
    }
}

/// Advances a date by one recurrence interval with month-end clamping (e.g., Jan 31 -> Feb 28/29).
pub fn advance_date(date: NaiveDate, cadence: RecurrenceCadence) -> NaiveDate {
    match cadence {
        RecurrenceCadence::Daily => date + Duration::days(1),
        RecurrenceCadence::Weekly => date + Duration::days(7),
        RecurrenceCadence::Biweekly => date + Duration::days(14),
        RecurrenceCadence::Monthly => {
            let (year, month) = if date.month() == 12 {
                (date.year() + 1, 1)
            } else {
                (date.year(), date.month() + 1)
            };
            let clamped_day = date.day().min(last_day_of_month(year, month));
            NaiveDate::from_ymd_opt(year, month, clamped_day).unwrap_or(date)
        }
        RecurrenceCadence::Yearly => {
            let year = date.year() + 1;
            let clamped_day = date.day().min(last_day_of_month(year, date.month()));
            NaiveDate::from_ymd_opt(year, date.month(), clamped_day).unwrap_or(date)
        }
    }
}

/// Materializes all due transactions for `rule` up to `up_to`, advancing `rule.next_run_on`
/// so repeated calls on the same date are idempotent.
pub fn materialize_due_transactions(
    rule: &mut RecurringRule,
    up_to: NaiveDate,
    now: DateTime<Utc>,
) -> Vec<Transaction> {
    if !rule.active || rule.deleted_at.is_some() {
        return Vec::new();
    }

    let mut generated = Vec::new();
    // Guard against pathological infinite loops on malformed historical rules
    let mut safety_counter = 0_usize;
    while rule.next_run_on <= up_to && safety_counter < 366 {
        safety_counter += 1;
        generated.push(Transaction {
            id: Uuid::new_v4(),
            account_id: rule.account_id,
            category_id: rule.category_id,
            transfer_account_id: None,
            kind: rule.kind,
            amount_cents: rule.amount_cents,
            merchant: rule.template_merchant.clone(),
            note: "Auto-materialized from recurring rule".to_string(),
            occurred_on: rule.next_run_on,
            status: TransactionStatus::Cleared,
            tags: vec!["recurring".to_string()],
            created_at: now,
            updated_at: now,
            deleted_at: None,
        });
        rule.next_run_on = advance_date(rule.next_run_on, rule.cadence);
        rule.updated_at = now;
    }

    generated
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TransactionKind;

    #[test]
    fn monthly_clamps_end_of_month_and_leap_years() {
        let jan31 = NaiveDate::from_ymd_opt(2026, 1, 31).unwrap();
        assert_eq!(
            advance_date(jan31, RecurrenceCadence::Monthly),
            NaiveDate::from_ymd_opt(2026, 2, 28).unwrap()
        );

        let jan31_leap = NaiveDate::from_ymd_opt(2024, 1, 31).unwrap();
        assert_eq!(
            advance_date(jan31_leap, RecurrenceCadence::Monthly),
            NaiveDate::from_ymd_opt(2024, 2, 29).unwrap()
        );
    }

    #[test]
    fn materializes_due_occurrences_idempotently() {
        let now = Utc::now();
        let mut rule = RecurringRule {
            id: Uuid::new_v4(),
            template_merchant: "Rent".into(),
            account_id: Uuid::new_v4(),
            category_id: Uuid::new_v4(),
            kind: TransactionKind::Expense,
            amount_cents: 180_000,
            cadence: RecurrenceCadence::Monthly,
            next_run_on: NaiveDate::from_ymd_opt(2026, 1, 1).unwrap(),
            auto_post: true,
            active: true,
            created_at: now,
            updated_at: now,
            deleted_at: None,
        };

        let first = materialize_due_transactions(
            &mut rule,
            NaiveDate::from_ymd_opt(2026, 2, 10).unwrap(),
            now,
        );
        assert_eq!(first.len(), 2);
        assert_eq!(
            rule.next_run_on,
            NaiveDate::from_ymd_opt(2026, 3, 1).unwrap()
        );

        let second = materialize_due_transactions(
            &mut rule,
            NaiveDate::from_ymd_opt(2026, 2, 10).unwrap(),
            now,
        );
        assert!(second.is_empty());
    }
}
