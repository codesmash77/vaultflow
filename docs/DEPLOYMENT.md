# Deployment

## Public browser app (Netlify)

The root `netlify.toml` tells Netlify to run `npm run build:portfolio` from `frontend` and serve `frontend/dist` over HTTPS. The published app starts empty, saves to a dedicated browser-local IndexedDB database, and does not require a database, API credentials, environment secrets, or serverless functions.

To build the same output locally:

```sh
cd frontend
npm ci
npm run build:portfolio
npm run preview
```

Only the contents of `frontend/dist` belong in a manual static deployment. Keep databases, backup exports, and local settings out of the published files. Clear-browser-data warnings apply: local backups are the user's responsibility.

## Optional Rust service (private use)

The Rust workspace contains the `budget-core` domain model and `budget-server`, an Axum API backed by an embedded redb file. The server is not needed for the public app.

```sh
cargo test --workspace --locked
cargo run --locked -p budget-server
```

By default the server binds to `127.0.0.1:8080` and stores its ledger at `./data/vaultflow.redb`. In a separate terminal run `npm run dev` from `frontend` for development with the local API proxy. To serve the private frontend from Axum, run `npm run build` from `frontend` instead of `build:portfolio` before starting the Rust server.

**Do not expose the private service to the public internet.** It is not a multi-user accounts service and its API does not enforce authentication. A public reverse proxy or HTTPS alone does not provide access control. Keep the service loopback-only; for Docker, publish the host port on 127.0.0.1, not all host interfaces.

The service worker caches static assets only, never ledger/API responses. JSON backups preserve exact values; CSV is intended for spreadsheet review and quotes potentially active text as literals. The browser accepts CSV up to 2 MB and JSON backups up to 20 MB.
