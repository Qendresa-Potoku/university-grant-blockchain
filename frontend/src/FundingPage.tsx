import { useState, type FormEvent } from "react";
import { formatEther, parseEther } from "ethers";
import { CHAIN_ID, managementWith } from "./lib/chain";
import { date, eth, grantStatusLabel, stageStatusLabel } from "./lib/format";
import { AppStatus, GrantStatus, type Application } from "./lib/types";
import { Panel } from "./shared";
import { useApp } from "./state/AppContext";

const DEFAULT_STAGE_SHARES = ["40", "30", "30"];

export function FundingPage() {
  const { data, wallet, roles, wrongNetwork, connect, switchNetwork, runTx } = useApp();
  const [approvingId, setApprovingId] = useState<number | null>(null);

  if (!data) return null;

  const approvedApplicationIds = new Set(data.grants.map((grant) => grant.applicationId));
  const winners = data.applications
    .filter((application) => application.status === AppStatus.Selected)
    .sort((a, b) => a.callId - b.callId || a.rank - b.rank || a.id - b.id);
  const awaitingApproval = winners.filter((application) => !approvedApplicationIds.has(application.id));
  const blocked = !wallet.address || !roles.isManager || wrongNetwork || approvingId !== null;

  async function approve(application: Application, amount: bigint, stageShares: number[]) {
    setApprovingId(application.id);
    try {
      await runTx(`Approve grant for application #${application.id}`, (signer) =>
        managementWith(signer).approveGrant(application.id, amount, stageShares),
      );
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Grant management</p>
          <h1 className="page-title">Funding awards</h1>
        </div>
        <span className="application-limit">{roles.isManager ? "Manager access" : "Read only"}</span>
      </div>

      {!wallet.address ? (
        <div className="application-notice" role="status">
          <p>Connect a grant manager wallet to approve funding for selected applications.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      ) : wrongNetwork ? (
        <div className="application-notice" role="alert">
          <p>Your wallet is on the wrong network. Switch to chain {CHAIN_ID} to manage awards.</p>
          <button type="button" className="form-button" onClick={() => void switchNetwork()}>
            Switch network
          </button>
        </div>
      ) : !roles.isManager ? (
        <p className="application-notice" role="status">This wallet is not a grant manager, so funding is read-only.</p>
      ) : null}

      <div className="funding-stats" aria-label="Treasury balances">
        <Balance label="Treasury balance" value={data.treasury.balance} />
        <Balance label="Committed to grants" value={data.treasury.committed} />
        <Balance label="Available to award" value={data.treasury.available} />
        <Balance label="Total released" value={data.treasury.released} />
      </div>

      <Panel eyebrow="Selection complete" title="Selected applications awaiting funding">
        {awaitingApproval.length === 0 ? (
          <p className="step-copy">
            {winners.length === 0
              ? "No grant winners have been selected yet. Finalize a grant call in Manager → Selection first."
              : "Every selected application has an approved grant."}
          </p>
        ) : (
          <div className="record-list">
            {awaitingApproval.map((application) => (
              <GrantApprovalForm
                key={application.id}
                application={application}
                callTitle={data.calls.find((call) => call.id === application.callId)?.title ?? `Call #${application.callId}`}
                available={data.treasury.available}
                blocked={blocked}
                busy={approvingId === application.id}
                onApprove={approve}
              />
            ))}
          </div>
        )}
      </Panel>

      <Panel eyebrow="Disbursement overview" title="Approved grants">
        {data.grants.length === 0 ? (
          <p className="step-copy">Approved grants will appear here after a selected application is funded.</p>
        ) : (
          <div className="record-list">
            {data.grants.map((grant) => {
              const application = data.applications.find((item) => item.id === grant.applicationId);
              const callTitle = data.calls.find((call) => call.id === grant.callId)?.title ?? `Call #${grant.callId}`;
              return (
                <article className="record" key={grant.id}>
                  <div className="record-heading">
                    <div>
                      <h3>Grant #{grant.id}{application ? ` · ${application.title}` : ""}</h3>
                      <p className="step-hint">{callTitle} · approved {date(grant.approvedAt)}</p>
                    </div>
                    <div className="record-result">
                      <strong>{eth(grant.amount)}</strong>
                      <span className={`phase phase-${grant.status === GrantStatus.Active ? "open" : "finalized"}`}>
                        {grantStatusLabel[grant.status]}
                      </span>
                    </div>
                  </div>
                  <div className="grant-stage-list">
                    {grant.stages.map((stage) => (
                      <div className="grant-stage" key={stage.index}>
                        <span>Stage {stage.index + 1} · {stage.percentBps / 100}%</span>
                        <strong>{eth(stage.amount)}</strong>
                        <span>{stageStatusLabel[stage.status]}</span>
                      </div>
                    ))}
                  </div>
                  <p className="step-hint">
                    {eth(grant.released)} released · {eth(grant.amount - grant.released)} remaining · recipient{" "}
                    <span title={grant.recipient}>{grant.recipient.slice(0, 6)}…{grant.recipient.slice(-4)}</span>
                  </p>
                  <a className="grant-details-link" href={`#/grant/${grant.id}`}>View grant details and history</a>
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </section>
  );
}

function Balance({ label, value }: { label: string; value: bigint }) {
  return (
    <article className="stat">
      <p>{label}</p>
      <strong>{eth(value)}</strong>
    </article>
  );
}

function GrantApprovalForm({
  application,
  callTitle,
  available,
  blocked,
  busy,
  onApprove,
}: {
  application: Application;
  callTitle: string;
  available: bigint;
  blocked: boolean;
  busy: boolean;
  onApprove: (application: Application, amount: bigint, stageShares: number[]) => Promise<void>;
}) {
  const [amountText, setAmountText] = useState(formatEther(application.requestedAmount));
  const [shares, setShares] = useState(DEFAULT_STAGE_SHARES);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState<bigint | null>(application.requestedAmount);
  const parsedShares = shares.map((share) => Number(share));
  const validShares =
    parsedShares.length === 3 &&
    parsedShares.every((share) => Number.isInteger(share) && share > 0 && share <= 100) &&
    parsedShares.reduce((sum, share) => sum + share, 0) === 100;
  const validAmount = amount !== null && amount > 0n && amount <= application.requestedAmount;
  const enoughBalance = amount !== null && amount <= available;
  const canApprove = !blocked && !busy && validAmount && enoughBalance && validShares;

  function updateAmount(value: string) {
    setAmountText(value);
    setError(null);
    try {
      setAmount(value.trim() ? parseEther(value.trim()) : null);
    } catch {
      setAmount(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    let parsedAmount: bigint;
    try {
      parsedAmount = parseEther(amountText.trim());
    } catch {
      setError("Enter a valid grant amount in ETH with no more than 18 decimal places.");
      return;
    }
    if (parsedAmount <= 0n) {
      setError("The approved grant amount must be greater than zero.");
      return;
    }
    if (parsedAmount > application.requestedAmount) {
      setError("The approved amount cannot exceed the applicant's requested amount.");
      return;
    }
    if (parsedAmount > available) {
      setError("The available treasury balance is too low for this grant.");
      return;
    }
    if (!validShares) {
      setError("Enter three whole-number stage percentages greater than zero that add up to 100%.");
      return;
    }

    await onApprove(application, parsedAmount, parsedShares.map((share) => share * 100));
  }

  return (
    <article className="record">
      <div className="record-heading">
        <div>
          <h3>#{application.id} {application.title}</h3>
          <p className="step-hint">
            {callTitle} · rank {application.rank} · requested {eth(application.requestedAmount)}
          </p>
        </div>
        <span className="phase phase-open">Selected</span>
      </div>
      <form className="award-form" onSubmit={(event) => void submit(event)}>
        <label>
          Grant amount (ETH)
          <input
            inputMode="decimal"
            max={formatEther(application.requestedAmount)}
            min="0.000000000000000001"
            step="any"
            type="number"
            value={amountText}
            onChange={(event) => updateAmount(event.target.value)}
          />
        </label>
        {shares.map((share, index) => (
          <label key={index}>
            Stage {index + 1} (%)
            <input
              max="100"
              min="1"
              step="1"
              type="number"
              value={share}
              onChange={(event) =>
                setShares((current) => current.map((value, position) => (position === index ? event.target.value : value)))
              }
            />
          </label>
        ))}
        <button className="form-button award-submit" type="submit" disabled={!canApprove}>
          {busy ? "Waiting for confirmation…" : "Approve grant"}
        </button>
        {error && <p className="form-error award-feedback" role="alert">{error}</p>}
        {!error && amount !== null && amount > available && (
          <p className="form-error award-feedback" role="alert">
            Available treasury: {eth(available)}. Fund the treasury or approve a smaller amount.
          </p>
        )}
        {!error && amount !== null && amount > application.requestedAmount && (
          <p className="form-error award-feedback" role="alert">
            The approved amount cannot exceed the requested {eth(application.requestedAmount)}.
          </p>
        )}
        {!validShares && <p className="award-feedback">Stage percentages must be whole numbers and total 100%.</p>}
        <p className="privacy-note award-feedback">
          Payments will be split into {shares.join("% / ")}%. The contract enforces winner status, requested budget, and treasury coverage.
        </p>
      </form>
    </article>
  );
}
