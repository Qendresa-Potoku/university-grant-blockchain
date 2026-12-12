# Backend

Express API with two jobs:

- **Documents:** stores the full applications and reports off-chain. Only their sha256 hash
  and URI are recorded in the smart contracts.
- **Events:** indexes the events of both contracts, so they can be searched and summarised
  without scanning the blockchain on every request.

```shell
npm install
npm run dev     # http://127.0.0.1:4000
npm test
```

Run it alongside the frontend: the Vite dev server forwards `/api` requests to it.
To change the port or the storage folder, copy `.env.example` to `.env`. If you change the
port, also set `BACKEND_URL` when starting the frontend.

| Method | Path | Result |
|---|---|---|
| `GET` | `/api/health` | `{ "status": "ok" }` |
| `POST` | `/api/documents` | Stores a JSON document (up to 200 KB) and returns `{ uri, hash }` |
| `GET` | `/api/documents/:hash` | Returns the stored document |
| `GET` | `/api/events` | Contract events, newest first |
| `GET` | `/api/dashboard` | Totals calculated from the events: applications, conflicts, winners, payments |

`/api/events` accepts `contract` (`Registry` or `Management`), `name`, `applicationId`,
`grantId`, `limit` (1–500, default 50) and `offset`. For example:

```
/api/events?name=ConflictDeclared
/api/events?grantId=1&limit=10
```

Integers in events are returned as strings, and amounts are in wei.

## Sepolia

The backend can index the deployed Sepolia contracts by setting
`DEPLOYMENT_FILE=../frontend/src/config/deployment.sepolia.json` in the ignored
`backend/.env`. The profile starts indexing at block `12322785`. Leave `RPC_URL`
empty to use its credential-free public endpoint, or set a provider URL only in
`backend/.env`; never put authenticated RPC credentials in frontend configuration.

## How the index works

The indexer checks for new blocks every 2 seconds, starting from the block where the contracts
were deployed. It keeps the events in memory and rebuilds them after a restart. It also starts
over if the contracts are redeployed or the chain changes, for example when the local node
restarts. Until the first sync finishes, `/api/events` and `/api/dashboard` return `503`. If
the node becomes unreachable later, they return the last known data and set `index.error`.

The blockchain remains the source of truth: the index is only a copy.

The server listens on `127.0.0.1` by default, and the API has no authentication. Add access
control before exposing it to other machines.
