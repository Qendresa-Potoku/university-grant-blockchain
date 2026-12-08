import { date, eth, grantStatusLabel, shortHash, stageStatusLabel } from "./lib/format";
import { StageStatus, type ChainEvent } from "./lib/types";
import { useApp } from "./state/AppContext";

function isGrantEvent(event: ChainEvent, grantId: number) {
  const value = event.args.grantId;
  return (
    event.contract === "Management" &&
    ((typeof value === "bigint" && value === BigInt(grantId)) || (typeof value === "number" && value === grantId))
  );
}

function formatValue(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value || "—";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return String(value);
}

function formatEventValue(name: string, value: unknown): string {
  if ((name === "amount" || name === "totalReleased") && typeof value === "bigint") return eth(value);
  if (name === "stageIndex" && (typeof value === "bigint" || typeof value === "number")) {
    return `Stage ${Number(value) + 1}`;
  }
  if (name === "stageBps" && Array.isArray(value)) {
    return value.map((share) => `${Number(share) / 100}%`).join(" / ");
  }
  return formatValue(value);
}

function formatLabel(value: string) {
  return value.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

export function GrantDetailsPage({ id }: { id: number }) {
  const { data } = useApp();

  if (!data) return null;

  const grant = data.grants.find((item) => item.id === id);
  if (!grant) {
    return (
      <section className="section workspace-page">
        <div className="empty-state">
          <h2>Grant not found</h2>
          <p>There is no grant with ID #{id}.</p>
          <a className="grant-details-link" href="#/my-grants">Return to My grants</a>
        </div>
      </section>
    );
  }

  const application = data.applications.find((item) => item.id === grant.applicationId);
  const events = data.events
    .filter((event) => isGrantEvent(event, grant.id))
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
  const releasedStages = grant.stages.filter((stage) => stage.status === StageStatus.Released).length;

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            Grant #{grant.id} · {grantStatusLabel[grant.status]}
          </p>
          <h1 className="page-title">{application?.title ?? `Application #${grant.applicationId}`}</h1>
          <p className="audit-intro">
            Funding, stage progress, and transaction history recorded by the grant-management contract.
          </p>
        </div>
        <a className="grant-details-link" href="#/my-grants">Back to My grants</a>
      </div>

      <div className="stats grant-detail-stats" aria-label="Grant funding summary">
        <article className="stat">
          <p>Approved amount</p>
          <strong>{eth(grant.amount)}</strong>
        </article>
        <article className="stat">
          <p>Released</p>
          <strong>{eth(grant.released)}</strong>
        </article>
        <article className="stat">
          <p>Remaining</p>
          <strong>{eth(grant.amount - grant.released)}</strong>
        </article>
        <article className="stat">
          <p>Stages released</p>
          <strong>{releasedStages} / {grant.stageCount}</strong>
        </article>
      </div>

      <section className="grant-detail-section" aria-labelledby="grant-stages-heading">
        <div className="section-heading">
          <h2 id="grant-stages-heading">Disbursement stages</h2>
        </div>
        <div className="grant-stage-list">
          {grant.stages.map((stage) => (
            <article className="grant-stage grant-detail-stage" key={stage.index}>
              <span>Stage {stage.index + 1} · {stage.percentBps / 100}%</span>
              <strong>{eth(stage.amount)}</strong>
              <span>{stageStatusLabel[stage.status]}</span>
              {stage.reportSubmittedAt > 0 && (
                <span className="grant-stage-meta">Report submitted {date(stage.reportSubmittedAt)}</span>
              )}
              {stage.reportSubmittedAt > 0 && stage.reportHash && (
                <code className="grant-stage-hash" title={stage.reportHash}>{stage.reportHash}</code>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="grant-detail-section" aria-labelledby="grant-history-heading">
        <div className="section-heading">
          <div>
            <h2 id="grant-history-heading">Grant transaction history</h2>
            <p className="audit-intro">Events for this grant, shown newest first.</p>
          </div>
          <a className="grant-details-link" href="#/audit-log">View full audit log</a>
        </div>

        {events.length === 0 ? (
          <div className="empty-state">
            <h3>No grant events yet</h3>
            <p>Contract activity will appear here as the grant progresses.</p>
          </div>
        ) : (
          <ol className="audit-list" aria-label={`Events for grant ${grant.id}`}>
            {events.map((event) => (
              <li className="audit-event" key={`${event.txHash}-${event.logIndex}`}>
                <div className="audit-event-heading">
                  <div>
                    <div className="audit-event-title">
                      <h3>{event.name}</h3>
                      <span className="phase">Grant management</span>
                    </div>
                    <p className="audit-event-meta">Block #{event.blockNumber} · {date(event.timestamp)}</p>
                  </div>
                  <code className="audit-tx-hash" title={event.txHash}>{shortHash(event.txHash)}</code>
                </div>
                <dl className="audit-arguments">
                  {Object.entries(event.args).map(([name, value]) => (
                    <div key={name}>
                      <dt>{formatLabel(name)}</dt>
                      <dd>{formatEventValue(name, value)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
