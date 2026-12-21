# AGENTS.md — VaultFlow Engineering & Agent Guidelines

This repository hosts **VaultFlow**, an offline-first, Rust-powered Progressive Web App (PWA) for personal and household budget tracking. Every AI coding agent and human contributor working in this repository MUST follow the architecture, conventions, and verification rules defined here.

---

## 1. Repository Layout

```text
.
├── AGENTS.md                   # AI agent rules, invariants, and workflow commands
├── README.md                   # Project overview, quickstart, and feature matrix
├── Cargo.toml                  # Rust workspace root (budget-core + budget-server)
├── docs/
│   ├── APP_FLOW.md             # User journeys, offline sync state machine, PWA lifecycle
│   ├── FRONTEND.md             # Aceternity UI, Tremor, and shadcn/ui component architecture
│   ├── IMPLEMENTATION.md       # Concrete implementation plan, milestones, module specs
│   ├── TESTING.md              # Rust, WASM, Vitest, Playwright, and PWA verification strategy
│   └── TRD.md                  # Technical Requirements Document (API, schema, security, NFRs)
├── crates/
│   ├── budget-core/            # Pure-Rust financial domain engine (native + wasm32 target)
│   │   ├── Cargo.toml
│   │   └── src/
│   └── budget-server/          # Axum REST + PWA static/sync server backed by embedded storage
│       ├── Cargo.toml
│       └── src/
└── frontend/                   # React 18 + TypeScript + Vite PWA
    ├── package.json
    ├── tailwind.config.ts
    ├── vite.config.ts
    └── src/
```

---

## 2. Non-Negotiable Architectural Invariants

1. **Integer Minor-Unit Money Math Only (`i64` cents)**
   - Never use `f32` or `f64` for currency balances, budgets, splits, or totals in Rust or TypeScript.
   - All monetary amounts are stored and transmitted as `i64` integer minor units (e.g., `$12.34` -> `1234`, `-$45.00` -> `-4500`) paired with an ISO 4217 currency code (`"USD"`, `"EUR"`, `"GBP"`, `"AED"`, etc.).
   - Formatting to human strings happens strictly at the UI presentation boundary (`formatCurrency(amountCents, currency)`).

2. **Single Source of Truth in `budget-core`**
   - Financial calculations (category burn rates, monthly rollovers, net cashflow, savings ETA, CSV parsing/export, sync conflict merging) live in `crates/budget-core`.
   - `budget-server` calls `budget-core` directly. The frontend mirrors deterministic offline calculations locally (and via the WASM bridge when compiled with `wasm-pack`) with identical integer rules.

3. **Three-Library Frontend Discipline (No Ad-Hoc UI Drift)**
   - **shadcn/ui** (`src/components/ui/*`): All interactive primitives—dialogs, drawers/sheets, forms, inputs, selects, tabs, popovers, switches, badges, tooltips, toast alerts.
   - **Tremor** (`@tremor/react`): All analytical charts and financial telemetry—`AreaChart`, `BarChart`, `DonutChart`, `BarList`, `Tracker`, `SparkAreaChart`, `ProgressBar`.
   - **Aceternity UI** (`src/components/aceternity/*`): Spatial depth, hero atmosphere, and micro-motion—`Spotlight`, `AuroraBackground`, `BentoGrid`, `CardSpotlight`, `HoverBorderGradient`, `FloatingDock`, `AnimatedNumber`.
   - Never hand-roll raw `<svg>` charts when Tremor provides the visualization, and never hand-roll unstyled `<dialog>` modals when shadcn/ui provides them.

4. **Offline-First PWA Contract**
   - Every mutation (`create`, `update`, `delete` for transactions, budgets, categories, recurring rules, goals) MUST work with zero network connectivity.
   - Offline mutations are persisted in IndexedDB (`vaultflow-db`) and queued in an idempotent `outbox` store using client-generated UUIDv4 IDs and monotonic/UTC `updated_at` timestamps.
   - When `navigator.onLine` recovers or the user triggers sync, the client calls `POST /api/v1/sync` with pending mutations and `last_synced_at`, reconciling via Last-Write-Wins + tombstones (`deleted_at`).

5. **Accessibility & Motion Safety**
   - Respect `prefers-reduced-motion: reduce` across all Aceternity UI / Framer Motion animations.
   - Maintain WCAG AA contrast on dark slate surfaces (`#09090b` / `#0f172a` backgrounds).

---

## 3. Coding Conventions

### Rust (`crates/*`)
- Rust edition `2021`, `#![forbid(unsafe_code)]` in `budget-core` and `budget-server` (except where `wasm-bindgen` macros require standard bindings).
- Return structured domain errors (`thiserror` in `budget-core`, `IntoResponse` JSON problem payloads in `budget-server`).
- Never `.unwrap()` or `.expect()` on untrusted request/user input.
- Keep handlers thin: `Axum Handler -> State/Store -> budget-core -> JSON Response`.

### TypeScript / React (`frontend/*`)
- Strict TypeScript (`"strict": true`, no `any`).
- Path alias `@/*` resolves to `frontend/src/*`.
- All API calls flow through `src/lib/api.ts` and offline persistence through `src/lib/offline-db.ts` + `src/hooks/useBudgetStore.ts`.
- Keep Tremor `valueFormatter` callbacks formatted with integer-cents-to-currency helpers so tooltips match exact ledger cents.

---

## 4. Standard Verification Commands

```powershell
# Rust checks & tests
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# Optional WASM build for budget-core
wasm-pack build crates/budget-core --target web --features wasm

# Frontend checks, unit tests, and PWA production build
cd frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

---

## 5. Documentation Map (Read Before Editing)

| Document | Purpose |
| --- | --- |
| [README.md](README.md) | Product overview, stack summary, setup, and PWA installation guide |
| [docs/TRD.md](docs/TRD.md) | Technical Requirements: domain schema, REST + sync API, NFRs, security |
| [docs/APP_FLOW.md](docs/APP_FLOW.md) | End-to-end user flows, navigation, offline queue & conflict resolution |
| [docs/FRONTEND.md](docs/FRONTEND.md) | Aceternity UI + Tremor + shadcn/ui design system and component matrix |
| [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) | Module-by-module implementation blueprint and crate/frontend wiring |
| [docs/TESTING.md](docs/TESTING.md) | Unit, integration, WASM parity, UI, and PWA offline test specifications |
