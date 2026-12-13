# Use cases

## Actors

| Actor | Goal |
|---|---|
| **Applicant** | Win a grant and receive its payments |
| **Evaluator** | Score applications fairly, without a conflict of interest |
| **Grant manager** | Run the selection and follow the funded projects |
| **Treasurer** | Pay approved stages |
| **Administrator** | Manage access and correct exceptional cases |
| **Visitor** | Check how grants were awarded, without a wallet |

One person can hold several roles. In the demo, one account is manager, treasurer and administrator.
See [Roles](./architecture.md#roles) for the permissions.

## Overview

```mermaid
flowchart LR
  V([Visitor])
  A([Applicant])
  E([Evaluator])
  M([Grant manager])
  T([Treasurer])
  D([Administrator])
  subgraph system[University grant system]
    UC1[UC1 Publish a grant call]
    UC2[UC2 Submit an application]
    UC3[UC3 Assign evaluators]
    UC4[UC4 Declare a conflict of interest]
    UC5[UC5 Evaluate an application]
    UC6[UC6 Select the winners]
    UC7[UC7 Approve a grant]
    UC8[UC8 Submit a report]
    UC9[UC9 Pay a stage]
    UC10[UC10 Void an evaluation]
    UC11[UC11 Review the public record]
  end
  M --- UC1
  M --- UC3
  M --- UC6
  M --- UC7
  A --- UC2
  A --- UC8
  E --- UC4
  E --- UC5
  M --- UC9
  T --- UC9
  D --- UC10
  V --- UC11
  UC5 -.->|requires| UC4
  UC7 -.->|requires| UC6
```

## UC1: Publish a grant call

- **Actor:** Grant manager
- **Precondition:** The wallet has `GRANT_MANAGER_ROLE`.
- **Main flow:**
  1. The manager enters the title, description, deadline, maximum request, number of winners,
     evaluations needed and criteria weights.
  2. The full text is stored off-chain, and its hash is recorded with the rules on-chain.
  3. The call opens for applications.
- **Alternative flows:** The contract rejects a deadline in the past, or weights that do not add up to 100%.
- **Result:** The rules are public and cannot be changed.
- **Where:** Administrator → Grant calls, `createGrantCall`

## UC2: Submit an application

- **Actor:** Applicant
- **Precondition:** The call is open, and the wallet has not applied to it.
- **Main flow:**
  1. The applicant enters the project details and the requested amount.
  2. The proposal is stored off-chain.
  3. The applicant confirms the transaction, which records the title, amount and document hash.
- **Alternative flows:**
  - After the deadline: rejected with "Application deadline has passed".
  - Amount above the limit, or a second application: rejected.
  - The wallet belongs to an evaluator or a manager: rejected.
- **Result:** The application is `Submitted`.
- **Where:** Applicant → Available grants, `submitApplication`

## UC3: Assign evaluators

- **Actor:** Grant manager
- **Precondition:** The evaluator is registered, and the call is not finalized.
- **Main flow:**
  1. The manager chooses an application and an evaluator.
  2. The evaluator sees the application in their workspace.
- **Alternative flows:**
  - The evaluator is the applicant: rejected with "Applicant cannot evaluate own application".
  - The evaluator is unavailable: the manager removes the pending assignment with a public reason.
- **Result:** The application is `UnderReview`.
- **Where:** Administrator → Evaluators, Applications and Evaluation progress, `registerEvaluator`, `assignEvaluator`, `unassignEvaluator`

## UC4: Declare a conflict of interest

- **Actor:** Evaluator
- **Precondition:** The evaluator is assigned and has not scored the application.
- **Main flow:**
  1. The evaluator reads the proposal.
  2. They declare that they have no conflict, and scoring becomes available.
- **Alternative flow:** They declare a conflict with a reason. They are permanently excluded from
  scoring this application, and the declaration cannot be removed. If too few evaluators remain,
  the manager must assign another one.
- **Result:** The declaration is public.
- **Where:** Evaluator → Step 1, `declareNoConflict`, `declareConflict`

## UC5: Evaluate an application

- **Actor:** Evaluator
- **Precondition:** Submissions are closed, and the evaluator declared no conflict (UC4).
- **Main flow:**
  1. The evaluator scores the four criteria from 1 to 10 and writes feedback.
  2. They confirm that the evaluation is final, and submit it.
  3. The contract calculates the weighted score.
- **Alternative flows:** The contract rejects a second evaluation, a score outside 1–10, or an
  evaluator with a conflict.
- **Result:** The score is public and cannot be changed. When all evaluations are complete, the
  application is `Evaluated`.
- **Where:** Evaluator → Step 2, `submitEvaluation`

## UC6: Select the winners

- **Actor:** Grant manager
- **Precondition:** The deadline has passed, submissions are closed, and every eligible application is `Evaluated`.
- **Main flow:**
  1. The manager starts the selection.
  2. The contract ranks the applications by their average score.
  3. The best applications become winners, up to the limit set in the call.
- **Alternative flow:** If an application is not ready, the contract rejects the selection.
- **Result:** The ranking is final. Applications are `Selected` or `NotSelected`.
- **Where:** Administrator → Grant calls, Ranking & winners, `closeSubmissions`, `finalizeSelection`

## UC7: Approve a grant

- **Actor:** Grant manager
- **Precondition:** The application was selected (UC6), and the treasury has enough free funds.
- **Main flow:**
  1. The manager sets the amount and how it is split into stages.
  2. `GrantManagement` asks the registry whether the application is a winner.
  3. The amount is reserved, and the first stage is ready to be paid.
- **Alternative flows:** The contract rejects an application that did not win, an amount above the
  request, or a grant the treasury cannot cover.
- **Result:** The grant is `Active`.
- **Where:** Administrator → Grants & disbursements, `approveGrant`

## UC8: Submit a report

- **Actor:** Applicant who received the grant
- **Precondition:** The previous stage was paid.
- **Main flow:**
  1. The applicant writes the report, which is stored off-chain.
  2. Its hash is recorded on-chain.
- **Alternative flow:** If the manager rejects the report, the applicant sees the reason and submits a new one.
- **Result:** The stage is `ReportSubmitted`.
- **Where:** Applicant → Grant disbursements, `submitReport`

## UC9: Pay a stage

- **Actors:** Grant manager, treasurer
- **Precondition:** It is the next unpaid stage of an active grant. Every stage except the first needs a report (UC8).
- **Main flow:**
  1. The manager approves the report.
  2. The treasurer releases the stage.
  3. The contract sends the ETH to the applicant, and the next stage starts waiting for a report.
- **Alternative flows:**
  - The stage was already paid, is out of order or is not approved: rejected.
  - The transfer fails: nothing changes, and the payment can be tried again.
- **Result:** The stage is `Released`. After the last stage, the grant is `Completed`.
- **Where:** Administrator → Grants & disbursements, `approveReport`, `rejectReport`, `releaseStage`

## UC10: Void an evaluation

- **Actor:** Administrator
- **Precondition:** The winners have not been selected.
- **Main flow:**
  1. The administrator gives a public reason, such as a conflict discovered later.
  2. The score is removed from the average.
- **Alternative flow:** If too few evaluations remain, the manager must assign another evaluator before the selection.
- **Result:** The correction is public. The administrator cannot write or change a score.
- **Where:** Administrator → Evaluation progress, `voidEvaluation`

## UC11: Review the public record

- **Actor:** Visitor
- **Precondition:** None. No wallet is needed.
- **Main flow:**
  1. The visitor opens the grant calls, the ranking, an application or a grant.
  2. They check scores, conflicts, payments and transaction hashes.
  3. The app compares each document it opens with its on-chain hash.
- **Alternative flow:** If a document was changed, the app shows a warning.
- **Where:** Public dashboard, Audit log, application and grant details

## Course acceptance criteria

| Criterion | Use case |
|---|---|
| An evaluator does not evaluate their own application | UC3 |
| Applications after the deadline are rejected | UC2 |
| Only approved winners receive payments | UC7, UC9 |
