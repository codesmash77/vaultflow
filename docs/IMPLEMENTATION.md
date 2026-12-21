# Implementation Blueprint (IMPLEMENTATION.md) — VaultFlow

This document specifies the exact module structure, crate interfaces, offline database layout, and build wiring for **VaultFlow**.

---

## 1. Crate 1: `crates/budget-core`

Pure-Rust financial domain & analytics library (`#![forbid(unsafe_code)]`, optional `wasm` feature).

### Modules
- `src/models.rs`:
  - `Account`, `AccountKind`
  - `Category`, `CategoryKind`
  - `Transaction`, `TransactionKind`, `TransactionStatus`
  - `RecurringRule`, `RecurrenceCadence`
  - `SavingsGoal`
  - `BudgetSettings`
  - `LedgerSnapshot` (complete state container)
- `src/money.rs`:
  - `parse_decimal_to_cents(input: &str) -> Result<i64, DomainError>` — exact string parser (handles `-`, `$`, commas, up to 2 fractional digits; zero `f64`).
  - `format_cents(cents: i64, currency: &str) -> String`
- `src/analytics.rs`:
  - `compute_account_balance(account: &Account, txs: &[Transaction]) -> i64`
  - `compute_monthly_summary(snapshot: &LedgerSnapshot, year: i32, month: u32, today: NaiveDate) -> MonthlySummary`
  - `compute_goal_projection(goal: &SavingsGoal) -> GoalProjection`
  - `detect_budget_alerts(summary: &MonthlySummary, elapsed_ratio_bps: i64) -> Vec<BudgetAlert>`
- `src/recurring.rs`:
  - `advance_date(date: NaiveDate, cadence: RecurrenceCadence) -> NaiveDate`
  - `materialize_due_transactions(rule: &mut RecurringRule, up_to: NaiveDate, now: DateTime<Utc>) -> Vec<Transaction>`
- `src/csv_io.rs`:
  - `export_transactions_csv(snapshot: &LedgerSnapshot) -> String`
  - `import_transactions_csv(csv_text: &str, default_account_id: Uuid, fallback_category_id: Uuid, currency: &str, now: DateTime<Utc>) -> CsvImportResult`
- `src/sync.rs`:
  - `SyncMutation`, `SyncRequest`, `SyncResponse`, `SyncDelta`
  - `apply_sync_mutations(snapshot: &mut LedgerSnapshot, mutations: &[SyncMutation]) -> Vec<Uuid>` — deterministic Last-Write-Wins merge by `updated_at` with UUID tie-break.
- `src/wasm.rs` (gated by `#[cfg(feature = "wasm")]`):
  - Exposes `compute_monthly_summary_json` and `parse_money_cents` to JS via `wasm-bindgen`.

---

## 2. Crate 2: `crates/budget-server`

Axum 0.7 HTTP server + `redb` embedded ACID key-value persistence + static PWA delivery.

### Modules
- `src/store.rs`:
  - `LedgerStore` wrapping `redb::Database` (`TABLE: TableDefinition<&str, &str>` storing serialized JSON snapshot + an empty default ledgering when empty on first run).
  - Atomic read/write transactions (`begin_read`, `begin_write`).
- `src/routes.rs`:
  - `GET /api/v1/health`
  - `GET /api/v1/snapshot`
  - `GET /api/v1/analytics/monthly`
  - CRUD handlers for `/transactions`, `/categories`, `/accounts`, `/goals`, `/recurring`
  - `POST /api/v1/sync`
  - `GET /api/v1/export/csv`
  - Static asset fallback serving `frontend/dist` (`tower_http::services::ServeDir` + SPA `index.html` fallback) when `frontend/dist` exists.
- `src/error.rs`:
  - Maps `DomainError` and storage errors to structured HTTP status codes (`400`, `404`, `500`) with JSON error body.
- `src/main.rs`:
  - Initializes tracing, opens `./data/vaultflow.redb` (configurable via `VAULTFLOW_DB_PATH`), configures CORS, binds `VAULTFLOW_ADDR` (default `127.0.0.1:8080`).

---

## 3. Frontend PWA (`frontend/`)

### Key Files
- `vite.config.ts`:
  - React plugin + `VitePWA` (`registerType: 'autoUpdate'`, `manifest` metadata, Workbox runtime caching for `/api/v1/*` with `NetworkFirst` fallback and static app shell precaching).
- `tailwind.config.ts`:
  - Tailwind v3.4 configured for both **shadcn/ui** CSS variable tokens AND **Tremor** (`@tremor/react` safelist + tremor color tokens) AND **Aceternity UI** keyframe animations (`spotlight`, `aurora`).
- `src/types/budget.ts`: Exact TypeScript mirror of `budget-core` DTOs using `number` strictly for integer cents (`*_cents`).
- `src/lib/money.ts`: Deterministic integer-cent parser & `Intl.NumberFormat` formatter.
- `src/lib/analytics.ts`: Deterministic offline calculation engine mirroring `budget-core::analytics` (plus optional WASM loader hook `src/lib/wasm-bridge.ts`).
- `src/lib/offline-db.ts`: IndexedDB persistence (`vaultflow-db`) storing `snapshot` and `outbox` mutations.
- `src/lib/api.ts`: Typed HTTP client for `budget-server` with offline detection & graceful fallback.
- `src/hooks/useBudgetStore.ts`: Reactive state store unifying optimistic IndexedDB writes, automatic background sync on `online`, recurring materialization, CSV export/import, and monthly analytics memoization.
- `src/components/aceternity/*`: `AuroraBackground`, `Spotlight`, `BentoGrid`, `CardSpotlight`, `HoverBorderGradient`, `FloatingDock`, `AnimatedNumber`.
- `src/components/ui/*`: `shadcn/ui` components (`button`, `card`, `dialog`, `input`, `label`, `select`, `tabs`, `badge`, `switch`, `progress`, `separator`, `tooltip`).
- `src/components/dashboard/*` & `src/components/views/*`: Tremor-powered charts and view panels (`OverviewView`, `LedgerView`, `BudgetsView`, `PlanningView`, `TransactionDialog`, `CsvImportDialog`).

---

## 4. Implementation Milestones

1. **Milestone 1 — Docs & Workspace Scaffold**: Author all 6 documentation files (`AGENTS.md`, `README.md`, `TRD.md`, `APP_FLOW.md`, `FRONTEND.md`, `IMPLEMENTATION.md`, `TESTING.md`) + Rust workspace `Cargo.toml`.
2. **Milestone 2 — `budget-core` Engine**: Implement integer money parser, models, monthly analytics, rollover, recurring scheduler, CSV import/export, LWW sync, and comprehensive unit tests.
3. **Milestone 3 — `budget-server` API**: Implement `redb` ACID store, Axum REST + `/sync` endpoints, CSV export route, static PWA serving, and HTTP integration tests.
4. **Milestone 4 — React PWA Frontend**: Configure Vite PWA, Tailwind tokens for Tremor + shadcn/ui + Aceternity UI, IndexedDB offline engine, and all 4 views + dialogs.
5. **Milestone 5 — Verification**: Run TypeScript checks, ESLint, Vitest unit tests (money, offline analytics, sync queue, UI), Vite PWA production build, and Rust workspace verification (`cargo test`, `clippy`).
