import { useEffect, useState } from "react";
import { fetchDocument, type VerifiedDocument } from "./lib/offchain";
import { AppStatus, CRITERIA } from "./lib/types";
import type { Application, ChainEvent } from "./lib/types";
import { date, eth, score, shortAddr, shortHash, statusLabel, weighted } from "./lib/format";
import { Panel } from "./shared";
import { useApp } from "./state/AppContext";

interface ProposalDocument {
  applicant?: string;
  position?: string;
  department?: string;
  summary?: string;
  description?: string;
  team?: string[];
  budget?: { item: string; eth: number }[];
  durationMonths?: number;
}

function referencesApplication(event: ChainEvent, applicationId: number) {
  const value = event.args.applicationId;
  return (
    (typeof value === "bigint" && value === BigInt(applicationId)) ||
    (typeof value === "number" && value === applicationId) ||
    (typeof value === "string" && value === String(applicationId))
  );
}

function statusPhase(status: AppStatus) {
  if (status === AppStatus.Selected || status === AppStatus.Evaluated) return "open";
  if (status === AppStatus.UnderReview) return "evaluation";
  return "finalized";
}

export function ApplicationDetailsPage({ id }: { id: number }) {
  const { data, wallet, connect } = useApp();
  const application = data?.applications.find((item) => item.id === id);
  const isOwner = Boolean(application && wallet.address && application.applicant.toLowerCase() === wallet.address.toLowerCase());
  const [document, setDocument] = useState<VerifiedDocument<ProposalDocument> | null>(null);

  useEffect(() => {
    if (!application || !isOwner) {
      setDocument(null);
      return;
    }

    let active = true;
    setDocument(null);
    void fetchDocument<ProposalDocument>(application.documentURI, application.documentHash).then((result) => {
      if (active) setDocument(result);
    });
    return () => {
      active = false;
    };
  }, [application?.documentHash, application?.documentURI, isOwner]);

  if (!data) return null;
  if (!application) {
    return (
      <section className="section workspace-page">
        <div className="empty-state">
          <h2>Application not found</h2>
          <p>There is no application with ID #{id}.</p>
          <a className="grant-details-link" href="#/my-applications">Return to My applications</a>
        </div>
      </section>
    );
  }
  if (!wallet.address) {
    return (
      <section className="section workspace-page">
        <div className="application-notice" role="status">
          <p>Connect the applicant wallet to view this application’s proposal details.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      </section>
    );
  }
  if (!isOwner) {
    return (
      <section className="section workspace-page">
        <div className="application-notice" role="alert">
          <p>This proposal detail view is only available to the wallet that submitted the application.</p>
          <a className="grant-details-link" href="#/my-applications">Go to My applications</a>
        </div>
      </section>
    );
  }

  const call = data.calls.find((item) => item.id === application.callId);
  const validReviews = application.reviews.filter(
    (review) => review.evaluation.submitted && !review.evaluation.voided,
  );
  const events = data.events
    .filter((event) => referencesApplication(event, application.id))
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
  const grant = data.grants.find((item) => item.applicationId === application.id);
  const proposal = document?.data;
  const criteriaAverages = CRITERIA.map((_, index) =>
    validReviews.length
      ? validReviews.reduce((total, review) => total + review.evaluation.scores[index], 0) / validReviews.length
      : 0,
  );

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            Application #{application.id} · {call?.title ?? `Grant call #${application.callId}`}
          </p>
          <h1 className="page-title">{application.title}</h1>
        </div>
        <div className="record-result">
          <span className={`phase phase-${statusPhase(application.status)}`}>
            {statusLabel[application.status]}
          </span>
          <a className="grant-details-link" href="#/my-applications">Back to My applications</a>
        </div>
      </div>

      <div className="stats application-detail-stats" aria-label="Application summary">
        <article className="stat">
          <p>Final score</p>
          <strong>{application.evaluationCount > 0 ? score(application.finalScore) : "Pending"}</strong>
        </article>
        <article className="stat">
          <p>Rank</p>
          <strong>{application.rank > 0 ? application.rank : "Pending"}</strong>
        </article>
        <article className="stat">
          <p>Requested amount</p>
          <strong>{eth(application.requestedAmount)}</strong>
        </article>
        <article className="stat">
          <p>Valid evaluations</p>
          <strong>{application.evaluationCount}</strong>
        </article>
      </div>

      <Panel eyebrow="Proposal" title="Submitted details">
        {!document ? (
          <p role="status">Loading proposal document…</p>
        ) : !proposal ? (
          <p className="form-error" role="alert">
            Proposal document unavailable: {document.error ?? "The document is empty."}
          </p>
        ) : (
          <>
            <p className={document.verified ? "form-success" : "form-error"} role={document.verified ? "status" : "alert"}>
              {document.verified
                ? "The document matches the hash recorded on-chain."
                : "This document does not match its on-chain hash."}
            </p>
            {(proposal.applicant || proposal.position || proposal.department) && (
              <p className="step-hint">
                {[proposal.applicant, proposal.position, proposal.department].filter(Boolean).join(" · ")}
              </p>
            )}
            {proposal.summary && <p className="proposal-summary">{proposal.summary}</p>}
            {proposal.description && <p className="proposal-description">{proposal.description}</p>}
            {proposal.team && proposal.team.length > 0 && (
              <p><strong>Team:</strong> {proposal.team.join(", ")}</p>
            )}
            {proposal.durationMonths && <p><strong>Duration:</strong> {proposal.durationMonths} months</p>}
            {proposal.budget && proposal.budget.length > 0 && (
              <ul className="proposal-budget">
                {proposal.budget.map((item, index) => (
                  <li key={`${item.item}-${index}`}>
                    <span>{item.item}</span>
                    <strong>{item.eth} ETH</strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {grant && (
          <p>
            <a className="grant-details-link" href={`#/grant/${grant.id}`}>
              View approved grant #{grant.id}
            </a>
          </p>
        )}
      </Panel>

      <Panel eyebrow="Selection" title="Evaluation results">
        {validReviews.length === 0 ? (
          <p className="step-copy">Valid evaluations will appear here when the committee completes its reviews.</p>
        ) : (
          <>
            <div className="criteria-bars">
              {CRITERIA.map((criterion, index) => (
                <div className="criteria-bar" key={criterion}>
                  <div className="criteria-head">
                    <span>{criterion}</span>
                    <strong>{criteriaAverages[index].toFixed(2)} / 10</strong>
                  </div>
                  <div className="progress">
                    <div className="progress-bar progress-info" style={{ width: `${criteriaAverages[index] * 10}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <ul className="review-list">
              {validReviews.map((review) => (
                <li key={review.evaluator}>
                  <div>
                    <span>Evaluator {shortAddr(review.evaluator)}</span>
                    <small>
                      Weighted score {weighted(review.evaluation.weightedScore)} ·{" "}
                      {review.evaluation.scores.map((value, index) => `${CRITERIA[index]} ${value}/10`).join(" · ")}
                    </small>
                    {review.evaluation.feedback && <small>{review.evaluation.feedback}</small>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <Panel eyebrow="Transparency" title="Application history" aside={<a href="#/audit-log">Full audit log</a>}>
        {events.length === 0 ? (
          <p className="step-copy">No application events are available yet.</p>
        ) : (
          <ol className="audit-list" aria-label={`Events for application ${application.id}`}>
            {events.map((event) => (
              <li className="audit-event" key={`${event.txHash}-${event.logIndex}`}>
                <div className="audit-event-heading">
                  <div>
                    <div className="audit-event-title">
                      <h3>{event.name}</h3>
                      <span className="phase">{event.contract === "Registry" ? "Grant registry" : "Grant management"}</span>
                    </div>
                    <p className="audit-event-meta">Block #{event.blockNumber} · {date(event.timestamp)}</p>
                  </div>
                  <code className="audit-tx-hash" title={event.txHash}>{shortHash(event.txHash)}</code>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </section>
  );
}
