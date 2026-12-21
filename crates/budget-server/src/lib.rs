#![forbid(unsafe_code)]

pub mod error;
pub mod routes;
pub mod seed;
pub mod store;

use std::path::PathBuf;

use axum::routing::{delete, get, post, put};
use axum::Router;
use tower_http::cors::{Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;

use crate::store::LedgerStore;

/// Builds the complete Axum router for VaultFlow API and optional static PWA assets.
pub fn build_router(store: LedgerStore, static_dir: Option<PathBuf>) -> Router {
    let api = Router::new()
        .route("/health", get(routes::health))
        .route("/snapshot", get(routes::get_snapshot))
        .route("/analytics/monthly", get(routes::get_monthly_analytics))
        .route("/transactions", post(routes::create_transaction))
        .route("/transactions/:id", put(routes::update_transaction))
        .route("/transactions/:id", delete(routes::delete_transaction))
        .route("/categories", post(routes::upsert_category))
        .route("/categories/:id", put(routes::update_category))
        .route("/categories/:id", delete(routes::delete_category))
        .route("/accounts", post(routes::upsert_account))
        .route("/accounts/:id", put(routes::update_account))
        .route("/accounts/:id", delete(routes::delete_account))
        .route("/goals", post(routes::upsert_goal))
        .route("/goals/:id", put(routes::update_goal))
        .route("/goals/:id", delete(routes::delete_goal))
        .route("/recurring", post(routes::upsert_recurring_rule))
        .route("/recurring/:id", put(routes::update_recurring_rule))
        .route("/recurring/:id", delete(routes::delete_recurring_rule))
        .route(
            "/recurring/:id/materialize",
            post(routes::materialize_recurring),
        )
        .route("/settings", put(routes::update_settings))
        .route("/sync", post(routes::sync_ledger))
        .route("/export/csv", get(routes::export_csv))
        .route("/import/csv", post(routes::import_csv))
        .with_state(store);

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let mut router = Router::new()
        .nest("/api/v1", api)
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    if let Some(dir) = static_dir {
        if dir.exists() {
            let index = dir.join("index.html");
            let serve = ServeDir::new(&dir).not_found_service(ServeFile::new(index));
            router = router.fallback_service(serve);
        }
    }

    router
}
