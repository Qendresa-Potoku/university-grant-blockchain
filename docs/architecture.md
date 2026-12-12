# Architecture

The system manages university grants from the call for applications to the final payment.
Smart contracts enforce the rules. Full documents stay off-chain, and their hashes are
recorded on-chain.

## Components

```mermaid
flowchart LR
  subgraph browser[Browser]
    UI[React app]
    MM[MetaMask]
  end
  subgraph chain[Ethereum network]
    REG[GrantApplicationRegistry]
    GM[GrantManagement]
  end
  subgraph server[Backend]
    API[Express API]
    IDX[Event indexer]
    DOCS[(Documents)]
  end
  UI -->|reads state and events| chain
  UI -->|asks to sign| MM
  MM -->|signed transactions| chain
  GM -->|getWinnerInfo| REG
  UI -->|stores and loads documents| API
  API --- DOCS
  IDX -->|reads events| chain
  API -->|events and totals| IDX
```

| Component | Responsibility |
|---|---|
| `GrantApplicationRegistry` | Grant calls, applications, evaluator assignment, conflicts of interest, scoring and winner selection |
| `GrantManagement` | Treasury, grant approval, progress reports and staged payments |
| `frontend/` | Reads the contracts directly and sends transactions through MetaMask |
| `backend/` | Stores documents by hash and indexes contract events for `/api/events` and `/api/dashboard` |

### Design decisions

- **Two contracts.** Selection and money are separate, so the contract that holds funds stays
  small. `GrantManagement` only reads from the registry: it cannot change a score or a winner,
  and the registry cannot move funds.
- **Winners are calculated, not chosen.** `finalizeSelection` takes only the call id. It ranks
  the applications on-chain, and the manager cannot pass in a list of winners.
- **Important data does not come from the index.** Scores, payments and the audit log are read
  from the node, so the backend cannot alter them. The index is a copy for searching and totals.
  The frontend uses it only for the programme activity on the home page, and works without it.
- **The contracts cannot be upgraded.** A new version needs a new deployment at a new address.

## Roles

| Role | Can do |
|---|---|
| Applicant (no role needed) | Apply once per call, and submit reports for their own grant |
| `EVALUATOR_ROLE` | Declare a conflict or its absence, and score assigned applications |
| `GRANT_MANAGER_ROLE` | Publish calls, manage evaluators, start the selection, approve grants and reports |
| `TREASURER_ROLE` | Release approved payment stages |
| `DEFAULT_ADMIN_ROLE` | Manage roles, void an evaluation with a public reason, withdraw funds not committed to grants |

Each contract keeps its own roles. At deployment, one administrator account receives all roles
except `EVALUATOR_ROLE`. Evaluators and managers cannot submit applications.

## Process

```mermaid
sequenceDiagram
  actor M as Manager
  actor A as Applicant
  actor E as Evaluator
  actor T as Treasurer
  participant R as GrantApplicationRegistry
  participant G as GrantManagement
  M->>R: createGrantCall
  A->>R: submitApplication (document hash)
  M->>R: assignEvaluator
  Note over R: Deadline passes
  M->>R: closeSubmissions
  E->>R: declareNoConflict or declareConflict
  E->>R: submitEvaluation
  M->>R: finalizeSelection
  Note over R: Ranks applications and selects the winners
  M->>G: approveGrant
  G->>R: getWinnerInfo
  T->>G: releaseStage (first stage)
  loop Each remaining stage
    A->>G: submitReport (report hash)
    M->>G: approveReport
    T->>G: releaseStage
  end
```

### Application status

```mermaid
stateDiagram-v2
  [*] --> Submitted
  Submitted --> UnderReview: evaluator assigned
  UnderReview --> Submitted: last evaluator unassigned
  UnderReview --> Evaluated: all evaluations complete
  Evaluated --> UnderReview: evaluator added or evaluation voided
  Evaluated --> Selected: among the winners
  Evaluated --> NotSelected: below the winners
  Submitted --> Ineligible: marked by manager
  UnderReview --> Ineligible: marked by manager
```

An application is `Evaluated` when no assigned evaluator is outstanding and it has at least
`minEvaluations` valid evaluations. It can be marked ineligible only before the first score.

### Payment stage status

```mermaid
stateDiagram-v2
  [*] --> Locked
  Locked --> AwaitingReport: previous stage paid
  AwaitingReport --> ReportSubmitted: submitReport
  ReportSubmitted --> AwaitingReport: rejectReport
  ReportSubmitted --> Approved: approveReport
  Approved --> Released: releaseStage
```

The first stage starts as `Approved`, because approving the grant also approves its first payment.

## Scoring

Evaluators score four criteria from 1 to 10. The default weights are innovation 30%,
feasibility 25%, academic value 25% and budget justification 20%.

```
evaluation score = sum of (score × weight)                      855 means 8.55
final score      = total of valid evaluations × 100 / count     86000 means 8.60
```

Solidity has no decimals, so scores are scaled integers and the division rounds down. Evaluators
with a conflict and voided evaluations are not counted. When scores are equal, the application
submitted first ranks higher.

## Data model

```mermaid
erDiagram
  GRANT_CALL ||--o{ APPLICATION : receives
  APPLICATION ||--o{ CONFLICT_DECLARATION : has
  APPLICATION ||--o{ EVALUATION : has
  APPLICATION ||--o| GRANT : "wins"
  GRANT ||--|{ STAGE : "is paid in"
  GRANT_CALL {
    uint256 id
    bytes32 detailsHash
    uint256 deadline
    uint256 maxRequestAmount
    uint8 maxWinners
    uint8 minEvaluations
    uint8[4] weights
    CallPhase phase
  }
  APPLICATION {
    uint256 id
    uint256 callId
    address applicant
    bytes32 documentHash
    uint256 requestedAmount
    ApplicationStatus status
    uint256 totalWeightedScore
    uint256 rank
  }
  CONFLICT_DECLARATION {
    ConflictStatus status
    ConflictReason reason
    string note
  }
  EVALUATION {
    address evaluator
    uint8[4] scores
    uint256 weightedScore
    string feedback
    bool voided
  }
  GRANT {
    uint256 id
    uint256 applicationId
    address recipient
    uint256 amount
    uint256 released
    uint8 nextStage
    GrantStatus status
  }
  STAGE {
    uint16 percentBps
    uint256 amount
    StageStatus status
    bytes32 reportHash
  }
```

The diagram shows the main fields; the full structures are in the contracts. Evaluations and
conflict declarations are stored per application and evaluator, so there is at most one of each.

### On-chain and off-chain

| Data | Where | Why |
|---|---|---|
| Call rules, deadlines, weights | On-chain | Enforced by the contract and fixed once published |
| Wallet addresses, titles, amounts, statuses | On-chain | Needed for the rules and the ranking |
| Scores, feedback, conflicts, winners, payments | On-chain | Must be public and permanent |
| Full applications, reports and call texts | Off-chain | Too large and costly to store on-chain, and may contain personal data |
| SHA-256 hash of each document | On-chain | Reveals any later change to the document |

The browser hashes a document again whenever it loads one and compares the result with the hash
on-chain. This detects changes, but it does not keep the document available or private.

The app supports treasury funding, grant approval, report review, and staged disbursement.
Grant managers handle treasury and grant actions, while applicants submit progress reports.

## Current limitations

- Documents are stored by the backend on one machine, not on IPFS.
- The event index is kept in memory and rebuilt when the backend starts.

See the [risk analysis](./risk-analysis.md) for security limitations.
