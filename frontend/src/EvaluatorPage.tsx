import { useEffect, useState, type ReactNode } from "react";
import type { ContractTransactionResponse, Signer } from "ethers";
import { CHAIN_ID, registryWith } from "./lib/chain";
import { conflictReasonLabel, date, eth, sameAddr, statusLabel, weighted } from "./lib/format";
import { fetchDocument, type VerifiedDocument } from "./lib/offchain";
import {
  AppStatus,
  CallPhase,
  ConflictReason,
  ConflictStatus,
  CRITERIA,
  type Application,
  type GrantCall,
  type Review,
} from "./lib/types";
import { useApp } from "./state/AppContext";

const MAX_FEEDBACK_BYTES = 2000;
const MAX_NOTE_BYTES = 500;
const CONFLICT_REASONS = [
  ConflictReason.ResearchTeamMember,
  ConflictReason.PersonalRelationship,
  ConflictReason.ProfessionalRelationship,
  ConflictReason.FinancialInterest,
  ConflictReason.Other,
];

/** The contract limits text by UTF-8 bytes, not characters. */
const byteLength = (text: string) => new TextEncoder().encode(text).length;

interface Assignment {
  application: Application;
  review: Review;
}

function isOutstanding({ review }: Assignment) {
  return review.assigned && !review.evaluation.submitted && review.conflict.status !== ConflictStatus.Conflict;
}

export function EvaluatorPage() {
  const { data, wallet, roles, wrongNetwork, connect, switchNetwork } = useApp();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (!data) return null;

  const assignments: Assignment[] = wallet.address
    ? data.applications.flatMap((application) => {
        const review = application.reviews.find((item) => sameAddr(item.evaluator, wallet.address!));
        return review ? [{ application, review }] : [];
      })
    : [];
  const current =
    assignments.find(({ application }) => application.id === selectedId) ??
    assignments.find(isOutstanding) ??
    assignments[0];
  const currentCall = current && data.calls.find((call) => call.id === current.application.callId);

  return (
    <section className="section evaluator-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Evaluation committee</p>
          <h1 className="page-title">Evaluator workspace</h1>
        </div>
        {wallet.address && <span className="section-count">{assignments.filter(isOutstanding).length} outstanding</span>}
      </div>

      {!wallet.address ? (
        <div className="application-notice" role="status">
          <p>Connect an evaluator wallet to see the applications assigned to you.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      ) : (
        <>
          {wrongNetwork && (
            <div className="application-notice" role="alert">
              <p>Your wallet is connected to the wrong network. Switch to chain {CHAIN_ID} to continue.</p>
              <button type="button" className="form-button" onClick={() => void switchNetwork()}>
                Switch network
              </button>
            </div>
          )}
          {!current || !currentCall ? (
            <div className="empty-state">
              <h3>No assigned applications</h3>
              <p>
                {roles.isEvaluator
                  ? "Applications will appear here when a grant manager assigns them to you."
                  : "This wallet is not registered as an evaluator."}
              </p>
            </div>
          ) : (
            <div className="evaluator-layout">
              <nav className="assignment-list" aria-label="Assigned applications">
                {assignments.map(({ application, review }) => (
                  <button
                    key={application.id}
                    type="button"
                    className="assignment"
                    aria-current={application.id === current.application.id}
                    onClick={() => setSelectedId(application.id)}
                  >
                    <strong>
                      #{application.id} {application.title}
                    </strong>
                    <ReviewBadge review={review} />
                  </button>
                ))}
              </nav>
              <Workspace
                key={`${wallet.address}-${current.application.id}`}
                application={current.application}
                review={current.review}
                call={currentCall}
                onAction={() => setSelectedId(current.application.id)}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ReviewBadge({ review }: { review: Review }) {
  const [tone, label] = review.evaluation.voided
    ? ["finalized", "Evaluation voided"]
    : review.evaluation.submitted
      ? ["open", "Evaluation submitted"]
      : review.conflict.status === ConflictStatus.Conflict
        ? ["evaluation", "Conflict declared"]
        : !review.assigned
          ? ["finalized", "Unassigned"]
          : review.conflict.status === ConflictStatus.NoConflict
            ? ["evaluation", "Ready to score"]
            : ["evaluation", "Declaration needed"];
  return <span className={`phase phase-${tone}`}>{label}</span>;
}

function Workspace({
  application,
  review,
  call,
  onAction,
}: {
  application: Application;
  review: Review;
  call: GrantCall;
  onAction: () => void;
}) {
  const { runTx, roles, wrongNetwork } = useApp();
  const [busy, setBusy] = useState(false);

  async function send(label: string, build: (signer: Signer) => Promise<ContractTransactionResponse>) {
    onAction();
    setBusy(true);
    try {
      await runTx(`${label} (application #${application.id})`, build);
    } finally {
      setBusy(false);
    }
  }

  const blocked = busy || wrongNetwork || !review.assigned || call.phase === CallPhase.Finalized;

  return (
    <div className="workspace">
      <Proposal application={application} call={call} />
      <ConflictStep
        review={review}
        blocked={blocked}
        onNoConflict={() =>
          send("Declare no conflict", (signer) => registryWith(signer).declareNoConflict(application.id))
        }
        onConflict={(reason, note) =>
          send("Declare conflict", (signer) => registryWith(signer).declareConflict(application.id, reason, note))
        }
      />
      <EvaluationStep
        application={application}
        review={review}
        call={call}
        blocked={blocked || !roles.isEvaluator}
        busy={busy}
        onSubmit={(scores, feedback) =>
          send("Submit evaluation", (signer) => registryWith(signer).submitEvaluation(application.id, scores, feedback))
        }
      />
    </div>
  );
}

function Panel({ eyebrow, title, aside, children }: { eyebrow: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <article className="application-panel">
      <div className="application-panel-heading">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </article>
  );
}

interface ProposalDocument {
  applicant?: string;
  position?: string;
  department?: string;
  summary?: string;
  description?: string;
  team?: string[];
  budget?: { item: string; eth: number }[];
}

function Proposal({ application, call }: { application: Application; call: GrantCall }) {
  const [document, setDocument] = useState<VerifiedDocument<ProposalDocument> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchDocument<ProposalDocument>(application.documentURI, application.documentHash).then((result) => {
      if (active) setDocument(result);
    });
    return () => {
      active = false;
    };
  }, [application.documentURI, application.documentHash]);

  const proposal = document?.data;
  const author = [proposal?.applicant, proposal?.position, proposal?.department].filter(Boolean).join(" · ");

  return (
    <Panel
      eyebrow={`Application #${application.id}`}
      title={application.title}
      aside={<span className="application-limit">{statusLabel[application.status]}</span>}
    >
      <dl className="call-details">
        <div>
          <dt>Grant call</dt>
          <dd>{call.title}</dd>
        </div>
        <div>
          <dt>Requested amount</dt>
          <dd>{eth(application.requestedAmount)}</dd>
        </div>
      </dl>
      <div className="proposal">
        {!document ? (
          <p role="status">Loading proposal…</p>
        ) : !proposal ? (
          <p className="form-error">The proposal document is unavailable: {document.error}</p>
        ) : (
          <>
            {document.verified ? (
              <p className="form-success">The document matches the hash recorded on the blockchain.</p>
            ) : (
              <p className="form-error" role="alert">
                This document does not match its on-chain hash. It was changed after submission.
              </p>
            )}
            {author && <p className="application-limit">{author}</p>}
            {proposal.summary && <p><strong>{proposal.summary}</strong></p>}
            {proposal.description && <p>{proposal.description}</p>}
            {Array.isArray(proposal.team) && proposal.team.length > 0 && <p>Team: {proposal.team.join(", ")}</p>}
            {Array.isArray(proposal.budget) && proposal.budget.length > 0 && (
              <ul className="budget">
                {proposal.budget.map((entry, index) => (
                  <li key={index}>
                    <span>{entry.item}</span>
                    <strong>{entry.eth} ETH</strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

function ConflictStep({
  review,
  blocked,
  onNoConflict,
  onConflict,
}: {
  review: Review;
  blocked: boolean;
  onNoConflict: () => Promise<void>;
  onConflict: (reason: ConflictReason, note: string) => Promise<void>;
}) {
  const [declaring, setDeclaring] = useState(false);
  const [reason, setReason] = useState(ConflictReason.ResearchTeamMember);
  const [note, setNote] = useState("");
  const { conflict, evaluation } = review;
  const noteTooLong = byteLength(note.trim()) > MAX_NOTE_BYTES;

  return (
    <Panel eyebrow="Step 1" title="Conflict of interest">
      {conflict.status === ConflictStatus.Conflict ? (
        <p className="application-notice" role="status">
          You declared a conflict on {date(conflict.declaredAt)}: {conflictReasonLabel[conflict.reason]}
          {conflict.note && ` (“${conflict.note}”)`}. You cannot score this application.
        </p>
      ) : (
        <>
          {conflict.status === ConflictStatus.NoConflict ? (
            <p className="form-success">You declared no conflict of interest on {date(conflict.declaredAt)}.</p>
          ) : (
            <p className="step-copy">
              Before scoring, declare whether you have a personal, professional or financial link to this project. Your
              declaration is public and recorded on-chain.
            </p>
          )}
          {!evaluation.submitted && !declaring && (
            <div className="step-actions">
              {conflict.status === ConflictStatus.Undeclared && (
                <button type="button" className="form-button" disabled={blocked} onClick={() => void onNoConflict()}>
                  I have no conflict
                </button>
              )}
              <button type="button" className="refresh-button" disabled={blocked} onClick={() => setDeclaring(true)}>
                Declare a conflict
              </button>
            </div>
          )}
          {!evaluation.submitted && declaring && (
            <form
              className="application-form conflict-form"
              onSubmit={(event) => {
                event.preventDefault();
                void onConflict(reason, note.trim());
              }}
            >
              <label className="field-wide">
                Reason
                <select value={reason} onChange={(event) => setReason(Number(event.target.value))}>
                  {CONFLICT_REASONS.map((option) => (
                    <option key={option} value={option}>
                      {conflictReasonLabel[option]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-wide">
                Note <span>(optional, public on-chain; do not include personal data)</span>
                <textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              {noteTooLong && <p className="form-error field-wide" role="alert">The note is too long.</p>}
              <p className="privacy-note field-wide">
                This cannot be undone. You will be permanently excluded from scoring this application.
              </p>
              <div className="step-actions field-wide">
                <button type="submit" className="form-button" disabled={blocked || noteTooLong}>
                  Record conflict
                </button>
                <button type="button" className="refresh-button" disabled={blocked} onClick={() => setDeclaring(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </Panel>
  );
}

function EvaluationStep({
  application,
  review,
  call,
  blocked,
  busy,
  onSubmit,
}: {
  application: Application;
  review: Review;
  call: GrantCall;
  blocked: boolean;
  busy: boolean;
  onSubmit: (scores: number[], feedback: string) => Promise<void>;
}) {
  const [scores, setScores] = useState<number[]>(() => CRITERIA.map(() => 5));
  const [feedback, setFeedback] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { conflict, evaluation } = review;

  if (evaluation.submitted) {
    return (
      <Panel eyebrow="Step 2" title="Your evaluation">
        {evaluation.voided ? (
          <p className="form-error">An administrator voided this evaluation: {evaluation.voidReason}</p>
        ) : (
          <p className="form-success">Submitted on {date(evaluation.submittedAt)}. It can no longer be changed.</p>
        )}
        <dl className="score-summary">
          {CRITERIA.map((criterion, index) => (
            <div key={criterion}>
              <dt>{criterion}</dt>
              <dd>{evaluation.scores[index]}</dd>
            </div>
          ))}
          <div>
            <dt>Weighted score</dt>
            <dd>{weighted(evaluation.weightedScore)}</dd>
          </div>
        </dl>
        <p className="step-copy">{evaluation.feedback}</p>
      </Panel>
    );
  }

  const unavailable =
    conflict.status === ConflictStatus.Conflict
      ? "Scoring is unavailable because you declared a conflict of interest."
      : !review.assigned
        ? "You are no longer assigned to this application."
        : application.status === AppStatus.Ineligible
          ? "This application was marked ineligible."
          : call.phase === CallPhase.Open
            ? "Scoring opens once the deadline has passed and a grant manager closes submissions."
            : call.phase === CallPhase.Finalized
              ? "This grant call is finalized."
              : conflict.status === ConflictStatus.Undeclared
                ? "Complete step 1 to unlock scoring."
                : null;

  if (unavailable) {
    return (
      <Panel eyebrow="Step 2" title="Evaluation">
        <p className="application-notice">{unavailable}</p>
      </Panel>
    );
  }

  const total = scores.reduce((sum, value, index) => sum + value * call.weights[index], 0);
  const feedbackTooLong = byteLength(feedback.trim()) > MAX_FEEDBACK_BYTES;

  return (
    <Panel eyebrow="Step 2" title="Evaluation">
      <form
        className="application-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(scores, feedback.trim());
        }}
      >
        {CRITERIA.map((criterion, index) => (
          <label key={criterion} className="field-wide score-field">
            <div>
              {criterion} <span>(weight {call.weights[index]}%)</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={scores[index]}
              disabled={blocked}
              onChange={(event) =>
                setScores(scores.map((value, position) => (position === index ? Number(event.target.value) : value)))
              }
            />
            <output>{scores[index]}</output>
          </label>
        ))}
        <p className="weighted-score field-wide">
          Weighted score <strong>{weighted(total)} / 10</strong>
        </p>
        <label className="field-wide">
          Written feedback <span>(public on-chain)</span>
          <textarea required rows={4} value={feedback} disabled={blocked} onChange={(event) => setFeedback(event.target.value)} />
        </label>
        {feedbackTooLong && <p className="form-error field-wide" role="alert">The feedback is too long.</p>}
        <label className="field-wide confirm-field">
          <input type="checkbox" checked={confirmed} disabled={blocked} onChange={(event) => setConfirmed(event.target.checked)} />
          This evaluation is final. I understand it cannot be changed after submission.
        </label>
        <button
          type="submit"
          className="form-button field-wide"
          disabled={blocked || !confirmed || !feedback.trim() || feedbackTooLong}
        >
          {busy ? "Waiting for confirmation…" : "Submit evaluation"}
        </button>
      </form>
    </Panel>
  );
}
