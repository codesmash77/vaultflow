//! VaultFlow pure-Rust financial domain engine.
//!
//! All monetary calculations operate strictly in integer minor units (`i64` cents)
//! to prevent floating-point drift across native server and WASM/offline execution.

#![forbid(unsafe_code)]

pub mod analytics;
pub mod csv_io;
pub mod error;
pub mod models;
pub mod money;
pub mod recurring;
pub mod sync;
pub mod validate;

#[cfg(feature = "wasm")]
pub mod wasm;

pub use analytics::{
    compute_account_balance, compute_goal_projection, compute_monthly_summary, detect_budget_alerts,
};
pub use csv_io::{export_transactions_csv, import_transactions_csv, CsvImportResult};
pub use error::DomainError;
pub use models::*;
pub use money::{format_cents, parse_decimal_to_cents};
pub use recurring::{advance_date, materialize_due_transactions};
pub use sync::{
    apply_sync_mutations, apply_sync_mutations_validated, compute_sync_delta, SyncDelta,
    SyncMutation, SyncRequest, SyncResponse,
};
pub use validate::{
    validate_account, validate_category, validate_currency_code, validate_goal,
    validate_recurring_rule, validate_settings, validate_transaction,
};
