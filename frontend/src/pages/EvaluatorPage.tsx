import { useEffect, useState } from "react";
import { ReviewStatus, StatusBadge } from "../components/domain";
import { Address, Badge, Card, Empty, Field, IntegrityBadge, Modal, Notice, TxHash, useDocument } from "../components/ui";
import { registryWith } from "../lib/chain";
import { conflictReasonLabel, date, eth, sameAddr, weighted } from "../lib/format";
import { AppStatus, CRITERIA, CallPhase, ConflictReason, ConflictStatus, type Application, type ChainData, type Review } from "../lib/types";
import { useApp } from "../state/AppContext";

export function EvaluatorPage() {
  const { data, wallet, roles, connect } = useApp();
  const [selected, setSelected] = useState<number | null>(null);
  const me = wallet.address ?? "";
  const mine = (data?.applications ?? [])
    .map((a) => ({ app: a, review: a.reviews.find((r) => sameAddr(r.evaluator, me)) }))
    .filter((x): x is { app: Application; review: Review } => !!x.review);

  useEffect(() => {
    if (selected === null && mine.length) {
      const todo = mine.find((m) => m.review.assigned && !m.review.evaluation.submitted && m.review.conflict.status !== ConflictStatus.Conflict);
      setSelected((todo ?? mine[0]).app.id);
    }
  }, [mine.length]);

  if (!data) return null;
  const current = mine.find((m) => m.app.id === selected);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Evaluation committee</div>
          <h1>Evaluator workspace</h1>
        </div>
      </div>
      {!wallet.address ? (
        <Notice>
          Connect an evaluator wallet. <button className="link-btn" onClick={connect}>Connect wallet →</button>
        </Notice>
      ) : !roles.isEvaluator ? (
        <Notice tone="warning">
          The connected account does not hold EVALUATOR_ROLE. Any evaluation it submits will be rejected by the smart
          contract.
        </Notice>
      ) : null}

      {wallet.address && (
        <div className="eval-layout">
          <Card title="Assigned applications" subtitle={`${mine.filter((m) => m.review.assigned).length} assignment(s)`}>
            {mine.length === 0 ? (
              <Empty>No applications assigned to this wallet.</Empty>
            ) : (
              <ul className="assign-list">
                {mine.map(({ app, review }) => (
                  <li key={app.id} className={selected === app.id ? "active" : ""} onClick={() => setSelected(app.id)}>
                    <div className="strong">
                      #{app.id} {app.title}
                    </div>
                    <div className="assign-meta">
                      <ReviewStatus review={review} />
                      <span className="muted small">{eth(app.requestedAmount)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div>{current ? <Workspace app={current.app} review={current.review} data={data} /> : <Empty>Select an application.</Empty>}</div>
        </div>
      )}

      {mine.some((m) => m.review.evaluation.submitted) && (
        <Card title="My evaluation history" subtitle="Submitted evaluations are immutable on-chain">
          <table className="table">
            <thead>
              <tr>
                <th>Application</th>
                {CRITERIA.map((c) => (
                  <th key={c} className="num">
                    {c.split(" ")[0]}
                  </th>
                ))}
                <th className="num">Weighted</th>
                <th>Submitted</th>
                <th>Transaction</th>
              </tr>
            </thead>
            <tbody>
              {mine
                .filter((m) => m.review.evaluation.submitted)
                .map(({ app, review }) => (
                  <tr key={app.id}>
                    <td>
                      <a href={`#/application/${app.id}`}>#{app.id}</a> {app.title}
                      {review.evaluation.voided && <Badge tone="danger">voided</Badge>}
                    </td>
                    {review.evaluation.scores.map((s, i) => (
                      <td key={i} className="num">
                        {s}
                      </td>
                    ))}
                    <td className="num strong">{weighted(review.evaluation.weightedScore)}</td>
                    <td className="small">{date(review.evaluation.submittedAt)}</td>
                    <td>
                      <TxHash
                        hash={
                          data.events.find(
                            (e) => e.name === "EvaluationSubmitted" && Number(e.args.applicationId) === app.id && sameAddr(String(e.args.evaluator), wallet.address!),
                          )?.txHash
                        }
                      />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function Workspace({ app, review, data }: { app: Application; review: Review; data: ChainData }) {
  const { runTx } = useApp();
  const call = data.calls.find((c) => c.id === app.callId)!;
  const doc = useDocument<any>(app.documentURI, app.documentHash);
  const [scores, setScores] = useState([5, 5, 5, 5]);
  const [feedback, setFeedback] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [coiOpen, setCoiOpen] = useState(false);
  const [reason, setReason] = useState<ConflictReason>(ConflictReason.ResearchTeamMember);
  const [note, setNote] = useState("");

  useEffect(() => {
    setScores([5, 5, 5, 5]);
    setFeedback("");
    setConfirm(false);
  }, [app.id]);

  const preview = scores.reduce((s, v, i) => s + v * call.weights[i], 0);
  const { conflict, evaluation } = review;
  const finalized = call.phase === CallPhase.Finalized;
  const canScore =
    review.assigned &&
    conflict.status === ConflictStatus.NoConflict &&
    !evaluation.submitted &&
    call.phase === CallPhase.Evaluation &&
    (app.status === AppStatus.UnderReview || app.status === AppStatus.Evaluated);

  return (
    <>
      <Card title={app.title} subtitle={`Application #${app.id} · ${call.title}`} actions={<StatusBadge status={app.status} />}>
        <dl className="kv">
          <dt>Applicant wallet</dt>
          <dd>
            <Address value={app.applicant} />
          </dd>
          <dt>Requested budget</dt>
          <dd>{eth(app.requestedAmount)}</dd>
          <dt>Proposal document</dt>
          <dd>
            <IntegrityBadge doc={doc} hash={app.documentHash} />
          </dd>
        </dl>
        {doc?.data && (
          <div className="proposal">
            {doc.data.applicant && (
              <p className="small muted">
                {doc.data.applicant} · {doc.data.position} · {doc.data.department}
              </p>
            )}
            {doc.data.summary && <p className="strong">{doc.data.summary}</p>}
            {doc.data.description && <p>{doc.data.description}</p>}
            {Array.isArray(doc.data.team) && (
              <p className="small">
                <strong>Team:</strong> {doc.data.team.join(", ")}
              </p>
            )}
            {Array.isArray(doc.data.budget) && (
              <table className="table compact">
                <tbody>
                  {doc.data.budget.map((b: any) => (
                    <tr key={b.item}>
                      <td>{b.item}</td>
                      <td className="num">{b.eth} ETH</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>

      <Card title="Step 1 · Conflict of interest declaration">
        {conflict.status === ConflictStatus.Undeclared && (
          <>
            <p>
              Before you can score this application you must declare whether you have a conflict of interest (research
              team membership, personal or professional relationship, financial interest). The declaration is recorded
              on-chain.
            </p>
            <div className="inline-actions">
              <button className="btn btn-primary" disabled={finalized} onClick={() => runTx(`Declare no conflict – #${app.id}`, (s) => registryWith(s).declareNoConflict(app.id))}>
                I have no conflict of interest
              </button>
              <button className="btn btn-outline warning-text" disabled={finalized} onClick={() => setCoiOpen(true)}>
                Declare a conflict of interest
              </button>
            </div>
          </>
        )}
        {conflict.status === ConflictStatus.NoConflict && (
          <div className="inline-actions">
            <Badge tone="success">No conflict declared · {date(conflict.declaredAt)}</Badge>
            {!evaluation.submitted && !finalized && (
              <button className="link-btn warning-text" onClick={() => setCoiOpen(true)}>
                I discovered a conflict…
              </button>
            )}
          </div>
        )}
        {conflict.status === ConflictStatus.Conflict && (
          <Notice tone="warning">
            <strong>Conflict declared:</strong> {conflictReasonLabel[conflict.reason]}
            {conflict.note && <> – “{conflict.note}”</>}. You are permanently excluded from scoring this application;
            the smart contract rejects any evaluation from this wallet.
          </Notice>
        )}
      </Card>

      <Card title="Step 2 · Evaluation">
        {evaluation.submitted ? (
          <>
            <Notice tone={evaluation.voided ? "danger" : "success"}>
              {evaluation.voided
                ? `This evaluation was voided by the administrator: ${evaluation.voidReason}`
                : `Evaluation submitted ${date(evaluation.submittedAt)}. It is immutable.`}
            </Notice>
            <div className="score-grid">
              {CRITERIA.map((c, i) => (
                <div key={c} className="score-cell">
                  <div className="muted small">
                    {c} ({call.weights[i]}%)
                  </div>
                  <div className="score-big">{evaluation.scores[i]}</div>
                </div>
              ))}
              <div className="score-cell score-total">
                <div className="muted small">Weighted</div>
                <div className="score-big">{weighted(evaluation.weightedScore)}</div>
              </div>
            </div>
            <p>
              <strong>Feedback:</strong> {evaluation.feedback}
            </p>
          </>
        ) : conflict.status === ConflictStatus.Conflict ? (
          <p className="muted">Not available – conflict of interest declared.</p>
        ) : call.phase === CallPhase.Open ? (
          <Notice>Scoring opens after the application deadline, once submissions are closed.</Notice>
        ) : !review.assigned ? (
          <p className="muted">You are no longer assigned to this application.</p>
        ) : (
          <div className="form">
            {conflict.status === ConflictStatus.Undeclared && <Notice>Complete step 1 first.</Notice>}
            {CRITERIA.map((c, i) => (
              <div key={c} className="slider-row">
                <div className="slider-label">
                  <span>{c}</span>
                  <span className="muted small">weight {call.weights[i]}%</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={scores[i]}
                  disabled={!canScore}
                  onChange={(e) => setScores(scores.map((s, j) => (j === i ? Number(e.target.value) : s)))}
                />
                <span className="slider-value">{scores[i]}</span>
              </div>
            ))}
            <div className="weighted-preview">
              Weighted score: <strong>{weighted(preview)}</strong> / 10
            </div>
            <Field label="Written feedback (public on-chain)">
              <textarea rows={4} value={feedback} disabled={!canScore} onChange={(e) => setFeedback(e.target.value)} maxLength={2000} />
            </Field>
            <label className="checkbox">
              <input type="checkbox" checked={confirm} disabled={!canScore} onChange={(e) => setConfirm(e.target.checked)} />
              I confirm this evaluation is final. It cannot be modified after submission.
            </label>
            <button
              className="btn btn-primary"
              disabled={!canScore || !confirm || !feedback.trim()}
              onClick={() => runTx(`Submit evaluation – #${app.id}`, (s) => registryWith(s).submitEvaluation(app.id, scores, feedback.trim()))}
            >
              Submit evaluation on-chain
            </button>
          </div>
        )}
      </Card>

      <Modal
        open={coiOpen}
        title="Declare a conflict of interest"
        onClose={() => setCoiOpen(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setCoiOpen(false)}>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              onClick={async () => {
                setCoiOpen(false);
                await runTx(`Declare conflict – #${app.id}`, (s) => registryWith(s).declareConflict(app.id, reason, note));
                setNote("");
              }}
            >
              Record declaration
            </button>
          </>
        }
      >
        <Notice tone="warning">
          This is irreversible. You will be excluded from scoring application #{app.id}, and the administrator will
          assign other evaluators if needed.
        </Notice>
        <Field label="Reason">
          <select value={reason} onChange={(e) => setReason(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((r) => (
              <option key={r} value={r}>
                {conflictReasonLabel[r as ConflictReason]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Short note (public, no personal data)">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
      </Modal>
    </>
  );
}
