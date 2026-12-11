import { useState } from "react";
import { isAddress, type ContractTransactionResponse, type Signer } from "ethers";
import { CreateCallForm } from "./CreateCallForm";
import { CHAIN_ID, registryWith } from "./lib/chain";
import { accountLabel, conflictReasonLabel, date, eth, phaseLabel, relative, sameAddr, score, shortAddr, statusLabel, weighted } from "./lib/format";
import { AppStatus, CallPhase, ConflictStatus, type Application, type ChainData, type GrantCall, type Review } from "./lib/types";
import { isReviewPending, Panel, ReviewBadge } from "./shared";
import { useApp } from "./state/AppContext";

const MAX_EVALUATORS_PER_APPLICATION = 7;

type Send = (label: string, build: (signer: Signer) => Promise<ContractTransactionResponse>) => Promise<boolean>;

const accountName = (address: string) => accountLabel(address) ?? shortAddr(address);

function defaultCall({ calls, applications }: ChainData) {
  const received = calls.filter((call) => applications.some((application) => application.callId === call.id));
  return received.find((call) => call.phase !== CallPhase.Finalized) ?? received.at(-1) ?? calls.at(-1);
}

export function AdminPage() {
  const { data, wallet, roles, wrongNetwork, connect, switchNetwork, runTx } = useApp();
  const [callId, setCallId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);

  if (!data) return null;

  const call = data.calls.find((item) => item.id === callId) ?? defaultCall(data);
  const blocked = busy || wrongNetwork || !roles.isManager;

  const send: Send = async (label, build) => {
    // Stay on this call when the action changes which one is shown by default.
    if (call) setCallId(call.id);
    setBusy(true);
    try {
      return (await runTx(label, build)) !== null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Grant management</p>
          <h1 className="page-title">Selection</h1>
        </div>
        <div className="heading-actions">
          {call && (
            <label className="call-picker">
              Grant call
              <select value={call.id} onChange={(event) => setCallId(Number(event.target.value))}>
                {data.calls.map((item) => (
                  <option key={item.id} value={item.id}>
                    #{item.id} {item.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {roles.isManager && !creating && (
            <button type="button" className="form-button" disabled={blocked} onClick={() => setCreating(true)}>
              New grant call
            </button>
          )}
        </div>
      </div>

      {!wallet.address ? (
        <div className="application-notice" role="status">
          <p>Connect a grant manager wallet to manage the selection.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      ) : wrongNetwork ? (
        <div className="application-notice" role="alert">
          <p>Your wallet is connected to the wrong network. Switch to chain {CHAIN_ID} to continue.</p>
          <button type="button" className="form-button" onClick={() => void switchNetwork()}>
            Switch network
          </button>
        </div>
      ) : (
        !roles.isManager && (
          <p className="application-notice" role="status">This wallet is not a grant manager, so this page is read-only.</p>
        )
      )}

      <div className="workspace">
        {creating && (
          <CreateCallForm
            chainTime={data.chainTime}
            blocked={blocked}
            onCreated={(id) => {
              setCallId(id);
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        )}
        {call ? (
          <CallSelection key={call.id} call={call} data={data} blocked={blocked} send={send} />
        ) : (
          <div className="empty-state">
            <h3>No grant calls yet</h3>
            <p>Applications can be managed here once a grant call is published.</p>
          </div>
        )}
        <Evaluators data={data} blocked={blocked} send={send} />
      </div>
    </section>
  );
}

function CallSelection({ call, data, blocked, send }: { call: GrantCall; data: ChainData; blocked: boolean; send: Send }) {
  const applications = data.applications.filter((application) => application.callId === call.id);
  const eligible = applications.filter((application) => application.status !== AppStatus.Ineligible);
  const notReady = eligible.filter((application) => application.status !== AppStatus.Evaluated);
  const finalized = call.phase === CallPhase.Finalized;
  const ordered = finalized
    ? [...applications].sort((a, b) => (a.rank || Infinity) - (b.rank || Infinity) || a.id - b.id)
    : applications;

  return (
    <>
      <Panel
        eyebrow={`Call #${call.id}`}
        title={call.title}
        aside={<span className="application-limit">{phaseLabel[call.phase]}</span>}
      >
        <dl className="call-details">
          <div>
            <dt>Deadline</dt>
            <dd>{date(call.deadline)} ({relative(call.deadline, data.chainTime)})</dd>
          </div>
          <div>
            <dt>Winners</dt>
            <dd>{finalized ? `${Math.min(call.maxWinners, eligible.length)} selected` : `Up to ${call.maxWinners}`}</dd>
          </div>
          {!finalized && (
            <div>
              <dt>Ready for selection</dt>
              <dd>{eligible.length - notReady.length} of {eligible.length} applications</dd>
            </div>
          )}
          <div>
            <dt>Evaluations needed</dt>
            <dd>At least {call.minEvaluations} per application</dd>
          </div>
        </dl>
        {call.phase === CallPhase.Open && (
          <div className="step-actions">
            <button
              type="button"
              className="form-button"
              disabled={blocked}
              onClick={() => void send(`Close submissions (call #${call.id})`, (signer) => registryWith(signer).closeSubmissions(call.id))}
            >
              Close submissions
            </button>
            <p className="step-hint">The contract accepts this only after the deadline. Evaluators can then start scoring.</p>
          </div>
        )}
        {call.phase === CallPhase.Evaluation && (
          <div className="step-actions">
            <button
              type="button"
              className="form-button"
              disabled={blocked || eligible.length === 0 || notReady.length > 0}
              onClick={() => void send(`Select winners (call #${call.id})`, (signer) => registryWith(signer).finalizeSelection(call.id))}
            >
              Select winners
            </button>
            <p className="step-hint">
              {notReady.length > 0
                ? `Still being evaluated: ${notReady.map((application) => `#${application.id}`).join(", ")}.`
                : "The contract ranks the applications by score and selects the winners. This is final."}
            </p>
          </div>
        )}
      </Panel>

      <Panel eyebrow="Applications" title={finalized ? "Final ranking" : "Evaluation progress"}>
        {ordered.length === 0 ? (
          <p className="step-copy">No applications have been submitted to this call.</p>
        ) : (
          <div className="record-list">
            {ordered.map((application) => (
              <ApplicationRecord
                key={application.id}
                application={application}
                call={call}
                data={data}
                blocked={blocked}
                send={send}
              />
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}

type ReasonRequest = { kind: "unassign" | "void"; evaluator: string } | { kind: "ineligible" };

function ApplicationRecord({
  application,
  call,
  data,
  blocked,
  send,
}: {
  application: Application;
  call: GrantCall;
  data: ChainData;
  blocked: boolean;
  send: Send;
}) {
  const { roles } = useApp();
  const [chosen, setChosen] = useState("");
  const [request, setRequest] = useState<ReasonRequest | null>(null);

  const finalized = call.phase === CallPhase.Finalized;
  const ineligible = application.status === AppStatus.Ineligible;
  const canAssign = !finalized && !ineligible && application.assignedCount < MAX_EVALUATORS_PER_APPLICATION;
  const candidates = data.evaluators.filter(
    ({ address, active }) =>
      active &&
      !sameAddr(address, application.applicant) &&
      !application.reviews.some((review) => sameAddr(review.evaluator, address) && (review.assigned || review.evaluation.submitted)),
  );
  const evaluator = candidates.some(({ address }) => address === chosen) ? chosen : "";
  const canMarkIneligible = !finalized && !ineligible && application.evaluationCount === 0 && application.voidedCount === 0;

  async function submitReason(reason: string) {
    if (!request) return;
    const id = application.id;
    const done =
      request.kind === "ineligible"
        ? await send(`Mark application #${id} ineligible`, (signer) => registryWith(signer).markIneligible(id, reason))
        : request.kind === "unassign"
          ? await send(`Unassign evaluator (application #${id})`, (signer) =>
              registryWith(signer).unassignEvaluator(id, request.evaluator, reason))
          : await send(`Void evaluation (application #${id})`, (signer) =>
              registryWith(signer).voidEvaluation(id, request.evaluator, reason));
    if (done) setRequest(null);
  }

  return (
    <section className={`record ${application.status === AppStatus.Selected ? "record-selected" : ""}`}>
      <div className="record-heading">
        <div>
          <h3>
            {application.rank > 0 && <span className="rank">{application.rank}</span>}#{application.id} {application.title}
          </h3>
          <p className="step-hint">
            {accountName(application.applicant)} · {eth(application.requestedAmount)}
          </p>
        </div>
        <div className="record-result">
          {application.evaluationCount > 0 && <strong>{score(application.finalScore)}</strong>}
          <span className={`phase phase-${application.status === AppStatus.Selected || application.status === AppStatus.Evaluated ? "open" : application.status === AppStatus.UnderReview ? "evaluation" : "finalized"}`}>
            {statusLabel[application.status]}
          </span>
        </div>
      </div>

      {ineligible && <p className="form-error">Ineligible: {application.ineligibilityReason}</p>}

      {application.reviews.length > 0 && (
        <ul className="review-list">
          {application.reviews.map((review) => (
            <li key={review.evaluator}>
              <div>
                <span title={review.evaluator}>{accountName(review.evaluator)}</span>
                <ReviewDetail review={review} />
              </div>
              <ReviewBadge review={review} />
              {!finalized && isReviewPending(review) && (
                <button type="button" className="link-button" disabled={blocked} onClick={() => setRequest({ kind: "unassign", evaluator: review.evaluator })}>
                  Unassign
                </button>
              )}
              {call.phase === CallPhase.Evaluation && roles.isAdmin && review.evaluation.submitted && !review.evaluation.voided && (
                <button type="button" className="link-button" disabled={blocked} onClick={() => setRequest({ kind: "void", evaluator: review.evaluator })}>
                  Void
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {request ? (
        <ReasonForm
          key={request.kind === "ineligible" ? request.kind : request.kind + request.evaluator}
          title={
            request.kind === "ineligible"
              ? "Mark this application ineligible"
              : request.kind === "unassign"
                ? `Unassign ${accountName(request.evaluator)}`
                : `Void the evaluation by ${accountName(request.evaluator)}`
          }
          warning={
            request.kind === "ineligible"
              ? "The application will be excluded from the selection. This cannot be undone."
              : request.kind === "unassign"
                ? "The evaluator can be assigned again later."
                : "The score will be removed and this evaluator cannot score the application again. This cannot be undone."
          }
          blocked={blocked}
          onSubmit={submitReason}
          onCancel={() => setRequest(null)}
        />
      ) : (
        (canAssign || canMarkIneligible) && (
          <div className="step-actions">
            {canAssign && candidates.length > 0 && (
              <>
                <select
                  className="inline-select"
                  aria-label={`Evaluator for application #${application.id}`}
                  value={evaluator}
                  disabled={blocked}
                  onChange={(event) => setChosen(event.target.value)}
                >
                  <option value="">Choose an evaluator…</option>
                  {candidates.map(({ address }) => (
                    <option key={address} value={address}>
                      {accountName(address)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="form-button"
                  disabled={blocked || !evaluator}
                  onClick={() =>
                    void send(`Assign evaluator (application #${application.id})`, (signer) =>
                      registryWith(signer).assignEvaluator(application.id, evaluator))
                  }
                >
                  Assign
                </button>
              </>
            )}
            {canMarkIneligible && (
              <button type="button" className="link-button" disabled={blocked} onClick={() => setRequest({ kind: "ineligible" })}>
                Mark ineligible
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
}

function ReviewDetail({ review: { conflict, evaluation } }: { review: Review }) {
  if (evaluation.voided) return <small>Voided: {evaluation.voidReason}</small>;
  if (evaluation.submitted) return <small>Score {weighted(evaluation.weightedScore)}: {evaluation.feedback}</small>;
  if (conflict.status === ConflictStatus.Conflict) {
    return (
      <small>
        {conflictReasonLabel[conflict.reason]}
        {conflict.note && `: ${conflict.note}`}
      </small>
    );
  }
  return null;
}

function ReasonForm({
  title,
  warning,
  blocked,
  onSubmit,
  onCancel,
}: {
  title: string;
  warning: string;
  blocked: boolean;
  onSubmit: (reason: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="application-form conflict-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(reason.trim());
      }}
    >
      <label className="field-wide">
        {title}
        <input required placeholder="Reason (public on-chain)" value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <p className="privacy-note field-wide">{warning}</p>
      <div className="step-actions field-wide">
        <button type="submit" className="form-button" disabled={blocked || !reason.trim()}>
          Confirm
        </button>
        <button type="button" className="refresh-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Evaluators({ data, blocked, send }: { data: ChainData; blocked: boolean; send: Send }) {
  const [address, setAddress] = useState("");
  const clean = address.trim();
  const registered = data.evaluators.some((evaluator) => evaluator.active && sameAddr(evaluator.address, clean));
  const activeEvaluators = data.evaluators.filter((evaluator) => evaluator.active);

  return (
    <Panel eyebrow="Committee" title="Evaluators" aside={<span className="application-limit">{activeEvaluators.length} active</span>}>
      <ul className="review-list">
        {activeEvaluators.map((evaluator) => {
          const open = data.applications.filter(
            (application) =>
              data.calls.find((call) => call.id === application.callId)?.phase !== CallPhase.Finalized &&
              application.reviews.some((review) => sameAddr(review.evaluator, evaluator.address) && isReviewPending(review)),
          );
          return (
            <li key={evaluator.address}>
              <div>
                <span title={evaluator.address}>{accountName(evaluator.address)}</span>
                <small>
                  {open.length === 0
                    ? "No outstanding evaluations"
                    : `Outstanding: ${open.map((application) => `#${application.id}`).join(", ")}. Unassign these before removing.`}
                </small>
              </div>
              <button
                type="button"
                className="link-button"
                disabled={blocked || open.length > 0}
                onClick={() => void send("Remove evaluator", (signer) => registryWith(signer).removeEvaluator(evaluator.address))}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="application-form conflict-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send("Register evaluator", (signer) => registryWith(signer).registerEvaluator(clean)).then((done) => {
            if (done) setAddress("");
          });
        }}
      >
        <label className="field-wide">
          Register an evaluator
          <input autoComplete="off" placeholder="Wallet address (0x…)" value={address} onChange={(event) => setAddress(event.target.value)} />
        </label>
        {clean && !isAddress(clean) && <p className="form-error field-wide">Enter a valid wallet address.</p>}
        {registered && <p className="form-error field-wide">This wallet is already an evaluator.</p>}
        <div className="step-actions field-wide">
          <button type="submit" className="form-button" disabled={blocked || !isAddress(clean) || registered}>
            Register evaluator
          </button>
        </div>
      </form>
    </Panel>
  );
}
