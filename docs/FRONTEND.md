# Frontend Architecture & Design System (FRONTEND.md) — VaultFlow

**Mandate:** The VaultFlow frontend MUST combine **Aceternity UI**, **Tremor**, and **shadcn/ui** with clear architectural boundaries, React 18 + TypeScript, and Tailwind CSS v3.4.

---

## 1. Library Ownership Matrix

| Library | Responsibility | Installed Components / Primitives |
| --- | --- | --- |
| **Aceternity UI** (`src/components/aceternity/`) | Atmospheric depth, bento surfaces, spatial motion, hero highlights, dock navigation | `AuroraBackground`, `Spotlight`, `BentoGrid` & `BentoGridItem`, `CardSpotlight`, `HoverBorderGradient`, `FloatingDock`, `AnimatedNumber` |
| **Tremor** (`@tremor/react`) | Financial telemetry, time-series, categorical breakdowns, status trackers | `AreaChart` (Income vs Expense cashflow), `BarChart` (Monthly Spend vs Budget), `DonutChart` (Category allocation), `BarList` (Top merchants/categories), `Tracker` (30-day budget adherence), `SparkAreaChart` (KPI micro-trends), `ProgressBar` |
| **shadcn/ui** (`src/components/ui/`) | Accessible forms, modals, tables, filters, controls, feedback | `Button`, `Card`, `Dialog`, `Input`, `Label`, `Select`, `Tabs`, `Badge`, `Switch`, `Progress`, `Tooltip`, `ScrollArea`, `Separator`, `Alert` |

### Strict Boundaries
1. **No raw chart SVGs**: Every chart uses `@tremor/react` configured with semantic Tailwind palette colors (`emerald`, `rose`, `cyan`, `violet`, `amber`, `slate`).
2. **No unstyled native modals/selects**: Every form control and overlay uses Radix-backed `shadcn/ui` primitives.
3. **Motion discipline**: Aceternity UI animations wrap Framer Motion with `useReducedMotion()` guards so users with reduced-motion preferences experience instant crisp transitions.

---

## 2. Visual Design Tokens (Dark Fintech Aesthetic)

- **Canvas Background**: `#09090b` (`zinc-950`) with subtle `AuroraBackground` & `Spotlight` radial illumination (`cyan-500/15`, `emerald-500/10`, `indigo-500/15`).
- **Surface Layers**:
  - Primary Card: `bg-zinc-900/75 backdrop-blur-xl border border-white/10`
  - Elevated Interactive Card (`CardSpotlight`): dynamic cursor-tracked radial border & glow (`rgba(16, 185, 129, 0.14)`).
- **Semantic Finance Palette**:
  - Income / Positive Net / Healthy Budget: `emerald-400` / `emerald-500`
  - Expense / Over-budget Alert: `rose-400` / `rose-500`
  - Warning / Burn-rate Pace High: `amber-400` / `amber-500`
  - Transfers / Savings Goals / Projections: `cyan-400` / `violet-400`
- **Typography**:
  - UI Sans: `Inter`, system sans-serif
  - Numeric Tabular Alignment: `font-variant-numeric: tabular-nums` (`tabular-nums`) on EVERY monetary amount, percentage, and table cell.

---

## 3. View-by-View Component Composition

### 3.1 Overview (`/`)
1. **Hero Telemetry Header** (`AuroraBackground` + `Spotlight`):
   - Displays Net Cashflow / Remaining Monthly Budget with `AnimatedNumber`, sync badge (`shadcn Badge`), and `HoverBorderGradient` primary `+ Add Transaction` trigger.
2. **4-Column KPI Bento (`Aceternity BentoGrid` + `CardSpotlight`)**:
   - Net Balance + `Tremor SparkAreaChart`
   - Monthly Income + delta badge
   - Monthly Spend + burn-rate status
   - Savings Rate (`%`) + `Tremor ProgressBar`
3. **Cashflow & Allocation Row**:
   - Left (8 cols): `Tremor AreaChart` showing daily/cumulative Income vs Expense for the active month.
   - Right (4 cols): `Tremor DonutChart` + `Tremor BarList` showing spending by category.
4. **Budget Health & Recent Activity Row**:
   - `Tremor Tracker` displaying 30-day daily budget adherence blocks (`emerald` = under daily pace, `amber` = elevated, `rose` = over daily target).
   - Recent transactions list with instant category pills (`shadcn Badge`) and account tags.

### 3.2 Ledger (`/transactions`)
- Filter bar built with `shadcn/ui` `Input`, `Select` (kind, category, account), `Tabs` (`All | Expense | Income | Transfer`), and CSV Import/Export triggers.
- Sortable ledger table with tabular-nums amounts, inline edit (`shadcn Dialog`), and tombstone delete with undo toast.

### 3.3 Budgets (`/budgets`)
- `Tremor BarChart` comparing `Spent` vs `Effective Limit` across all expense categories.
- Interactive `CardSpotlight` envelope cards with `shadcn Progress`, projected end-of-month badge, inline limit editor (`shadcn Dialog`), and `shadcn Switch` for rollover toggle.

### 3.4 Planning: Goals & Recurring (`/planning`)
- **Savings Goals**: `CardSpotlight` cards with `Tremor ProgressBar`, contribution simulator, and computed target ETA.
- **Recurring Rules**: Cadence badges (`Monthly`, `Biweekly`, etc.), `Auto-post` switch, and one-click `Post Due Now` button.

---

## 4. PWA Shell & Responsive Behavior
- **Desktop (`>= 1024px`)**: Multi-column `BentoGrid` + centered bottom `FloatingDock`.
- **Mobile (`< 768px`)**: Single-column stacked cards, touch-friendly 44px+ hit targets, compact `FloatingDock` pinned above `env(safe-area-inset-bottom)`.
- **Offline Banner**: Persistent subtle status indicator inside header when offline, showing exact pending outbox count.
