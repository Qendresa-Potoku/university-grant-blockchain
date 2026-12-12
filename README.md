# University Grant Blockchain

A grant-management demo built around two Solidity contracts, a React frontend, and an
Express API. Grant applications and reports are stored as JSON documents off-chain; their
SHA-256 hashes and URIs are recorded on-chain. The backend indexes contract events for its
`/api/events` and `/api/dashboard` endpoints; the frontend reads contract data and events
directly from the configured chain.

## Project structure

- `contracts/` — Hardhat project with `GrantApplicationRegistry` and `GrantManagement`.
- `backend/` — Express document API and blockchain event indexer.
- `frontend/` — React and Vite application.
- `docs/` — [use cases](./docs/use-cases.md), [architecture and data model](./docs/architecture.md), and [risk analysis](./docs/risk-analysis.md).
- `offchain-storage/` — generated local demo documents; this directory is gitignored.

## Requirements

- Node.js 22 or newer
- npm
- A browser wallet such as MetaMask for interacting with the blockchain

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
| `npm test` | Run contract, backend, and frontend tests. |
| `npm run test:contracts` | Run contract tests only. |
| `npm run test:backend` | Run backend tests only. |
| `npm run test:frontend` | Run frontend tests only. |

The individual project scripts are also available from their respective directories.

## Automated testing

The complete automated test suite contains 64 passing tests:

| Component | Passing tests |
|---|---:|
| Smart contracts | 45 |
| Backend | 16 |
| Frontend | 3 |
| **Total** | **64** |

The tests cover application submission, role-based access control, conflict of
interest, weighted evaluation, winner selection, staged disbursements,
unauthorized operations, reentrancy protection, off-chain document storage,
blockchain event indexing, and wallet account synchronization.

Run the complete test suite with:

```shell
npm test
```

## Local development and data

- The seed script only supports the local Hardhat chain (chain ID `31337`).
- Restarting the local chain clears its state; run `npm run seed` again to redeploy and
  recreate the demo.
- Seed-generated documents are stored under `offchain-storage/` and are not committed.
- The backend binds to loopback by default and has no authentication. Do not expose it to
  other machines without adding access control.
- Documents are not private: anyone who can reach the API can retrieve a document by its
  hash. The on-chain hash verifies document contents; it does not provide access control.
- The default local demo includes five applications, three evaluators, two selected
  winners, conflict-of-interest handling, and staged grant disbursements.

## Deployed Sepolia contracts

Both smart contracts have been deployed to the Ethereum Sepolia public test network.

- **Network:** Ethereum Sepolia
- **Chain ID:** `11155111`
- **Currency:** SepoliaETH
- **Deployment date:** 12 December 2026
- **Block explorer:** https://sepolia.etherscan.io
- **Deployer:** `0x4b15b5f83900bb0ecf46b920b3b431f17ef62a62`

### Contract addresses and transactions

| Contract / transaction | Address or transaction |
|---|---|
| GrantApplicationRegistry | [0xc9b118407312bf69f43041b5970853fbda6e4d1f](https://sepolia.etherscan.io/address/0xc9b118407312bf69f43041b5970853fbda6e4d1f) |
| Registry deployment | [0x1472edea4ff08a8870af58e566b479a6d130f0e85fc5cf4be2c929b694a5c860](https://sepolia.etherscan.io/tx/0x1472edea4ff08a8870af58e566b479a6d130f0e85fc5cf4be2c929b694a5c860) |
| GrantManagement | [0xab31acee37d49c8882821339c613b3fe22413fc8](https://sepolia.etherscan.io/address/0xab31acee37d49c8882821339c613b3fe22413fc8) |
| GrantManagement deployment | [0x5094af52615407e148ce131aa2ac418f8263e3452980ac695a2540bf0938163e](https://sepolia.etherscan.io/tx/0x5094af52615407e148ce131aa2ac418f8263e3452980ac695a2540bf0938163e) |
| Treasury funding test (0.001 ETH) | [0xd535216528f5054712af465438c841cfbbde2b12a88b490a7b6d27071d584231](https://sepolia.etherscan.io/tx/0xd535216528f5054712af465438c841cfbbde2b12a88b490a7b6d27071d584231) |
| Grant call creation via frontend | [0x92ea1d86f2636e52e2a2b1cbd09f74518f02188ee62dcd73623e6fb9416872e9](https://sepolia.etherscan.io/tx/0x92ea1d86f2636e52e2a2b1cbd09f74518f02188ee62dcd73623e6fb9416872e9) |

### Running the application on Sepolia

The application supports both Hardhat Local and Ethereum Sepolia through
separate deployment profiles. Hardhat Local remains the default environment.

Stop any previously running frontend and backend processes before switching
networks to avoid port conflicts.

Start the backend from the repository root in PowerShell:

```powershell
$env:DEPLOYMENT_FILE = '..\frontend\src\config\deployment.sepolia.json'
$env:RPC_URL = ''
npm run backend
```

Alternatively, copy `backend/.env.example` to the ignored `backend/.env` and set:

```dotenv
DEPLOYMENT_FILE=../frontend/src/config/deployment.sepolia.json
RPC_URL=
```

An authenticated provider URL, if needed, belongs only in the ignored backend
`.env` file. Never commit RPC credentials, private keys, wallet recovery
phrases, or keystore passwords.

Start the frontend in a separate terminal:

```shell
npm run dev --prefix frontend -- --mode sepolia
```

Open `http://localhost:5173`, select Ethereum Sepolia in MetaMask, and connect
a dedicated Sepolia test wallet.

The application header should display Ethereum Sepolia and chain ID `11155111`.

The Sepolia deployment profile is stored in:

`frontend/src/config/deployment.sepolia.json`

The existing deployed contracts are reused; redeployment is not required.

### Sepolia integration validation

The Sepolia integration was successfully tested through the React frontend,
MetaMask, and the Express backend.

The following operations were verified:

- Deployment of both smart contracts on Ethereum Sepolia.
- Confirmation of deployment transactions through Sepolia Etherscan.
- Treasury funding with 0.001 SepoliaETH.
- Wallet connection and administrator role recognition.
- Grant call creation directly from the frontend using MetaMask.
- Successful transaction confirmation and emission of the `GrantCallCreated` event.
- Reading Sepolia contract data through the frontend.
- Blockchain event indexing through the Express backend.
- Communication between the frontend and backend through the Vite API proxy.

The backend dashboard endpoint returned HTTP `200 OK`, reported one grant
call, and completed event indexing without errors.

The frontend API proxy health check also returned HTTP `200 OK`.

Validation commands:

```powershell
curl.exe -i http://127.0.0.1:4000/api/dashboard
curl.exe -i http://127.0.0.1:5173/api/health
```

### Switching back to Hardhat Local

Stop the Sepolia frontend and backend processes.

If Sepolia was configured in `backend/.env`, restore the local deployment
profile before starting the backend.

Clear the temporary PowerShell environment variables:

```powershell
Remove-Item Env:DEPLOYMENT_FILE -ErrorAction SilentlyContinue
Remove-Item Env:RPC_URL -ErrorAction SilentlyContinue
npm run backend
```

Start the frontend in a separate terminal:

```shell
npm run dev
```

Select the local Hardhat network in MetaMask (chain ID `31337`) and connect
one of the local development accounts.

If the local Hardhat node is still running, the existing demo state is
preserved. If it has been restarted, redeploy and recreate the demo using
`npm run seed`.

### Local and Sepolia environments

| Feature | Hardhat Local | Ethereum Sepolia |
|---|---|---|
| Chain ID | 31337 | 11155111 |
| Network type | Local development network | Public test network |
| Deployment profile | `deployment.json` | `deployment.sepolia.json` |
| Demo data | Full seeded scenario | Independent on-chain state |
| Transaction currency | Local test ETH | SepoliaETH |
| Main purpose | Complete functional demonstration | Public deployment and integration validation |

The two networks maintain independent blockchain states. Applications,
evaluations, wallet roles, grants, and payments created on one network
are not automatically transferred to the other.

The local Hardhat network remains the default environment for demonstrating
the complete scenario with five applications, three evaluators, two winners,
conflict-of-interest handling, and staged disbursements.

## Libraries and external help

- **Libraries:** OpenZeppelin Contracts, Hardhat, viem, ethers.js, React, Vite and Express.
- **AI assistance:** Olta Pllana's contributions (smart contracts, contract tests, backend,
  evaluator and manager pages, and technical documentation) were written with the help of
  Claude by Anthropic. See the [contribution statement](./docs/contributions/olta-pllana.md).
- **AI assistance:** Qendresa Potoku used ChatGPT and GitHub Copilot to assist with
  implementation, debugging, troubleshooting, and resolving technical issues during
  development and testing. See the [contribution statement](./docs/contributions/qendresa-potoku.md).