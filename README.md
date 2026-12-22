<div align="center">
  <img src="frontend/public/favicon.svg" width="82" height="82" alt="VaultFlow’s lantern and open-ledger logo">
  <h1>VaultFlow</h1>
  <p><strong>A calm, offline-first workspace for personal budgeting.</strong></p>
  <p><a href="https://vaultflow-ledger.netlify.app/">Open VaultFlow ↗</a></p>
</div>

VaultFlow starts with an empty ledger. Add your accounts, record income or spending, and build a budget at your own pace. The public app runs entirely in your browser: no account, no remote ledger.

## Showcase

![VaultFlow desktop dashboard in the dark woodland theme, showing sample balances and charts](docs/screenshots/vaultflow-desktop.webp)

<details>
  <summary>See the sunlit mobile view</summary>
  <img src="docs/screenshots/vaultflow-light-mobile.webp" width="360" alt="VaultFlow in the light woodland theme at a mobile width">
</details>

*Screenshots show fictional sample records. A fresh VaultFlow workspace has no preloaded records.*

## What you can do

- **Keep a ledger.** Record, edit, and delete expenses, income, and same-currency transfers. Reconcile entries and review monthly spending.
- **Plan ahead.** Create budget categories and monthly limits, track savings goals, and generate due entries from recurring schedules. Jump to another month without changing any recorded dates.
- **Make it yours.** Choose light or dark woodland, pause the scenery, or turn on the original ambient music. Music is off until you choose to play it.
- **Keep a copy.** Export ledger transactions as CSV or back up and restore the full ledger as JSON.

Accounts with transaction history can be archived and restored. Before deleting a category in use, move or remove its linked transactions and schedules.

## Run locally

Requires Node.js 24 and npm. From the repository root:

```sh
cd frontend
npm ci
npm run dev -- --mode portfolio
```

Open the URL Vite prints. To verify and build the browser-only app:

```sh
npm run typecheck
npm run lint
npm test
npm run build:portfolio
npm run preview
```

## Architecture and storage

| Layer | Purpose |
| --- | --- |
| React · TypeScript · Vite | Dashboard, ledger, budgets, goals, and recurring schedules |
| IndexedDB · Service worker | Browser-local ledger and an app shell that can load offline after its first visit |
| CSS · SVG · Web Audio | Woodland visuals, reduced-motion controls, and optional original ambience |
| Rust · Axum · redb | Optional private development service. It is not part of the public deployment. |

The public app does not send transactions to a server. Your records and preferences are specific to the browser profile and site address. Clearing site storage can erase them; download a JSON backup before switching browsers or clearing site data. See [Privacy](https://vaultflow-ledger.netlify.app/privacy.html), [Terms](https://vaultflow-ledger.netlify.app/terms.html), and [deployment notes](docs/DEPLOYMENT.md).

Built by [codesmash77](https://github.com/codesmash77).

**Soundtrack:** *Runeglass* is an original 16-bar ambient synth score. The Appearance and sound menu plays it on demand. All voices are synthesized locally; there are no audio downloads, samples or autoplay.

**Typography:** Lora supplies the calm, book-like section headings, and Source Sans 3 keeps controls, transaction labels and tabular financial values sharply legible. Both are OFL-licensed fonts stored with the app; no external font request is made at runtime. License and provenance files are in `frontend/public/fonts/`.

**Touch navigation:** All five dock labels stay visible on phones. Swipe the month selector left/right to change that view’s month, or use the 44 px previous/next controls and month/year picker. Vertical scrolling and gestures elsewhere remain native; the VaultFlow wordmark returns to Overview.

### Updating the installed app

The first update from the older Workbox-based app must activate normally: finish/save your edits, close every VaultFlow tab and installed window, and reopen. Do not clear browser data: it contains your ledger.

The new immutable-shell service worker verifies the SHA-256 of each static app asset and never caches API/ledger records. Future updates can offer **Force update this tab** only when the installed and waiting workers prove the exact compatible predecessor and both cached packages validate. Explicit consent and the ledger freshness/form guards are required. Only the consenting tab reloads; older open tabs retain their verified package. If an earlier forced cohort or uncontrolled legacy window remains open, a package is incomplete, or the predecessor is not exactly compatible, the app refuses force and retains normal close-and-reopen installation. No update clears IndexedDB, localStorage, or unrelated caches.

The browser-only ledger blocks a save, restore, or reset if an open tab
has an outdated copy. Use the newest tab to export a backup, then reload
the older tab and reapply the edit. VaultFlow does not silently merge
conflicting browser tabs.
