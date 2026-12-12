# University Grant Blockchain

A grant-management demo built around two Solidity contracts, a React frontend, and an
Express API. Grant applications and reports are stored as JSON documents off-chain; their
SHA-256 hashes and URIs are recorded on-chain. The backend also indexes contract events for
the programme activity on the home page. Other pages read the contracts directly.

## Project structure

- `contracts/` — Hardhat project with `GrantApplicationRegistry` and `GrantManagement`.
- `backend/` — Express document API and blockchain event indexer.
- `frontend/` — React and Vite application.
- `docs/` — [use cases](./docs/use-cases.md), [architecture and data model](./docs/architecture.md), and [risk analysis](./docs/risk-analysis.md).
- `offchain-storage/` — generated local demo documents; this directory is gitignored.

## Requirements

- Node.js 22 or newer
- npm
- A browser wallet such as MetaMask for interacting with the local chain

## Setup and run locally

Install dependencies from the repository root:

```shell
npm run setup
```

Run each command in a separate terminal, from the repository root:

1. Start the local Hardhat node:

   ```shell
   npm run chain
   ```

2. Deploy the contracts and create the default demo scenario:

   ```shell
   npm run seed
   ```

   This writes the contract deployment details to
   `frontend/src/config/deployment.json` and creates local off-chain demo documents.
   The default scenario is `full`. To seed a shorter stage in PowerShell, set
   `$env:DEMO_STAGE` to `deploy`, `submitted`, or `evaluated` before running the command.

3. Start the backend API and event indexer:

   ```shell
   npm run backend
   ```

4. Start the frontend:

   ```shell
   npm run dev
   ```

Open the Vite URL printed in the terminal (by default `http://localhost:5173`). Configure
your wallet for the local Hardhat network at `http://127.0.0.1:8545` with chain ID `31337`,
then connect an account printed by the local node. These development accounts are for local
testing only; never use their keys on a live network.

The backend listens on `127.0.0.1:4000` by default, and Vite proxies `/api` requests to it.
See [backend/README.md](./backend/README.md) for API details and environment settings.

## Useful commands

Run from the repository root:

| Command | Description |
|---|---|
| `npm run build` | Build the contracts and frontend. |
| `npm run typecheck` | Typecheck the contracts, backend, and frontend. |
| `npm test` | Run contract and backend tests. |
| `npm run test:contracts` | Run contract tests only. |
| `npm run test:backend` | Run backend tests only. |

The individual project scripts are also available from their respective directories.

## Local development and data

- The seed script only supports the local Hardhat chain (chain ID `31337`).
- Restarting the local chain clears its state; run `npm run seed` again to redeploy and
  recreate the demo.
- Seed-generated documents are stored under `offchain-storage/` and are not committed.
- The backend binds to loopback by default and has no authentication. Do not expose it to
  other machines without adding access control.
- Documents are not private: anyone who can reach the API can retrieve a document by its
  hash. The on-chain hash verifies document contents; it does not provide access control.

## Libraries and external help

- **Libraries:** OpenZeppelin Contracts, Hardhat, viem, ethers.js, React, Vite and Express.
- **AI assistance:** Olta Pllana's contributions (smart contracts, contract tests, backend,
  evaluator and manager pages, and technical documentation) were written with the help of
  Claude by Anthropic. See the [contribution statement](./docs/contributions/olta-pllana.md).
