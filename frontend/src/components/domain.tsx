import type { ReactNode } from "react";
import {
  conflictReasonLabel,
  date,
  eth,
  phaseLabel,
  score,
  stageNames,
  stageStatusLabel,
  stageTone,
  statusLabel,
  statusTone,
  weighted,
} from "../lib/format";
import {
  AppStatus,
  CRITERIA,
  CallPhase,
  ConflictStatus,
  type Application,
  type ChainData,
  type ChainEvent,
  type Grant,
  type GrantCall,
  type Review,
} from "../lib/types";
import { go } from "../state/router";
import { Address, Badge, Empty, Progress, TxHash } from "./ui";

export function StatusBadge({ status }: { status: AppStatus }) {
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

export function PhaseBadge({ phase }: { phase: CallPhase }) {
  const tone = phase === CallPhase.Open ? "success" : phase === CallPhase.Evaluation ? "warning" : "gold";
  return <Badge tone={tone}>{phaseLabel[phase]}</Badge>;
}

/** Ranking exactly as the contract computes it (score desc, earlier id first). */
export function computeRanking(call: GrantCall, apps: Application[]) {
  if (call.phase === CallPhase.Finalized) {
    return call.ranking.map((id) => apps.find((a) => a.id === id)!).filter(Boolean);
  }
  return apps
    .filter((a) => a.callId === call.id && a.status !== AppStatus.Ineligible)
    .sort((a, b) => b.finalScore - a.finalScore || a.id - b.id);
}

export function RankingTable({ call, data, compact = false }: { call: GrantCall; data: ChainData; compact?: boolean }) {
  const apps = data.applications.filter((a) => a.callId === call.id);
  const ranked = computeRanking(call, apps);
  const ineligible = apps.filter((a) => a.status === AppStatus.Ineligible);
  const official = call.phase === CallPhase.Finalized;
  if (!apps.length) return <Empty>No applications submitted yet.</Empty>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{official ? "Rank" : "Prov."}</th>
            <th>Application</th>
            {!compact && <th>Applicant</th>}
            <th className="num">Evaluations</th>
            <th className="num">Conflicts</th>
            <th className="num">Final score</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((a, i) => {
            const winner = official ? a.status === AppStatus.Selected : i < call.maxWinners && a.status === AppStatus.Evaluated;
            return (
              <tr key={a.id} className={`clickable ${winner ? "row-winner" : ""}`} onClick={() => go(`/application/${a.id}`)}>
                <td>
                  <span className={`rank ${winner ? "rank-gold" : ""}`}>{official ? a.rank : i + 1}</span>
                </td>
                <td>
                  <div className="strong">{a.title}</div>
                  <div className="muted small">Application #{a.id} · requested {eth(a.requestedAmount)}</div>
                </td>
                {!compact && (
                  <td>
                    <Address value={a.applicant} />
                  </td>
                )}
                <td className="num">
                  {a.evaluationCount}/{a.assignedCount - a.conflictCount}
                </td>
                <td className="num">{a.conflictCount > 0 ? <Badge tone="warning">{a.conflictCount}</Badge> : "0"}</td>
                <td className="num">
                  <ScorePill value={a.finalScore} muted={a.evaluationCount === 0} />
                </td>
                <td>
                  <StatusBadge status={a.status} />
                </td>
              </tr>
            );
          })}
          {ineligible.map((a) => (
            <tr key={a.id} className="clickable row-muted" onClick={() => go(`/application/${a.id}`)}>
              <td>—</td>
              <td>
                <div className="strong">{a.title}</div>
                <div className="muted small">Excluded: {a.ineligibilityReason}</div>
              </td>
              {!compact && (
                <td>
                  <Address value={a.applicant} />
                </td>
              )}
              <td className="num">—</td>
              <td className="num">—</td>
              <td className="num">—</td>
              <td>
                <StatusBadge status={a.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!official && (
        <p className="muted small table-note">
          Provisional order computed from current on-chain scores. The official ranking is calculated by the{" "}
          <code>finalizeSelection</code> contract function once all evaluations are complete.
        </p>
      )}
    </div>
  );
}

export function ScorePill({ value, muted }: { value: number; muted?: boolean }) {
  if (muted) return <span className="muted">—</span>;
  const v = value / 10_000;
  const tone = v >= 8 ? "high" : v >= 7 ? "mid" : "low";
  return <span className={`score-pill score-${tone}`}>{score(value)}</span>;
}

export function ReviewStatus({ review }: { review: Review }) {
  const { conflict, evaluation, assigned } = review;
  if (evaluation.voided) return <Badge tone="danger">Voided</Badge>;
  if (evaluation.submitted) return <Badge tone="success">Submitted</Badge>;
  if (conflict.status === ConflictStatus.Conflict) return <Badge tone="warning">Conflict – excluded</Badge>;
  if (!assigned) return <Badge tone="muted">Unassigned</Badge>;
  if (conflict.status === ConflictStatus.NoConflict) return <Badge tone="info">No conflict · scoring pending</Badge>;
  return <Badge tone="neutral">Awaiting COI declaration</Badge>;
}

export function EvaluationsTable({
  app,
  call,
  events,
  showFeedback = true,
}: {
  app: Application;
  call?: GrantCall;
  events: ChainEvent[];
  showFeedback?: boolean;
}) {
  if (!app.reviews.length) return <Empty>No evaluators assigned yet.</Empty>;
  const txFor = (name: string, evaluator: string) =>
    events.find(
      (e) =>
        e.name === name &&
        Number(e.args.applicationId) === app.id &&
        String(e.args.evaluator).toLowerCase() === evaluator.toLowerCase(),
    )?.txHash;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Evaluator</th>
            <th>Status</th>
            {CRITERIA.map((c, i) => (
              <th key={c} className="num" title={c}>
                {c.split(" ")[0]}
                {call && <span className="muted small"> {call.weights[i]}%</span>}
              </th>
            ))}
            <th className="num">Weighted</th>
            <th>Transaction</th>
          </tr>
        </thead>
        <tbody>
          {app.reviews.map((r) => (
            <FragmentRow key={r.evaluator}>
              <tr className={r.conflict.status === ConflictStatus.Conflict || r.evaluation.voided ? "row-muted" : ""}>
                <td>
                  <Address value={r.evaluator} />
                </td>
                <td>
                  <ReviewStatus review={r} />
                </td>
                {CRITERIA.map((c, i) => (
                  <td key={c} className="num">
                    {r.evaluation.submitted ? r.evaluation.scores[i] : "—"}
                  </td>
                ))}
                <td className="num strong">{r.evaluation.submitted ? weighted(r.evaluation.weightedScore) : "—"}</td>
                <td>
                  <TxHash
                    hash={
                      r.evaluation.submitted
                        ? txFor("EvaluationSubmitted", r.evaluator)
                        : r.conflict.status === ConflictStatus.Conflict
                          ? txFor("ConflictDeclared", r.evaluator)
                          : undefined
                    }
                  />
                </td>
              </tr>
              {(showFeedback && r.evaluation.submitted) || r.conflict.status === ConflictStatus.Conflict ? (
                <tr className="row-detail">
                  <td colSpan={8}>
                    {r.conflict.status === ConflictStatus.Conflict ? (
                      <span>
                        <strong>Conflict of interest:</strong> {conflictReasonLabel[r.conflict.reason]}
                        {r.conflict.note && <> — “{r.conflict.note}”</>} · declared {date(r.conflict.declaredAt)}
                      </span>
                    ) : (
                      <span>
                        <strong>Feedback:</strong> {r.evaluation.feedback}
                        {r.evaluation.voided && (
                          <span className="danger-text"> · Voided by administrator: {r.evaluation.voidReason}</span>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ) : null}
            </FragmentRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function StageTimeline({ grant, events }: { grant: Grant; events: ChainEvent[] }) {
  const txFor = (name: string, stage: number) =>
    events.find((e) => e.name === name && Number(e.args.grantId) === grant.id && Number(e.args.stageIndex) === stage)?.txHash;
  return (
    <ol className="stages">
      {grant.stages.map((s) => (
        <li key={s.index} className={`stage stage-${s.status}`}>
          <div className="stage-dot">{s.index + 1}</div>
          <div className="stage-body">
            <div className="stage-head">
              <strong>
                Stage {s.index + 1} · {stageNames[s.index]}
              </strong>
              <Badge tone={stageTone[s.status]}>{stageStatusLabel[s.status]}</Badge>
            </div>
            <div className="muted small">
              {(s.percentBps / 100).toFixed(0)}% · {eth(s.amount)}
              {s.index === 0 ? " · unlocked by grant approval" : " · requires an approved report"}
            </div>
            <div className="stage-meta small">
              {s.reportSubmittedAt > 0 && (
                <span>
                  Report: <code title={s.reportHash}>{s.reportHash.slice(0, 12)}…</code> ({date(s.reportSubmittedAt)}) <TxHash hash={txFor("ReportSubmitted", s.index)} />
                </span>
              )}
              {s.rejectionReason && <span className="danger-text">Last report rejected: {s.rejectionReason}</span>}
              {s.approvedAt > 0 && (
                <span>
                  Approved {date(s.approvedAt)} <TxHash hash={txFor("ReportApproved", s.index)} />
                </span>
              )}
              {s.releasedAt > 0 && (
                <span>
                  Paid {date(s.releasedAt)} <TxHash hash={txFor("StageReleased", s.index)} />
                </span>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function GrantSummary({ grant, app }: { grant: Grant; app?: Application }) {
  const remaining = grant.amount - grant.released;
  return (
    <div className="grant-summary clickable" onClick={() => go(`/grant/${grant.id}`)}>
      <div className="grant-summary-head">
        <div>
          <div className="strong">Grant #{grant.id} · {app?.title ?? `Application #${grant.applicationId}`}</div>
          <div className="muted small">
            <Address value={grant.recipient} />
          </div>
        </div>
        <Badge tone={grant.status === 2 ? "success" : "info"}>{grant.status === 2 ? "Completed" : "Active"}</Badge>
      </div>
      <Progress value={Number(grant.released / 10n ** 14n)} max={Number(grant.amount / 10n ** 14n)} tone="success" />
      <div className="grant-summary-foot small">
        <span>
          Released <strong>{eth(grant.released)}</strong> of {eth(grant.amount)}
        </span>
        <span className="muted">Remaining {eth(remaining)}</span>
        <span className="muted">
          Stage {Math.min(grant.nextStage + 1, grant.stageCount)}/{grant.stageCount}
        </span>
      </div>
    </div>
  );
}

const LIFECYCLE = ["Submission", "Review & COI", "Evaluation", "Winner selection", "Grant approval", "Disbursement"];

export function Lifecycle({ call, data }: { call: GrantCall; data: ChainData }) {
  const apps = data.applications.filter((a) => a.callId === call.id);
  const grants = data.grants.filter((g) => g.callId === call.id);
  let step = 0;
  if (apps.some((a) => a.assignedCount > 0)) step = 1;
  if (call.phase >= CallPhase.Evaluation) step = 2;
  if (call.phase === CallPhase.Finalized) step = 3;
  if (grants.length) step = 4;
  if (grants.some((g) => g.released > 0n)) step = 5;
  const done = grants.length > 0 && grants.every((g) => g.status === 2);
  return (
    <ol className="lifecycle">
      {LIFECYCLE.map((label, i) => (
        <li key={label} className={i < step || (done && i === step) ? "done" : i === step ? "current" : ""}>
          <span className="lc-dot">{i < step || (done && i === step) ? "✓" : i + 1}</span>
          <span className="lc-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}
