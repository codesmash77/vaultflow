# Technical Requirements Document (TRD) — VaultFlow

**Version:** 1.0
**Target Stack:** Rust (`budget-core` + `budget-server` via Axum & redb) · React 18 + TypeScript + Vite PWA (`vite-plugin-pwa`) · Aceternity UI · Tremor · shadcn/ui

---

## 1. System Objectives & Scope

VaultFlow is an offline-first Progressive Web App for personal and household budgeting. It combines:
1. **Deterministic Rust Domain Core (`crates/budget-core`)**: Exact integer-cent accounting, envelope budget tracking with optional rollover, cashflow & burn-rate projections, recurring rule scheduling, savings goal tracking, CSV import/export, and conflict-free LWW sync merging.
2. **Embedded Rust API & Static PWA Server (`crates/budget-server`)**: An `axum` HTTP service backed by pure-Rust ACID embedded storage (`redb`) that exposes REST + batch-sync endpoints and serves the compiled PWA bundle.
3. **Installable Offline-First Frontend (`frontend/`)**: A dark-mode-first fintech dashboard built strictly with **shadcn/ui** (interactive controls), **Tremor** (charts/telemetry), and **Aceternity UI** (hero atmosphere, bento surfaces, floating dock, animated metrics), backed by IndexedDB and a Service Worker.

---

## 2. Functional Requirements

### 2.1 Core Entities & Data Model

All entities use client-generated UUIDv4 identifiers, UTC RFC 3339 timestamps (`created_at`, `updated_at`), and soft-delete tombstones (`deleted_at: Option<DateTime<Utc>>`) to support offline synchronization.

| Entity | Key Fields | Constraints / Notes |
| --- | --- | --- |
| **Account** | `id`, `name`, `kind` (`Checking \| Current \| Savings \| Credit \| Cash \| Investment`), `currency` (ISO 4217), `opening_balance_cents: i64`, `archived: bool` | Balance = `opening_balance_cents + sum(posted non-deleted transactions)` |
| **Category** | `id`, `name`, `icon`, `color`, `kind` (`Expense \| Income`), `monthly_limit_cents: Option<i64>`, `rollover_enabled: bool` | `monthly_limit_cents >= 0` when set |
| **Transaction** | `id`, `account_id`, `category_id`, `transfer_account_id: Option<Uuid>`, `kind` (`Expense \| Income \| Transfer`), `amount_cents: i64`, `merchant`, `note`, `occurred_on` (`YYYY-MM-DD`), `status` (`Cleared \| Pending`), `tags: Vec<String>` | `amount_cents > 0` (sign derived from `kind` when computing cashflow) |
| **RecurringRule** | `id`, `template_merchant`, `account_id`, `category_id`, `kind`, `amount_cents`, `cadence` (`Daily \| Weekly \| Biweekly \| Monthly \| Yearly`), `next_run_on`, `auto_post: bool`, `active: bool` | Materializes due occurrences idempotently |
| **SavingsGoal** | `id`, `name`, `target_cents: i64`, `saved_cents: i64`, `monthly_contribution_cents: i64`, `target_date: Option<NaiveDate>`, `color` | Computes progress % and estimated months to target |
| **BudgetSettings** | `default_currency`, `month_start_day` (1–28), `locale` | Controls fiscal month boundaries |

### 2.2 Financial & Analytical Computations (`budget-core`)
- **Monthly Summary (`compute_monthly_summary`)**: Computes total income, total expenses, net savings, savings rate (basis points), daily spend series, and category envelope utilization (`spent_cents`, `limit_cents`, `rollover_cents`, `remaining_cents`, `projected_cents`, `status: OnTrack | Warning | OverBudget`).
- **Burn-Rate Projection**: `projected_cents = (spent_so_far * days_in_month) / elapsed_days_in_month` (integer floor/round-half-up arithmetic).
- **Anomaly & Velocity Alerts**: Flags categories exceeding 80% of budget before 60% of the month has elapsed, or exceeding 100% of envelope limit.
- **CSV Import & Export**: RFC 4180 compliant export and tolerant import with header normalization and integer-cent decimal parsing (never via `f64`).

---

## 3. HTTP REST & Sync API Contract (`/api/v1`)

All endpoints return `application/json`. Errors follow a consistent `{ "error": { "code": string, "message": string } }` envelope.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Liveness, server timestamp, storage status, core version |
| `GET` | `/api/v1/snapshot` | Full hydrated ledger snapshot (`accounts`, `categories`, `transactions`, `recurring_rules`, `goals`, `settings`, `server_time`) |
| `GET` | `/api/v1/analytics/monthly?month=YYYY-MM` | Server-computed `MonthlySummary` from `budget-core` |
| `POST` | `/api/v1/transactions` | Create a transaction (`201 Created`) |
| `PUT` | `/api/v1/transactions/:id` | Update a transaction (`200 OK`) |
| `DELETE` | `/api/v1/transactions/:id` | Soft-delete (tombstone) a transaction (`200 OK`) |
| `POST` | `/api/v1/categories` | Create/upsert a budget category |
| `PUT` | `/api/v1/categories/:id` | Update category limit/rollover |
| `DELETE` | `/api/v1/categories/:id` | Soft-delete category |
| `POST` | `/api/v1/accounts` | Create/upsert an account |
| `PUT` | `/api/v1/accounts/:id` | Update an account |
| `DELETE` | `/api/v1/accounts/:id` | Soft-delete an account |
| `POST` | `/api/v1/goals` | Create/update a savings goal |
| `PUT` | `/api/v1/goals/:id` | Update a savings goal |
| `DELETE` | `/api/v1/goals/:id` | Soft-delete a savings goal |
| `POST` | `/api/v1/recurring` | Create/update a recurring rule |
| `PUT` | `/api/v1/recurring/:id` | Update a recurring rule |
| `DELETE` | `/api/v1/recurring/:id` | Soft-delete a recurring rule |
| `POST` | `/api/v1/recurring/:id/materialize` | Generate due transactions up to today |
| `PUT` | `/api/v1/settings` | Update workspace currency, month start day, and locale |
| `POST` | `/api/v1/sync` | Idempotent delta sync: accepts `{ client_id, last_synced_at, mutations[] }`, applies LWW per entity `updated_at`, returns `{ server_time, applied_count, delta }` |
| `GET` | `/api/v1/export/csv` | Downloads full transaction ledger as CSV |
| `POST` | `/api/v1/import/csv` | Parses and imports CSV transactions into the ledger |

---

## 4. Non-Functional Requirements (NFRs)

| Dimension | Requirement |
| --- | --- |
| **Offline Availability** | 100% of read, filter, chart rendering, and CRUD mutations work offline via Service Worker + IndexedDB (`vaultflow-db`). |
| **Zero Precision Loss** | 100% integer minor-unit math (`i64`) in Rust and TypeScript; zero floating-point summation errors. |
| **Performance** | Cold PWA shell load < 1.5s on local cache; API p99 latency < 15ms for 10,000 transactions in `redb`. |
| **Security & Safety** | `#![forbid(unsafe_code)]` in Rust crates; strict CORS configuration; input validation on amounts, dates, and ISO currencies; no `eval` or unsafe inline scripts. |
| **PWA Installability** | Valid `manifest.webmanifest`, 192x192 & 512x512 maskable icons, `display: standalone`, offline Workbox caching strategy. |
| **Accessibility** | Keyboard-navigable dialogs/tabs via Radix/shadcn, WCAG AA contrast, `prefers-reduced-motion` support. |

Current is a distinct explicitly selected account type. Checking remains the creation default; no existing account is automatically renamed or reclassified. Transaction CSV remains transaction-only and does not encode account type; use exact JSON backup for account metadata. Older JSON restore validators and backend enum readers reject Current; deploy compatible backend before using the new type in synced mode.
