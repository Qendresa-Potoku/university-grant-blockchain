import { GrantSummary, Lifecycle, PhaseBadge, RankingTable } from "../components/domain";
import { Badge, Card, Empty, IntegrityBadge, Stat, useDocument } from "../components/ui";
import { date, eth, relative } from "../lib/format";
import { AppStatus, CRITERIA, CallPhase, type GrantCall } from "../lib/types";
import { useApp } from "../state/AppContext";
import { go } from "../state/router";

/** The contract rejects applications from evaluators and managers. */
function useCanApply() {
  const { wallet, roles, access } = useApp();
  return !wallet.address || (access.applicant && !roles.isEvaluator && !roles.isManager);
}

export function PublicDashboard() {
  const { data } = useApp();
  const canApply = useCanApply();
  if (!data) return null;
  const { calls, applications, evaluators, grants, treasury } = data;
  const winners = applications.filter((a) => a.status === AppStatus.Selected).length;
  const conflicts = applications.reduce((s, a) => s + a.conflictCount, 0);
  const featured = [...calls].reverse().find((c) => applications.some((a) => a.callId === c.id)) ?? calls[0];

  return (
    <div className="page">
      <div className="hero">
        <div>
          <div className="eyebrow">Office for Research & Innovation</div>
          <h1>University Grant Management</h1>
          <p>
            Transparent, competitive research funding. Applications, conflict-of-interest declarations, evaluations,
            winner selection and every payment are recorded on the blockchain and can be audited by anyone.
          </p>
        </div>
        <div className="hero-actions">
          {canApply && (
            <button className="btn btn-gold" onClick={() => go("/applicant")}>
              Apply for a grant
            </button>
          )}
          <button className="btn btn-ghost-light" onClick={() => go("/audit")}>
            View audit log
          </button>
        </div>
      </div>

      <div className="stats">
        <Stat label="Active grant calls" value={calls.filter((c) => c.phase !== CallPhase.Finalized).length} hint={`${calls.length} total`} />
        <Stat label="Applications" value={applications.length} hint={`${applications.filter((a) => a.status === AppStatus.Ineligible).length} ineligible`} />
        <Stat label="Evaluators" value={evaluators.filter((e) => e.active).length} hint={`${conflicts} conflict(s) declared`} />
        <Stat label="Selected winners" value={winners} tone="gold" hint={`${grants.length} grant(s) approved`} />
        <Stat label="Disbursed" value={eth(treasury.released)} tone="success" hint={`Treasury ${eth(treasury.balance)}`} />
      </div>

      <h2 className="section-title">Grant calls</h2>
      <div className="grid-2">
        {calls.length === 0 && <Empty>No grant calls published yet.</Empty>}
        {calls.map((c) => (
          <CallCard key={c.id} call={c} now={data.chainTime} apps={applications.filter((a) => a.callId === c.id).length} />
        ))}
      </div>

      {featured && (
        <>
          <h2 className="section-title">
            Selection process · <span className="muted">{featured.title}</span>
          </h2>
          <Card>
            <Lifecycle call={featured} data={data} />
          </Card>
          <Card
            title={featured.phase === CallPhase.Finalized ? "Official ranking" : "Current ranking"}
            subtitle={`Top ${featured.maxWinners} eligible applications are selected automatically by the smart contract. Click a row for full evaluation details.`}
          >
            <RankingTable call={featured} data={data} />
          </Card>
        </>
      )}

      {grants.length > 0 && (
        <>
          <h2 className="section-title">Funded projects</h2>
          <div className="grid-2">
            {grants.map((g) => (
              <Card key={g.id}>
                <GrantSummary grant={g} app={applications.find((a) => a.id === g.applicationId)} />
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CallCard({ call, now, apps }: { call: GrantCall; now: number; apps: number }) {
  const canApply = useCanApply();
  const doc = useDocument<{ summary?: string; eligibility?: string[] }>(call.detailsURI, call.detailsHash);
  const open = call.phase === CallPhase.Open && call.deadline > now;
  return (
    <Card
      title={call.title}
      subtitle={`Call #${call.id}`}
      actions={<PhaseBadge phase={call.phase} />}
      className="call-card"
    >
      {doc?.data?.summary && <p>{doc.data.summary}</p>}
      <dl className="kv">
        <dt>Deadline</dt>
        <dd>
          {date(call.deadline)} <span className="muted small">({relative(call.deadline, now)})</span>
        </dd>
        <dt>Max. request</dt>
        <dd>{eth(call.maxRequestAmount)}</dd>
        <dt>Winners</dt>
        <dd>{call.maxWinners}</dd>
        <dt>Applications</dt>
        <dd>{apps}</dd>
        <dt>Min. evaluations</dt>
        <dd>{call.minEvaluations} eligible evaluator(s) per application</dd>
      </dl>
      <div className="chips">
        {CRITERIA.map((c, i) => (
          <span key={c} className="chip">
            {c} <strong>{call.weights[i]}%</strong>
          </span>
        ))}
      </div>
      {doc?.data?.eligibility && (
        <details className="details">
          <summary>Eligibility requirements</summary>
          <ul>
            {doc.data.eligibility.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
      <div className="card-foot">
        <IntegrityBadge doc={doc} hash={call.detailsHash} />
        {open && canApply && (
          <button className="btn btn-primary btn-sm" onClick={() => go("/applicant")}>
            Apply now
          </button>
        )}
        {!open && call.phase === CallPhase.Open && <Badge tone="warning">Deadline passed</Badge>}
      </div>
    </Card>
  );
}
