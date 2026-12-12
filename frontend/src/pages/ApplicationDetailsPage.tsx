import { EvaluationsTable, ScorePill, StatusBadge } from "../components/domain";
import { Address, Badge, Card, Empty, IntegrityBadge, Stat, TxHash, useDocument } from "../components/ui";
import { date, eth, score } from "../lib/format";
import { AppStatus, CRITERIA, CallPhase } from "../lib/types";
import { useApp } from "../state/AppContext";
import { EventList } from "./AuditLogPage";

export function ApplicationDetailsPage({ id }: { id: number }) {
  const { data } = useApp();
  const app = data?.applications.find((a) => a.id === id);
  const doc = useDocument<any>(app?.documentURI, app?.documentHash);
  if (!data) return null;
  if (!app) return <Empty>Application #{id} does not exist.</Empty>;
  const call = data.calls.find((c) => c.id === app.callId)!;
  const grant = data.grants.find((g) => g.applicationId === app.id);
  const events = data.events.filter((e) => Number(e.args.applicationId) === app.id);
  const valid = app.reviews.filter((r) => r.evaluation.submitted && !r.evaluation.voided);
  const criterionAvg = CRITERIA.map((_, i) => (valid.length ? valid.reduce((s, r) => s + r.evaluation.scores[i], 0) / valid.length : 0));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            Application #{app.id} · <a href="#/">{call.title}</a>
          </div>
          <h1>{app.title}</h1>
        </div>
        <StatusBadge status={app.status} />
      </div>

      <div className="stats">
        <Stat label="Final score" value={app.evaluationCount ? score(app.finalScore) : "—"} hint="average of valid weighted scores" tone="gold" />
        <Stat label="Rank" value={app.rank ? `${app.rank} / ${call.ranking.length}` : call.phase === CallPhase.Finalized ? "—" : "pending"} />
        <Stat label="Requested budget" value={eth(app.requestedAmount)} />
        <Stat label="Evaluations" value={`${app.evaluationCount} valid`} hint={`${app.assignedCount} assigned · ${app.conflictCount} conflict · ${app.voidedCount} voided`} />
        <Stat
          label="Conflict of interest"
          value={app.conflictCount ? <Badge tone="warning">{app.conflictCount} declared</Badge> : <Badge tone="success">none</Badge>}
        />
      </div>

      <div className="grid-2-1">
        <Card title="Project proposal" subtitle="Off-chain document, integrity verified against the on-chain hash" actions={<IntegrityBadge doc={doc} hash={app.documentHash} />}>
          {doc?.data ? (
            <div className="proposal">
              <p className="small muted">
                {doc.data.applicant} · {doc.data.position} · {doc.data.department}
              </p>
              <p className="strong">{doc.data.summary}</p>
              <p>{doc.data.description}</p>
              {Array.isArray(doc.data.team) && (
                <p className="small">
                  <strong>Team:</strong> {doc.data.team.join(", ")}
                </p>
              )}
              {Array.isArray(doc.data.budget) && (
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Budget item</th>
                      <th className="num">ETH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.data.budget.map((b: any) => (
                      <tr key={b.item}>
                        <td>{b.item}</td>
                        <td className="num">{b.eth}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {doc.data.durationMonths && <p className="small muted">Duration: {doc.data.durationMonths} months</p>}
            </div>
          ) : (
            <p className="muted">{doc?.error ?? "Loading off-chain document…"}</p>
          )}
        </Card>
        <Card title="On-chain record">
          <dl className="kv">
            <dt>Applicant</dt>
            <dd>
              <Address value={app.applicant} />
            </dd>
            <dt>Submitted</dt>
            <dd>{date(app.submittedAt)}</dd>
            <dt>Document URI</dt>
            <dd>
              <code className="small break">{app.documentURI}</code>
            </dd>
            <dt>Document hash</dt>
            <dd>
              <code className="small break">{app.documentHash}</code>
            </dd>
            <dt>Submission tx</dt>
            <dd>
              <TxHash hash={events.find((e) => e.name === "ApplicationSubmitted")?.txHash} />
            </dd>
            {app.status === AppStatus.Ineligible && (
              <>
                <dt>Ineligible</dt>
                <dd className="danger-text">{app.ineligibilityReason}</dd>
              </>
            )}
            {grant && (
              <>
                <dt>Grant</dt>
                <dd>
                  <a href={`#/grant/${grant.id}`}>
                    Grant #{grant.id} · {eth(grant.amount)}
                  </a>
                </dd>
              </>
            )}
          </dl>
        </Card>
      </div>

      <Card title="Evaluation criteria & scores" subtitle="Scores 1–10 per criterion; weighted = Σ score × weight. Final = average over evaluators without conflict.">
        <div className="criteria-bars">
          {CRITERIA.map((c, i) => (
            <div key={c} className="criteria-bar">
              <div className="criteria-head">
                <span>
                  {c} <span className="muted small">{call.weights[i]}%</span>
                </span>
                <strong>{valid.length ? criterionAvg[i].toFixed(2) : "—"}</strong>
              </div>
              <div className="progress">
                <div className="progress-bar progress-info" style={{ width: `${criterionAvg[i] * 10}%` }} />
              </div>
            </div>
          ))}
          <div className="criteria-final">
            <span>Final score</span>
            <ScorePill value={app.finalScore} muted={!app.evaluationCount} />
          </div>
        </div>
        <EvaluationsTable app={app} call={call} events={data.events} />
      </Card>

      <Card title="Blockchain history" subtitle="All contract events referencing this application">
        <EventList events={events} />
      </Card>
    </div>
  );
}
