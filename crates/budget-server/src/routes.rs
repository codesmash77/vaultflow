use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use budget_core::{
    apply_sync_mutations_validated, compute_monthly_summary, compute_sync_delta,
    export_transactions_csv, import_transactions_csv, materialize_due_transactions,
    validate_account, validate_category, validate_goal, validate_recurring_rule, validate_settings,
    validate_transaction, Account, BudgetSettings, Category, CsvImportResult, LedgerSnapshot,
    MonthlySummary, RecurringRule, SavingsGoal, SyncRequest, SyncResponse, Transaction,
};
use chrono::{Datelike, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::ApiError;
use crate::store::LedgerStore;

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub service: &'static str,
    pub version: &'static str,
    pub storage: &'static str,
    pub server_time: chrono::DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct MonthlyQuery {
    pub month: Option<String>,
}

#[derive(Deserialize)]
pub struct CsvImportPayload {
    pub csv: String,
    pub default_account_id: Option<Uuid>,
    pub fallback_category_id: Option<Uuid>,
}

pub async fn health(State(store): State<LedgerStore>) -> Result<Json<HealthResponse>, ApiError> {
    // Verify redb store is readable
    let _ = store.read_snapshot()?;
    Ok(Json(HealthResponse {
        status: "ok",
        service: "vaultflow-budget-server",
        version: env!("CARGO_PKG_VERSION"),
        storage: "redb",
        server_time: Utc::now(),
    }))
}

pub async fn get_snapshot(
    State(store): State<LedgerStore>,
) -> Result<Json<LedgerSnapshot>, ApiError> {
    let snapshot = store.read_snapshot()?;
    Ok(Json(snapshot))
}

pub async fn get_monthly_analytics(
    State(store): State<LedgerStore>,
    Query(query): Query<MonthlyQuery>,
) -> Result<Json<MonthlySummary>, ApiError> {
    let snapshot = store.read_snapshot()?;
    let today = Utc::now().date_naive();
    let (year, month) = if let Some(m) = query.month {
        let mut parts = m.split('-');
        let y = parts
            .next()
            .and_then(|s| s.parse::<i32>().ok())
            .ok_or_else(|| ApiError::BadRequest("month must be YYYY-MM".to_string()))?;
        let mo = parts
            .next()
            .and_then(|s| s.parse::<u32>().ok())
            .ok_or_else(|| ApiError::BadRequest("month must be YYYY-MM".to_string()))?;
        if parts.next().is_some() {
            return Err(ApiError::BadRequest("month must be YYYY-MM".to_string()));
        }
        (y, mo)
    } else {
        (today.year(), today.month())
    };

    let summary = compute_monthly_summary(&snapshot, year, month, today)?;
    Ok(Json(summary))
}

pub async fn create_transaction(
    State(store): State<LedgerStore>,
    Json(mut tx): Json<Transaction>,
) -> Result<(StatusCode, Json<Transaction>), ApiError> {
    validate_transaction(&tx)?;
    let now = Utc::now();
    if tx.id.is_nil() {
        tx.id = Uuid::new_v4();
    }
    tx.updated_at = now;

    let (_, saved) = store.update_snapshot(|snap| {
        if !snap
            .accounts
            .iter()
            .any(|a| a.id == tx.account_id && a.deleted_at.is_none())
        {
            return Err(ApiError::BadRequest(format!(
                "account {} does not exist",
                tx.account_id
            )));
        }
        if let Some(dest) = tx.transfer_account_id {
            if !snap
                .accounts
                .iter()
                .any(|a| a.id == dest && a.deleted_at.is_none())
            {
                return Err(ApiError::BadRequest(format!(
                    "transfer_account_id {dest} does not exist"
                )));
            }
        }
        if let Some(existing) = snap.transactions.iter_mut().find(|t| t.id == tx.id) {
            tx.created_at = existing.created_at;
            *existing = tx.clone();
        } else {
            tx.created_at = now;
            snap.transactions.push(tx.clone());
        }
        Ok(tx)
    })?;

    Ok((StatusCode::CREATED, Json(saved)))
}

pub async fn update_transaction(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
    Json(mut tx): Json<Transaction>,
) -> Result<Json<Transaction>, ApiError> {
    validate_transaction(&tx)?;
    tx.id = id;
    tx.updated_at = Utc::now();

    let (_, saved) = store.update_snapshot(|snap| {
        let existing = snap
            .transactions
            .iter_mut()
            .find(|t| t.id == id && t.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("transaction {id}")))?;
        tx.created_at = existing.created_at;
        *existing = tx.clone();
        Ok(tx)
    })?;

    Ok(Json(saved))
}

pub async fn delete_transaction(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<Transaction>, ApiError> {
    let now = Utc::now();
    let (_, deleted) = store.update_snapshot(|snap| {
        let existing = snap
            .transactions
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| ApiError::NotFound(format!("transaction {id}")))?;
        existing.deleted_at = Some(now);
        existing.updated_at = now;
        Ok(existing.clone())
    })?;

    Ok(Json(deleted))
}

pub async fn upsert_category(
    State(store): State<LedgerStore>,
    Json(mut category): Json<Category>,
) -> Result<Json<Category>, ApiError> {
    validate_category(&category)?;
    let now = Utc::now();
    if category.id.is_nil() {
        category.id = Uuid::new_v4();
    }
    category.updated_at = now;

    let (_, saved) = store.update_snapshot(|snap| {
        if let Some(existing) = snap.categories.iter_mut().find(|c| c.id == category.id) {
            category.created_at = existing.created_at;
            *existing = category.clone();
        } else {
            category.created_at = now;
            snap.categories.push(category.clone());
        }
        Ok(category)
    })?;

    Ok(Json(saved))
}

pub async fn update_category(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
    Json(mut category): Json<Category>,
) -> Result<Json<Category>, ApiError> {
    validate_category(&category)?;
    category.id = id;
    category.updated_at = Utc::now();
    let (_, saved) = store.update_snapshot(|snap| {
        let existing = snap
            .categories
            .iter_mut()
            .find(|c| c.id == id && c.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("category {id}")))?;
        category.created_at = existing.created_at;
        *existing = category.clone();
        Ok(category)
    })?;
    Ok(Json(saved))
}

pub async fn delete_category(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<Category>, ApiError> {
    let now = Utc::now();
    let (_, deleted) = store.update_snapshot(|snap| {
        let existing = snap
            .categories
            .iter_mut()
            .find(|c| c.id == id)
            .ok_or_else(|| ApiError::NotFound(format!("category {id}")))?;
        existing.deleted_at = Some(now);
        existing.updated_at = now;
        Ok(existing.clone())
    })?;
    Ok(Json(deleted))
}

pub async fn upsert_account(
    State(store): State<LedgerStore>,
    Json(mut account): Json<Account>,
) -> Result<Json<Account>, ApiError> {
    account.currency = account.currency.trim().to_ascii_uppercase();
    validate_account(&account)?;
    let now = Utc::now();
    if account.id.is_nil() {
        account.id = Uuid::new_v4();
    }
    account.updated_at = now;

    let (_, saved) = store.update_snapshot(|snap| {
        if let Some(existing) = snap.accounts.iter_mut().find(|a| a.id == account.id) {
            account.created_at = existing.created_at;
            *existing = account.clone();
        } else {
            account.created_at = now;
            snap.accounts.push(account.clone());
        }
        Ok(account)
    })?;
    Ok(Json(saved))
}

pub async fn update_account(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
    Json(mut account): Json<Account>,
) -> Result<Json<Account>, ApiError> {
    account.currency = account.currency.trim().to_ascii_uppercase();
    validate_account(&account)?;
    account.id = id;
    account.updated_at = Utc::now();

    let (_, saved) = store.update_snapshot(|snap| {
        let existing = snap
            .accounts
            .iter_mut()
            .find(|a| a.id == id && a.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("account {id}")))?;
        account.created_at = existing.created_at;
        *existing = account.clone();
        Ok(account)
    })?;
    Ok(Json(saved))
}

pub async fn delete_account(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<Account>, ApiError> {
    let now = Utc::now();
    let (_, deleted) = store.update_snapshot(|snap| {
        let existing = snap
            .accounts
            .iter_mut()
            .find(|a| a.id == id)
            .ok_or_else(|| ApiError::NotFound(format!("account {id}")))?;
        existing.deleted_at = Some(now);
        existing.updated_at = now;
        Ok(existing.clone())
    })?;
    Ok(Json(deleted))
}

pub async fn upsert_goal(
    State(store): State<LedgerStore>,
    Json(mut goal): Json<SavingsGoal>,
) -> Result<Json<SavingsGoal>, ApiError> {
    validate_goal(&goal)?;
    let now = Utc::now();
    if goal.id.is_nil() {
        goal.id = Uuid::new_v4();
    }
    goal.updated_at = now;

    let (_, saved) = store.update_snapshot(|snap| {
        if let Some(existing) = snap.goals.iter_mut().find(|g| g.id == goal.id) {
            goal.created_at = existing.created_at;
            *existing = goal.clone();
        } else {
            goal.created_at = now;
            snap.goals.push(goal.clone());
        }
        Ok(goal)
    })?;
    Ok(Json(saved))
}

pub async fn update_goal(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
    Json(mut goal): Json<SavingsGoal>,
) -> Result<Json<SavingsGoal>, ApiError> {
    validate_goal(&goal)?;
    goal.id = id;
    goal.updated_at = Utc::now();

    let (_, saved) = store.update_snapshot(|snap| {
        let existing = snap
            .goals
            .iter_mut()
            .find(|g| g.id == id && g.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("goal {id}")))?;
        goal.created_at = existing.created_at;
        *existing = goal.clone();
        Ok(goal)
    })?;
    Ok(Json(saved))
}

pub async fn delete_goal(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<SavingsGoal>, ApiError> {
    let now = Utc::now();
    let (_, deleted) = store.update_snapshot(|snap| {
        let existing = snap
            .goals
            .iter_mut()
            .find(|g| g.id == id)
            .ok_or_else(|| ApiError::NotFound(format!("goal {id}")))?;
        existing.deleted_at = Some(now);
        existing.updated_at = now;
        Ok(existing.clone())
    })?;
    Ok(Json(deleted))
}

pub async fn upsert_recurring_rule(
    State(store): State<LedgerStore>,
    Json(mut rule): Json<RecurringRule>,
) -> Result<Json<RecurringRule>, ApiError> {
    validate_recurring_rule(&rule)?;
    let now = Utc::now();
    if rule.id.is_nil() {
        rule.id = Uuid::new_v4();
    }
    rule.updated_at = now;

    let (_, saved) = store.update_snapshot(|snap| {
        if let Some(existing) = snap.recurring_rules.iter_mut().find(|r| r.id == rule.id) {
            rule.created_at = existing.created_at;
            *existing = rule.clone();
        } else {
            rule.created_at = now;
            snap.recurring_rules.push(rule.clone());
        }
        Ok(rule)
    })?;
    Ok(Json(saved))
}

pub async fn update_recurring_rule(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
    Json(mut rule): Json<RecurringRule>,
) -> Result<Json<RecurringRule>, ApiError> {
    validate_recurring_rule(&rule)?;
    rule.id = id;
    rule.updated_at = Utc::now();

    let (_, saved) = store.update_snapshot(|snap| {
        let existing = snap
            .recurring_rules
            .iter_mut()
            .find(|r| r.id == id && r.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("recurring rule {id}")))?;
        rule.created_at = existing.created_at;
        *existing = rule.clone();
        Ok(rule)
    })?;
    Ok(Json(saved))
}

pub async fn delete_recurring_rule(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<RecurringRule>, ApiError> {
    let now = Utc::now();
    let (_, deleted) = store.update_snapshot(|snap| {
        let existing = snap
            .recurring_rules
            .iter_mut()
            .find(|r| r.id == id)
            .ok_or_else(|| ApiError::NotFound(format!("recurring rule {id}")))?;
        existing.deleted_at = Some(now);
        existing.updated_at = now;
        Ok(existing.clone())
    })?;
    Ok(Json(deleted))
}

pub async fn materialize_recurring(
    State(store): State<LedgerStore>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<Transaction>>, ApiError> {
    let now = Utc::now();
    let today = now.date_naive();
    let (_, created) = store.update_snapshot(|snap| {
        let rule = snap
            .recurring_rules
            .iter_mut()
            .find(|r| r.id == id && r.deleted_at.is_none())
            .ok_or_else(|| ApiError::NotFound(format!("recurring rule {id}")))?;
        let txs = materialize_due_transactions(rule, today, now);
        snap.transactions.extend(txs.clone());
        Ok(txs)
    })?;
    Ok(Json(created))
}

pub async fn update_settings(
    State(store): State<LedgerStore>,
    Json(mut settings): Json<BudgetSettings>,
) -> Result<Json<BudgetSettings>, ApiError> {
    settings.default_currency = settings.default_currency.trim().to_ascii_uppercase();
    validate_settings(&settings)?;
    settings.updated_at = Utc::now();

    let (_, saved) = store.update_snapshot(|snap| {
        snap.settings = settings.clone();
        Ok(settings)
    })?;
    Ok(Json(saved))
}

pub async fn sync_ledger(
    State(store): State<LedgerStore>,
    Json(req): Json<SyncRequest>,
) -> Result<Json<SyncResponse>, ApiError> {
    let (snapshot, applied_count) = store.update_snapshot(|snap| {
        let applied_ids = apply_sync_mutations_validated(snap, &req.mutations)?;
        Ok(applied_ids.len())
    })?;

    let delta = compute_sync_delta(&snapshot, req.last_synced_at);
    Ok(Json(SyncResponse {
        server_time: snapshot.server_time,
        applied_count,
        delta,
    }))
}

pub async fn export_csv(State(store): State<LedgerStore>) -> Result<Response, ApiError> {
    let snapshot = store.read_snapshot()?;
    let csv = export_transactions_csv(&snapshot);
    let mut resp = csv.into_response();
    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/csv; charset=utf-8"),
    );
    resp.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"vaultflow-ledger.csv\""),
    );
    Ok(resp)
}

pub async fn import_csv(
    State(store): State<LedgerStore>,
    Json(payload): Json<CsvImportPayload>,
) -> Result<Json<CsvImportResult>, ApiError> {
    let now = Utc::now();
    let (_, result) = store.update_snapshot(|snap| {
        let default_account_id = payload
            .default_account_id
            .or_else(|| {
                snap.accounts
                    .iter()
                    .find(|a| a.deleted_at.is_none() && !a.archived)
                    .map(|a| a.id)
            })
            .ok_or_else(|| ApiError::BadRequest("no active account available".to_string()))?;

        let fallback_category_id = payload
            .fallback_category_id
            .or_else(|| {
                snap.categories
                    .iter()
                    .find(|c| c.deleted_at.is_none())
                    .map(|c| c.id)
            })
            .ok_or_else(|| ApiError::BadRequest("no active category available".to_string()))?;

        let category_lookup: HashMap<String, Uuid> = snap
            .categories
            .iter()
            .filter(|c| c.deleted_at.is_none())
            .map(|c| (c.name.to_ascii_lowercase(), c.id))
            .collect();

        let res = import_transactions_csv(
            &payload.csv,
            default_account_id,
            fallback_category_id,
            &category_lookup,
            now,
        );

        for tx in &res.imported {
            if let Some(existing) = snap.transactions.iter_mut().find(|t| t.id == tx.id) {
                *existing = tx.clone();
            } else {
                snap.transactions.push(tx.clone());
            }
        }
        Ok(res)
    })?;

    Ok(Json(result))
}
