# Risk analysis

The contracts have automated tests but no independent audit. Use them only with test funds.

## Risks the contracts prevent

| Risk | Protection | Tested |
|---|---|---|
| Someone without permission scores, approves or pays | Every restricted function checks a role or the caller's address | Yes |
| Evaluators score their own application | Evaluators cannot apply, and an applicant can never be assigned to their own application | Yes |
| A declared conflict is ignored or removed | The evaluator is blocked permanently, and the record cannot be unassigned | Yes |
| Scores are changed after submission | An evaluation can be submitted once, and no function edits it | Yes |
| The manager picks the winners | The contract ranks the applications itself | Yes |
| Late applications | Checked against the block time | Yes |
| A non-winner is funded | `GrantManagement` asks the registry before approving | Yes |
| A stage is paid twice or out of order | Only the next stage can be paid, and the state changes before the transfer | Yes |
| Reentrancy during a payment | `nonReentrant`, plus state changes before the transfer | Yes, with an attacking contract |
| More is paid than was approved | Stage amounts are fixed at approval and add up to the grant | Yes |
| The treasury cannot cover its grants | Approval requires enough uncommitted funds, and committed funds cannot be withdrawn | Yes |
| Too many applications to rank in one transaction | At most 50 applications per call and 7 evaluators per application | No |

## Remaining risks

| Risk | Effect | Current mitigation | Possible improvement |
|---|---|---|---|
| The administrator's key is stolen or misused | The attacker controls every role, and can withdraw uncommitted funds | Grants already approved keep their recipient and amount | Multisig wallet and separate accounts for each role |
| A manager registers a wallet they control as an evaluator | They can influence scores | Registrations and assignments are public events | Approval by several people, or random assignment |
| An evaluator hides a conflict | A biased score is counted | They must declare no conflict publicly, and the administrator can void the evaluation before selection | Off-chain checks by the university |
| Voiding is used to change a result | Removing a score can change the ranking | A public reason is required, and scores cannot be added or edited | Require a second approval |
| Scores are visible before selection | Later evaluators can be influenced | None | Commit–reveal scoring |
| A grantee stops reporting, or cannot receive ETH | The remaining stages stay locked, because grants cannot be cancelled | Other grants are not affected | A cancellation function that returns the unpaid amount |
| A document is lost | The hash remains, but the content cannot be recovered | None | IPFS with several pinned copies |
| Personal data in documents | Anyone who can reach the API and knows a hash can read the document | The API listens only on the local machine | Authentication and encryption |
| Anyone can upload to the API | Storage can be filled | 200 KB per document, local access only | Authentication and rate limits |
| A fault is found in a deployed contract | It cannot be patched or paused | Tests | Independent audit and a pause function |

Block times can be shifted slightly by whoever produces the block. The contracts use them only
for deadlines measured in days, so the effect is negligible.

## Handling keys

- Use separate test wallets, and never commit private keys, seed phrases or API keys.
- Keep the Sepolia key and RPC URL in the Hardhat keystore, not in a file.
- The accounts printed by the local Hardhat node are public. Never use them on a real network.
