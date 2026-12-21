use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::DomainError;
use crate::models::{
    Account, BudgetSettings, Category, LedgerSnapshot, RecurringRule, SavingsGoal, Transaction,
};
use crate::validate::{
    validate_account, validate_category, validate_goal, validate_recurring_rule, validate_settings,
    validate_transaction,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "entity", content = "payload")]
pub enum SyncMutation {
    UpsertAccount(Account),
    UpsertCategory(Category),
    UpsertTransaction(Transaction),
    UpsertRecurringRule(RecurringRule),
    UpsertGoal(SavingsGoal),
    UpdateSettings(BudgetSettings),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SyncRequest {
    pub client_id: String,
    pub last_synced_at: Option<DateTime<Utc>>,
    pub mutations: Vec<SyncMutation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct SyncDelta {
    pub accounts: Vec<Account>,
    pub categories: Vec<Category>,
    pub transactions: Vec<Transaction>,
    pub recurring_rules: Vec<RecurringRule>,
    pub goals: Vec<SavingsGoal>,
    pub settings: Option<BudgetSettings>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SyncResponse {
    pub server_time: DateTime<Utc>,
    pub applied_count: usize,
    pub delta: SyncDelta,
}

impl SyncMutation {
    pub fn entity_id(&self) -> Option<Uuid> {
        match self {
            SyncMutation::UpsertAccount(a) => Some(a.id),
            SyncMutation::UpsertCategory(c) => Some(c.id),
            SyncMutation::UpsertTransaction(t) => Some(t.id),
            SyncMutation::UpsertRecurringRule(r) => Some(r.id),
            SyncMutation::UpsertGoal(g) => Some(g.id),
            SyncMutation::UpdateSettings(_) => None,
        }
    }

    pub fn validate(&self) -> Result<(), DomainError> {
        match self {
            SyncMutation::UpsertAccount(a) => validate_account(a),
            SyncMutation::UpsertCategory(c) => validate_category(c),
            SyncMutation::UpsertTransaction(t) => validate_transaction(t),
            SyncMutation::UpsertRecurringRule(r) => validate_recurring_rule(r),
            SyncMutation::UpsertGoal(g) => validate_goal(g),
            SyncMutation::UpdateSettings(s) => validate_settings(s),
        }
    }
}

fn upsert_lww<T, FId, FUpdated>(
    items: &mut Vec<T>,
    incoming: T,
    get_id: FId,
    get_updated: FUpdated,
) -> bool
where
    FId: Fn(&T) -> Uuid,
    FUpdated: Fn(&T) -> DateTime<Utc>,
{
    let incoming_id = get_id(&incoming);
    let incoming_ts = get_updated(&incoming);

    if let Some(existing) = items.iter_mut().find(|item| get_id(item) == incoming_id) {
        if incoming_ts >= get_updated(existing) {
            *existing = incoming;
            true
        } else {
            false
        }
    } else {
        items.push(incoming);
        true
    }
}

/// Applies offline-queued mutations to `snapshot` using Last-Write-Wins timestamps.
/// Invalid mutations are rejected via `DomainError` before mutating state.
pub fn apply_sync_mutations_validated(
    snapshot: &mut LedgerSnapshot,
    mutations: &[SyncMutation],
) -> Result<Vec<Option<Uuid>>, DomainError> {
    for mutation in mutations {
        mutation.validate()?;
    }

    let mut applied_ids = Vec::new();
    for mutation in mutations {
        let won = match mutation.clone() {
            SyncMutation::UpsertAccount(acc) => {
                upsert_lww(&mut snapshot.accounts, acc, |a| a.id, |a| a.updated_at)
            }
            SyncMutation::UpsertCategory(cat) => {
                upsert_lww(&mut snapshot.categories, cat, |c| c.id, |c| c.updated_at)
            }
            SyncMutation::UpsertTransaction(tx) => {
                upsert_lww(&mut snapshot.transactions, tx, |t| t.id, |t| t.updated_at)
            }
            SyncMutation::UpsertRecurringRule(rule) => upsert_lww(
                &mut snapshot.recurring_rules,
                rule,
                |r| r.id,
                |r| r.updated_at,
            ),
            SyncMutation::UpsertGoal(goal) => {
                upsert_lww(&mut snapshot.goals, goal, |g| g.id, |g| g.updated_at)
            }
            SyncMutation::UpdateSettings(settings) => {
                if settings.updated_at >= snapshot.settings.updated_at {
                    snapshot.settings = settings;
                    true
                } else {
                    false
                }
            }
        };
        if won {
            applied_ids.push(mutation.entity_id());
        }
    }
    Ok(applied_ids)
}

/// Applies offline-queued mutations to `snapshot` using Last-Write-Wins timestamps.
/// Returns the number of mutations that won/applied.
pub fn apply_sync_mutations(snapshot: &mut LedgerSnapshot, mutations: &[SyncMutation]) -> usize {
    apply_sync_mutations_validated(snapshot, mutations)
        .map(|ids| ids.len())
        .unwrap_or(0)
}

/// Collects server changes updated since `last_synced_at` (or all entities if `None`).
pub fn compute_sync_delta(snapshot: &LedgerSnapshot, since: Option<DateTime<Utc>>) -> SyncDelta {
    let is_newer = |ts: DateTime<Utc>| since.map(|s| ts >= s).unwrap_or(true);
    SyncDelta {
        accounts: snapshot
            .accounts
            .iter()
            .filter(|a| is_newer(a.updated_at))
            .cloned()
            .collect(),
        categories: snapshot
            .categories
            .iter()
            .filter(|c| is_newer(c.updated_at))
            .cloned()
            .collect(),
        transactions: snapshot
            .transactions
            .iter()
            .filter(|t| is_newer(t.updated_at))
            .cloned()
            .collect(),
        recurring_rules: snapshot
            .recurring_rules
            .iter()
            .filter(|r| is_newer(r.updated_at))
            .cloned()
            .collect(),
        goals: snapshot
            .goals
            .iter()
            .filter(|g| is_newer(g.updated_at))
            .cloned()
            .collect(),
        settings: if is_newer(snapshot.settings.updated_at) {
            Some(snapshot.settings.clone())
        } else {
            None
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{TransactionKind, TransactionStatus};
    use chrono::{Duration, NaiveDate};

    #[test]
    fn newer_server_record_beats_stale_offline_mutation() {
        let t1 = Utc::now();
        let t0 = t1 - Duration::minutes(10);
        let tx_id = Uuid::new_v4();

        let server_tx = Transaction {
            id: tx_id,
            account_id: Uuid::new_v4(),
            category_id: Uuid::new_v4(),
            transfer_account_id: None,
            kind: TransactionKind::Expense,
            amount_cents: 2_500,
            merchant: "Server Updated".into(),
            note: String::new(),
            occurred_on: NaiveDate::from_ymd_opt(2026, 2, 1).unwrap(),
            status: TransactionStatus::Cleared,
            tags: vec![],
            created_at: t0,
            updated_at: t1,
            deleted_at: None,
        };

        let stale_client_tx = Transaction {
            merchant: "Stale Offline".into(),
            amount_cents: 9_900,
            updated_at: t0,
            ..server_tx.clone()
        };

        let mut snapshot = LedgerSnapshot {
            transactions: vec![server_tx],
            ..Default::default()
        };

        let applied = apply_sync_mutations(
            &mut snapshot,
            &[SyncMutation::UpsertTransaction(stale_client_tx)],
        );
        assert_eq!(applied, 0);
        assert_eq!(snapshot.transactions[0].merchant, "Server Updated");
        assert_eq!(snapshot.transactions[0].amount_cents, 2_500);
    }

    #[test]
    fn rejects_invalid_sync_mutations_atomically() {
        let now = Utc::now();
        let invalid_tx = Transaction {
            id: Uuid::new_v4(),
            account_id: Uuid::new_v4(),
            category_id: Uuid::new_v4(),
            transfer_account_id: None,
            kind: TransactionKind::Expense,
            amount_cents: -500,
            merchant: "Bad".into(),
            note: String::new(),
            occurred_on: NaiveDate::from_ymd_opt(2026, 2, 1).unwrap(),
            status: TransactionStatus::Cleared,
            tags: vec![],
            created_at: now,
            updated_at: now,
            deleted_at: None,
        };
        let mut snapshot = LedgerSnapshot::default();
        assert!(apply_sync_mutations_validated(
            &mut snapshot,
            &[SyncMutation::UpsertTransaction(invalid_tx)],
        )
        .is_err());
        assert!(snapshot.transactions.is_empty());
    }
}
