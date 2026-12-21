use axum::body::Body;
use axum::http::{Request, StatusCode};
use budget_core::{
    Account, AccountKind, BudgetSettings, Category, CategoryKind, LedgerSnapshot, MonthlySummary,
    RecurrenceCadence, RecurringRule, SavingsGoal, SyncMutation, SyncRequest, SyncResponse,
    Transaction, TransactionKind, TransactionStatus,
};
use budget_server::build_router;
use budget_server::store::LedgerStore;
use chrono::{Datelike, Duration, NaiveDate, Utc};
use http_body_util::BodyExt;
use tempfile::tempdir;
use tower::ServiceExt;
use uuid::Uuid;

async fn json_body<T: serde::de::DeserializeOwned>(resp: axum::response::Response) -> T {
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn health_analytics_and_crud_lifecycle_work() {
    let dir = tempdir().unwrap();
    let db_path = dir.path().join("crud.redb");
    let store = LedgerStore::open(&db_path).unwrap();
    let app = build_router(store.clone(), None);

    // Health check
    let resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // Initial snapshot starts empty (zero boilerplate data)
    let snap: LedgerSnapshot = json_body(
        app.clone()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/snapshot")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert!(snap.accounts.is_empty());
    assert!(snap.transactions.is_empty());

    let now = Utc::now();
    let today = now.date_naive();

    // Create Account & Category first
    let acc = Account {
        id: Uuid::new_v4(),
        name: "Primary Checking".into(),
        kind: AccountKind::Checking,
        currency: "usd".into(),
        opening_balance_cents: 100_000,
        archived: false,
        created_at: now,
        updated_at: now,
        deleted_at: None,
    };
    let acc_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/accounts")
                .header("content-type", "application/json")
                .body(Body::from(serde_json::to_vec(&acc).unwrap()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(acc_resp.status(), StatusCode::OK);
    let saved_acc: Account = json_body(acc_resp).await;
    assert_eq!(saved_acc.currency, "USD");

    let cat = Category {
        id: Uuid::new_v4(),
        name: "Books".into(),
        icon: "book".into(),
        color: "amber".into(),
        kind: CategoryKind::Expense,
        monthly_limit_cents: Some(15_000),
        rollover_enabled: true,
        created_at: now,
        updated_at: now,
        deleted_at: None,
    };
    assert_eq!(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/categories")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&cat).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    // Invalid transaction rejected with 400
    let invalid_tx = Transaction {
        id: Uuid::new_v4(),
        account_id: saved_acc.id,
        category_id: cat.id,
        transfer_account_id: None,
        kind: TransactionKind::Expense,
        amount_cents: 0,
        merchant: "Invalid".into(),
        note: String::new(),
        occurred_on: today,
        status: TransactionStatus::Cleared,
        tags: vec![],
        created_at: now,
        updated_at: now,
        deleted_at: None,
    };
    let bad_tx_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/transactions")
                .header("content-type", "application/json")
                .body(Body::from(serde_json::to_vec(&invalid_tx).unwrap()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_tx_resp.status(), StatusCode::BAD_REQUEST);

    // Create, verify analytics, update, and delete transaction
    let valid_tx = Transaction {
        amount_cents: 3_450,
        merchant: "Local Bakery".into(),
        ..invalid_tx
    };
    let created_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/transactions")
                .header("content-type", "application/json")
                .body(Body::from(serde_json::to_vec(&valid_tx).unwrap()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(created_resp.status(), StatusCode::CREATED);
    let created: Transaction = json_body(created_resp).await;

    let month_param = format!("{:04}-{:02}", today.year(), today.month());
    let summary_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/api/v1/analytics/monthly?month={month_param}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(summary_resp.status(), StatusCode::OK);
    let summary: MonthlySummary = json_body(summary_resp).await;
    assert_eq!(summary.total_expense_cents, 3_450);

    // Invalid month rejected with 400
    let bad_month = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/analytics/monthly?month=2026-99")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_month.status(), StatusCode::BAD_REQUEST);

    let deleted_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri(format!("/api/v1/transactions/{}", created.id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(deleted_resp.status(), StatusCode::OK);
    let deleted: Transaction = json_body(deleted_resp).await;
    assert!(deleted.deleted_at.is_some());

    // Goal, Recurring, and Settings CRUD
    let goal = SavingsGoal {
        id: Uuid::new_v4(),
        name: "Hardware Fund".into(),
        target_cents: 200_000,
        saved_cents: 25_000,
        monthly_contribution_cents: 25_000,
        target_date: None,
        color: "cyan".into(),
        created_at: now,
        updated_at: now,
        deleted_at: None,
    };
    assert_eq!(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/goals")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&goal).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    assert_eq!(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/api/v1/goals/{}", goal.id))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    let rule = RecurringRule {
        id: Uuid::new_v4(),
        template_merchant: "Gym".into(),
        account_id: saved_acc.id,
        category_id: cat.id,
        kind: TransactionKind::Expense,
        amount_cents: 5_000,
        cadence: RecurrenceCadence::Monthly,
        next_run_on: today,
        auto_post: true,
        active: true,
        created_at: now,
        updated_at: now,
        deleted_at: None,
    };
    assert_eq!(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/recurring")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&rule).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    let mat_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/api/v1/recurring/{}/materialize", rule.id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(mat_resp.status(), StatusCode::OK);
    let generated: Vec<Transaction> = json_body(mat_resp).await;
    assert_eq!(generated.len(), 1);

    let settings = BudgetSettings {
        default_currency: "GBP".into(),
        month_start_day: 1,
        locale: "en-GB".into(),
        updated_at: now,
    };
    assert_eq!(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri("/api/v1/settings")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&settings).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
}

#[tokio::test]
async fn sync_lww_csv_import_export_and_spa_fallback_work() {
    let dir = tempdir().unwrap();
    let db_path = dir.path().join("sync.redb");
    let static_dir = dir.path().join("dist");
    std::fs::create_dir_all(&static_dir).unwrap();
    std::fs::write(
        static_dir.join("index.html"),
        "<html><body>VaultFlow PWA</body></html>",
    )
    .unwrap();

    let store = LedgerStore::open(&db_path).unwrap();
    let app = build_router(store.clone(), Some(static_dir));

    let t1 = Utc::now();
    let t0 = t1 - Duration::minutes(30);
    let acc_id = Uuid::new_v4();
    let cat_id = Uuid::new_v4();
    let tx_id = Uuid::new_v4();

    let acc = Account {
        id: acc_id,
        name: "Checking".into(),
        kind: AccountKind::Checking,
        currency: "USD".into(),
        opening_balance_cents: 0,
        archived: false,
        created_at: t1,
        updated_at: t1,
        deleted_at: None,
    };
    let cat = Category {
        id: cat_id,
        name: "Dining".into(),
        icon: "coffee".into(),
        color: "amber".into(),
        kind: CategoryKind::Expense,
        monthly_limit_cents: Some(30_000),
        rollover_enabled: false,
        created_at: t1,
        updated_at: t1,
        deleted_at: None,
    };
    let fresh_tx = Transaction {
        id: tx_id,
        account_id: acc_id,
        category_id: cat_id,
        transfer_account_id: None,
        kind: TransactionKind::Expense,
        amount_cents: 4_299,
        merchant: "Fresh Offline Coffee".into(),
        note: "Sync v1".into(),
        occurred_on: NaiveDate::from_ymd_opt(2026, 2, 12).unwrap(),
        status: TransactionStatus::Cleared,
        tags: vec![],
        created_at: t1,
        updated_at: t1,
        deleted_at: None,
    };
    let req1 = SyncRequest {
        client_id: "client-a".into(),
        last_synced_at: None,
        mutations: vec![
            SyncMutation::UpsertAccount(acc),
            SyncMutation::UpsertCategory(cat),
            SyncMutation::UpsertTransaction(fresh_tx.clone()),
        ],
    };
    let res1: SyncResponse = json_body(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/sync")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&req1).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(res1.applied_count, 3);

    // Reject stale overwrite via LWW
    let stale_tx = Transaction {
        merchant: "Stale Client B".into(),
        amount_cents: 9_999,
        updated_at: t0,
        ..fresh_tx
    };
    let req2 = SyncRequest {
        client_id: "client-b".into(),
        last_synced_at: None,
        mutations: vec![SyncMutation::UpsertTransaction(stale_tx)],
    };
    let res2: SyncResponse = json_body(
        app.clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/sync")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&req2).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(res2.applied_count, 0);
    assert_eq!(
        res2.delta
            .transactions
            .iter()
            .find(|t| t.id == tx_id)
            .unwrap()
            .merchant,
        "Fresh Offline Coffee"
    );

    // Export CSV and Import CSV back
    let csv_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/export/csv")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(csv_resp.status(), StatusCode::OK);
    let csv_bytes = csv_resp.into_body().collect().await.unwrap().to_bytes();
    let csv_text = String::from_utf8(csv_bytes.to_vec()).unwrap();
    assert!(csv_text.contains("Fresh Offline Coffee"));

    let import_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/import/csv")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::json!({
                        "csv": format!(
                            "id,occurred_on,kind,merchant,category,account,amount,currency,status,note\n{},2026-02-14,Expense,CSV Imported Ramen,Dining,Checking,-22.50,USD,Cleared,Dinner",
                            Uuid::new_v4()
                        )
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(import_resp.status(), StatusCode::OK);

    // Static SPA fallback serves index.html
    let spa_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/budgets")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(spa_resp.status(), StatusCode::OK);
    let spa_body = spa_resp.into_body().collect().await.unwrap().to_bytes();
    assert!(String::from_utf8(spa_body.to_vec())
        .unwrap()
        .contains("VaultFlow PWA"));

    // Verify redb durability across reopen
    drop(app);
    drop(store);
    let reopened = LedgerStore::open(&db_path).unwrap();
    let persisted = reopened.read_snapshot().unwrap();
    assert!(persisted
        .transactions
        .iter()
        .any(|t| t.merchant == "CSV Imported Ramen"));
}
