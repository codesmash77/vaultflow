# VaultFlow portfolio build

The portfolio build is a **static, local-first workspace**. It uses a separate IndexedDB database, starts with an empty ledger on first visit, and does not contact the Rust server. Edits stay in the current browser. Keep a backup, as clearing browser storage removes the local workspace. The demo doesn't need hosting credentials, a database or an API.

```sh
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build:portfolio
```

Publish only `frontend/dist` to an HTTPS static site rooted at `/`, then smoke-test the five views, narrow and wide layouts, browser reload, and offline reload after first visit. Confirm there are no `/api/v1/` requests in the public build. Do not publish a database, backups, or local environment files. There is no public server sync.

The optional Rust/redb sync service is a private development or personal-network mode. It is not an authenticated public service and should not be exposed to the public internet. Partner/device sync and public distribution of a finance application are not implied by this demo.
