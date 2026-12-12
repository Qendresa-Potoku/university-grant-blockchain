# Backend

Express API that stores the full application and report documents off-chain. Only their
sha256 hash and URI are recorded in the smart contracts.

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

The server listens on `127.0.0.1` by default, and the API has no authentication. Add access
control before exposing it to other machines.
