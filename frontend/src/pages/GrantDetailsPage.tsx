import { StageTimeline } from "../components/domain";
import { Address, Badge, Card, Empty, Progress, Stat, TxHash } from "../components/ui";
import { date, eth, grantStatusLabel, stageNames, stageStatusLabel, stageTone } from "../lib/format";
import { useApp } from "../state/AppContext";
import { EventList } from "./AuditLogPage";

export function GrantDetailsPage({ id }: { id: number }) {
  const { data } = useApp();
  if (!data) return null;
  const grant = data.grants.find((g) => g.id === id);
  if (!grant) return <Empty>Grant #{id} does not exist.</Empty>;
  const app = data.applications.find((a) => a.id === grant.applicationId);
  const events = data.events.filter((e) => e.contract === "Management" && Number(e.args.grantId) === grant.id);
  const payments = events.filter((e) => e.name === "StageReleased");
  const remaining = grant.amount - grant.released;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            Grant #{grant.id} · <a href={`#/application/${grant.applicationId}`}>Application #{grant.applicationId}</a>
          </div>
          <h1>{app?.title}</h1>
        </div>
        <Badge tone={grant.status === 2 ? "success" : "info"}>{grantStatusLabel[grant.status as 0 | 1 | 2]}</Badge>
      </div>

      <div className="stats">
        <Stat label="Approved amount" value={eth(grant.amount)} tone="gold" />
        <Stat label="Released" value={eth(grant.released)} tone="success" />
        <Stat label="Remaining" value={eth(remaining)} />
        <Stat label="Progress" value={`${grant.stages.filter((s) => s.status === 4).length}/${grant.stageCount} stages`} />
      </div>
      <Card>
        <Progress value={Number(grant.released / 10n ** 14n)} max={Number(grant.amount / 10n ** 14n)} tone="success" />
        <dl className="kv">
          <dt>Recipient</dt>
          <dd>
            <Address value={grant.recipient} />
          </dd>
          <dt>Approved</dt>
          <dd>
            {date(grant.approvedAt)} by <Address value={grant.approvedBy} />{" "}
            <TxHash hash={events.find((e) => e.name === "GrantApproved")?.txHash} />
          </dd>
        </dl>
      </Card>

      <div className="grid-2">
        <Card title="Disbursement stages">
          <StageTimeline grant={grant} events={data.events} />
        </Card>
        <Card title="Payment history" subtitle="ETH transfers executed by GrantManagement.releaseStage">
          {payments.length === 0 ? (
            <Empty>No payments yet.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th className="num">Amount</th>
                  <th>Date</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => {
                  const idx = Number(p.args.stageIndex);
                  return (
                    <tr key={p.txHash}>
                      <td>
                        {idx + 1} · {stageNames[idx]}
                      </td>
                      <td className="num strong">{eth(p.args.amount as bigint)}</td>
                      <td className="small">{date(p.timestamp)}</td>
                      <td>
                        <TxHash hash={p.txHash} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <table className="table compact" style={{ marginTop: 16 }}>
            <thead>
              <tr>
                <th>Stage</th>
                <th className="num">Share</th>
                <th className="num">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {grant.stages.map((s) => (
                <tr key={s.index}>
                  <td>{s.index + 1}</td>
                  <td className="num">{s.percentBps / 100}%</td>
                  <td className="num">{eth(s.amount)}</td>
                  <td>
                    <Badge tone={stageTone[s.status]}>{stageStatusLabel[s.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title="Transaction history" subtitle="Every grant-related event with its transaction hash">
        <EventList events={events} />
      </Card>
    </div>
  );
}
