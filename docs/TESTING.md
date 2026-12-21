# Testing & Verification Strategy (TESTING.md) — VaultFlow

This document defines the multi-layer test pyramid and release gates for **VaultFlow**.

---

## 1. Test Pyramid

| Layer | Scope | Tooling | Location |
| --- | --- | --- | --- |
| **Rust Unit Tests** | Money parsing (`i64`), rollover math, burn-rate projection, recurring dates, CSV import/export, LWW sync conflict resolution | `cargo test -p budget-core` | `crates/budget-core/src/**` |
| **Rust API Integration Tests** | Axum router, `redb` ACID persistence, CRUD round-trips, `/api/v1/sync` conflict convergence, CSV HTTP headers | `cargo test -p budget-server` | `crates/budget-server/tests/api_tests.rs` |
| **Frontend Unit & Parity Tests** | Integer money parser/formatter, offline monthly analytics parity with `budget-core`, IndexedDB/outbox sync state transitions, component rendering | `vitest` + `@testing-library/react` | `frontend/src/**/*.test.ts(x)` |
| **Static Type & Lint Gates** | Strict TypeScript compilation, ESLint rules, `cargo clippy -- -D warnings`, `cargo fmt --check` | `tsc`, `eslint`, `clippy`, `rustfmt` | Workspace-wide |
| **PWA Production Build Check** | Service Worker generation (`sw.js`), `manifest.webmanifest`, asset bundling | `vite build` | `frontend/dist/` |

---

## 2. Critical Test Scenarios (Mandatory Coverage)

### 2.1 Rust `budget-core`
1. **Zero Floating-Point Drift**:
   - Parsing `"0.10"`, `"0.20"`, `"1,234.56"`, `"-42.5"` yields exact `10`, `20`, `123456`, `-4250` cents; rejects `"12.345"`, `""`, `"abc"`.
2. **Envelope Rollover & Burn-Rate Alerts**:
   - Unused limit from month `M-1` carries into `effective_limit` of month `M` only when `rollover_enabled == true`.
   - Burn-rate alerts fire when `utilization >= 80%` early in the month or `> 100%`.
3. **Recurring Materialization Idempotency**:
   - Running `materialize_due_transactions` twice for the same date produces transactions once and advances `next_run_on` accurately (including month-end clamping e.g. Jan 31 -> Feb 28/29).
4. **Sync LWW Conflict Convergence**:
   - Older client mutation (`updated_at < server.updated_at`) does not overwrite newer server state and returns the newer entity in `SyncDelta`.
   - Tombstone (`deleted_at = Some(...)`) with newer timestamp suppresses active records.
5. **CSV Round-Trip**:
   - Exported CSV re-imports with identical `amount_cents`, `kind`, `occurred_on`, and escaped quotes/commas in `merchant` and `note`.

### 2.2 Rust `budget-server`
1. `GET /api/v1/health` returns `200 OK` with `"status": "ok"`.
2. `POST /api/v1/transactions` -> `GET /api/v1/snapshot` persists across `LedgerStore` reopen (`redb` durability).
3. `POST /api/v1/sync` applies new mutations, rejects stale overwrites via LWW, and returns deltas.
4. `GET /api/v1/export/csv` returns `text/csv` attachment.

### 2.3 Frontend (`Vitest` + `Testing Library`)
1. `parseMoneyToCents` & `formatCents` handle negative values, commas, invalid inputs, and multi-currency codes accurately.
2. `computeMonthlySummary` matches `budget-core` expected totals for income, expense, transfers (excluded from expense/income cashflow), rollover, and savings goal ETAs.
3. Offline mutation queue (`outbox`) appends changes when offline and reconciles cleanly when sync succeeds.
4. Core UI components (`OverviewView`, `TransactionDialog`) render Tremor charts, shadcn controls, and Aceternity containers cleanly under test.

---

## 3. Running the Full Verification Suite

```powershell
# 1. Rust workspace tests & lints (requires Rust 1.78+)
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# 2. Frontend verification
cd frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```
