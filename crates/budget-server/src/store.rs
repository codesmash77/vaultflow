use std::path::Path;
use std::sync::Arc;

use budget_core::LedgerSnapshot;
use chrono::Utc;
use redb::{Database, TableDefinition};

use crate::error::ApiError;
use crate::seed::default_seed_snapshot;

const LEDGER_TABLE: TableDefinition<&str, &str> = TableDefinition::new("ledger_state");
const SNAPSHOT_KEY: &str = "primary_snapshot";

/// Thread-safe ACID store backed by embedded `redb`.
#[derive(Clone)]
pub struct LedgerStore {
    db: Arc<Database>,
}

impl LedgerStore {
    /// Opens or creates the `redb` database at `path` and seeds initial data if empty.
    pub fn open(path: impl AsRef<Path>) -> Result<Self, ApiError> {
        let path_ref = path.as_ref();
        if let Some(parent) = path_ref.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| ApiError::Storage(format!("create data dir failed: {e}")))?;
            }
        }

        let db = Database::create(path_ref)
            .map_err(|e| ApiError::Storage(format!("redb open failed: {e}")))?;
        let store = Self { db: Arc::new(db) };
        store.ensure_initialized()?;
        Ok(store)
    }

    fn ensure_initialized(&self) -> Result<(), ApiError> {
        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| ApiError::Storage(e.to_string()))?;
        {
            let mut table = write_txn
                .open_table(LEDGER_TABLE)
                .map_err(|e| ApiError::Storage(e.to_string()))?;
            let existing = table
                .get(SNAPSHOT_KEY)
                .map_err(|e| ApiError::Storage(e.to_string()))?;
            if existing.is_none() {
                let seed = default_seed_snapshot();
                let json =
                    serde_json::to_string(&seed).map_err(|e| ApiError::Storage(e.to_string()))?;
                table
                    .insert(SNAPSHOT_KEY, json.as_str())
                    .map_err(|e| ApiError::Storage(e.to_string()))?;
            }
        }
        write_txn
            .commit()
            .map_err(|e| ApiError::Storage(e.to_string()))?;
        Ok(())
    }

    /// Reads the current `LedgerSnapshot` inside an ACID read transaction.
    pub fn read_snapshot(&self) -> Result<LedgerSnapshot, ApiError> {
        let read_txn = self
            .db
            .begin_read()
            .map_err(|e| ApiError::Storage(e.to_string()))?;
        let table = read_txn
            .open_table(LEDGER_TABLE)
            .map_err(|e| ApiError::Storage(e.to_string()))?;
        let raw = table
            .get(SNAPSHOT_KEY)
            .map_err(|e| ApiError::Storage(e.to_string()))?
            .ok_or_else(|| ApiError::Storage("missing primary snapshot".to_string()))?;

        let mut snapshot: LedgerSnapshot =
            serde_json::from_str(raw.value()).map_err(|e| ApiError::Storage(e.to_string()))?;
        snapshot.server_time = Utc::now();
        Ok(snapshot)
    }

    /// Applies an atomic read-modify-write update to the `LedgerSnapshot`.
    pub fn update_snapshot<F, R>(&self, mutate: F) -> Result<(LedgerSnapshot, R), ApiError>
    where
        F: FnOnce(&mut LedgerSnapshot) -> Result<R, ApiError>,
    {
        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| ApiError::Storage(e.to_string()))?;

        let (snapshot, result) = {
            let mut table = write_txn
                .open_table(LEDGER_TABLE)
                .map_err(|e| ApiError::Storage(e.to_string()))?;

            let current_json = table
                .get(SNAPSHOT_KEY)
                .map_err(|e| ApiError::Storage(e.to_string()))?
                .ok_or_else(|| ApiError::Storage("missing primary snapshot".to_string()))?
                .value()
                .to_string();

            let mut snapshot: LedgerSnapshot = serde_json::from_str(&current_json)
                .map_err(|e| ApiError::Storage(e.to_string()))?;

            let res = mutate(&mut snapshot)?;
            snapshot.server_time = Utc::now();

            let next_json =
                serde_json::to_string(&snapshot).map_err(|e| ApiError::Storage(e.to_string()))?;
            table
                .insert(SNAPSHOT_KEY, next_json.as_str())
                .map_err(|e| ApiError::Storage(e.to_string()))?;
            (snapshot, res)
        };

        write_txn
            .commit()
            .map_err(|e| ApiError::Storage(e.to_string()))?;
        Ok((snapshot, result))
    }
}
