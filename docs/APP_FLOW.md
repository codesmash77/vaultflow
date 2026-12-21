# Application Flow (APP_FLOW.md) — VaultFlow

This document defines the user journeys, navigation architecture, and offline-first synchronization state machine for **VaultFlow**.

---

## 1. Navigation & Information Architecture

VaultFlow uses a responsive **single-shell PWA layout**:
- **Top Status Header**: Brand mark, active fiscal month selector (`< Feb 2026 >`), live sync pill (`Synced` / `Offline · N queued` / `Syncing…`), and quick `+ Log Transaction` CTA (`HoverBorderGradient`).
- **Floating Dock (`Aceternity FloatingDock`)**: Primary view switcher anchored smoothly at the bottom on desktop/mobile:
  1. **Overview** (`/`) — Hero KPI Bento Grid, Cashflow AreaChart, Category Spend Donut, Budget Health Tracker, Recent Activity.
  2. **Ledger** (`/transactions`) — Searchable, filterable transaction table, CSV import/export, quick inline edit/delete.
  3. **Budgets** (`/budgets`) — Envelope limits, monthly rollover toggles, burn-rate projections, velocity alerts, and category creation/removal.
  4. **Goals & Bills** (`/planning`) — Savings goals with ETA projection + recurring bill rules & one-click materialization.
  5. **Accounts** (`/accounts`) — Live integer-cent account balances, account management, currency/locale settings, and Rust server sync diagnostics.

---

## 2. Core User Journeys

### Flow A: First Launch & Cold Start (Online or Offline)
```text
App Launch
  ├─► Service Worker serves cached app shell immediately (< 200ms)
  ├─► Hydrate state from IndexedDB (`vaultflow-db`)
  │     ├─ If IndexedDB empty & server reachable: GET /api/v1/snapshot -> store in IndexedDB
  │     └─ If IndexedDB empty & offline: seed deterministic starter workspace (editable)
  └─► Render Overview Bento Grid + Tremor charts immediately
```

### Flow B: Logging a Transaction (Online or Offline)
1. User clicks **Add Transaction** (or presses `N` shortcut).
2. **shadcn/ui Dialog** opens with `Expense | Income | Transfer` tabs, integer-safe currency input, merchant, category select, account select, date picker, and cleared/pending switch.
3. On submit:
   - Client validates non-empty merchant and `amount_cents > 0`.
   - Generates UUIDv4 `id` and UTC `updated_at`.
   - Optimistically writes record to IndexedDB (`entities`) AND appends mutation to IndexedDB (`outbox`).
   - UI immediately updates KPI cards (`AnimatedNumber`), Tremor charts, and envelope progress bars.
   - If `navigator.onLine` is true, background sync flushes the outbox via `POST /api/v1/sync`.
   - If offline, the top status pill displays `Offline · N pending` without blocking the user.

### Flow C: Offline-to-Online Reconciliation State Machine
```text
[ONLINE_IDLE] ──(mutation)──► [OUTBOX_PENDING] ──(POST /api/v1/sync)──► [SYNCING]
      ▲                                                                     │
      │                                           ┌──(200 OK)───────────────┘
      │                                           ▼
      └───────────(apply server delta & clear applied outbox ids)◄──────────┘
                                                  │
                                    (network fail / 5xx)
                                                  ▼
                                         [OFFLINE_QUEUED]
                                    (retry on 'online' event or manual Sync click)
```

**Conflict Resolution Rule (`budget-core::sync`)**:
- Each entity carries `updated_at: DateTime<Utc>` and `deleted_at: Option<DateTime<Utc>>`.
- On `POST /api/v1/sync`, `budget-core::reconcile_mutation` compares incoming `mutation.updated_at` against the stored entity's `updated_at`.
- If `incoming.updated_at >= existing.updated_at` (with deterministic ID tie-break), the mutation wins and updates server state; otherwise the newer server entity is returned in `delta` so the client converges identically.

### Flow D: Budget Envelope Configuration & Alerting
1. User navigates to **Budgets**.
2. Adjusts a category's monthly limit or toggles `Rollover unused balance`.
3. `budget-core` recalculates:
   - `effective_limit = monthly_limit + prior_month_rollover`
   - `utilization_bps = (spent * 10_000) / effective_limit`
   - `projected_month_end = (spent * days_in_month) / elapsed_days`
4. Categories crossing 80% early or 100% total trigger a Tremor `Tracker` warning marker and badge highlight.

### Flow E: CSV Import & Export
- **Export**: Generates RFC 4180 CSV via `budget-core` formatting (`id,occurred_on,kind,merchant,category,account,amount,currency,status,note`) and triggers instant local download—works 100% offline.
- **Import**: Parses uploaded `.csv` rows using integer string-to-cents parsing (no floats), previews valid/invalid rows inside a shadcn/ui Dialog, and batches valid transactions into the ledger & sync outbox.

### Flow F: PWA Installation & Update Lifecycle
- Browser fires `beforeinstallprompt`; VaultFlow surfaces a subtle **Install App** button in the header.
- When a new Service Worker version activates, a non-intrusive shadcn/ui toast prompts the user to **Reload for latest version**.
