import { useState } from "react";
import { Address, Badge, Card, Empty, TxHash } from "../components/ui";
import { conflictReasonLabel, date, eth, statusLabel } from "../lib/format";
import type { AppStatus, ChainEvent, ConflictReason } from "../lib/types";
import { useApp } from "../state/AppContext";

function describe(e: ChainEvent) {
  const a = e.args as Record<string, any>;
  switch (e.name) {
    case "GrantCallCreated":
      return `Call #${a.callId} “${a.title}” · ${a.maxWinners} winners · weights ${(a.weights as bigint[]).join("/")}`;
    case "SubmissionsClosed":
      return `Call #${a.callId} closed with ${a.applicationCount} applications`;
    case "ApplicationSubmitted":
      return `Application #${a.applicationId} “${a.title}” · ${eth(a.requestedAmount)}`;
    case "ApplicationStatusChanged":
      return `Application #${a.applicationId} → ${statusLabel[Number(a.status) as AppStatus]}`;
    case "ApplicationMarkedIneligible":
      return `Application #${a.applicationId}: ${a.reason}`;
    case "EvaluatorAssigned":
    case "NoConflictDeclared":
      return `Application #${a.applicationId}`;
    case "EvaluatorUnassigned":
      return `Application #${a.applicationId}: ${a.reason}`;
    case "ConflictDeclared":
      return `Application #${a.applicationId} · ${conflictReasonLabel[Number(a.reason) as ConflictReason]}`;
    case "EvaluationSubmitted":
      return `Application #${a.applicationId} · scores [${(a.scores as bigint[]).join(", ")}] · weighted ${(Number(a.weightedScore) / 100).toFixed(2)}`;
    case "EvaluationVoided":
      return `Application #${a.applicationId}: ${a.reason}`;
    case "ApplicationRanked":
      return `Application #${a.applicationId} rank ${a.rank} · score ${(Number(a.finalScore) / 10000).toFixed(4)}${a.selected ? " · SELECTED" : ""}`;
    case "SelectionFinalized":
      return `Call #${a.callId} winners: ${(a.winners as bigint[]).map((w) => `#${w}`).join(", ")}`;
    case "TreasuryFunded":
      return `${eth(a.amount)} received`;
    case "TreasuryWithdrawn":
      return `${eth(a.amount)} withdrawn`;
    case "GrantApproved":
      return `Grant #${a.grantId} for application #${a.applicationId} · ${eth(a.amount)} · stages ${(a.stageBps as bigint[]).map((b) => Number(b) / 100 + "%").join("/")}`;
    case "StageUnlocked":
      return `Grant #${a.grantId} stage ${Number(a.stageIndex) + 1} awaiting report`;
    case "ReportSubmitted":
      return `Grant #${a.grantId} stage ${Number(a.stageIndex) + 1} · hash ${String(a.reportHash).slice(0, 12)}…`;
    case "ReportApproved":
      return `Grant #${a.grantId} stage ${Number(a.stageIndex) + 1} approved`;
    case "ReportRejected":
      return `Grant #${a.grantId} stage ${Number(a.stageIndex) + 1}: ${a.reason}`;
    case "StageReleased":
      return `Grant #${a.grantId} stage ${Number(a.stageIndex) + 1} · ${eth(a.amount)} paid`;
    case "GrantCompleted":
      return `Grant #${a.grantId} fully disbursed (${eth(a.totalReleased)})`;
    default:
      return "";
  }
}

function actorOf(e: ChainEvent): string | undefined {
  const a = e.args as Record<string, any>;
  return a.evaluator ?? a.applicant ?? a.recipient ?? a.approver ?? a.from ?? a.admin;
}

const tones: Record<string, "info" | "success" | "warning" | "danger" | "gold" | "purple" | "neutral"> = {
  ConflictDeclared: "warning",
  EvaluationVoided: "danger",
  ApplicationMarkedIneligible: "danger",
  SelectionFinalized: "gold",
  ApplicationRanked: "gold",
  StageReleased: "success",
  GrantCompleted: "success",
  GrantApproved: "purple",
  EvaluationSubmitted: "info",
};

export function EventList({ events, limit }: { events: ChainEvent[]; limit?: number }) {
  if (!events.length) return <Empty>No events.</Empty>;
  const rows = [...events].reverse().slice(0, limit);
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Block</th>
            <th>Time</th>
            <th>Event</th>
            <th>Details</th>
            <th>Actor</th>
            <th>Transaction</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={`${e.txHash}-${e.logIndex}`}>
              <td className="small">#{e.blockNumber}</td>
              <td className="small nowrap">{date(e.timestamp)}</td>
              <td>
                <Badge tone={tones[e.name] ?? "neutral"}>{e.name}</Badge>
              </td>
              <td className="small">{describe(e)}</td>
              <td>{actorOf(e) ? <Address value={actorOf(e)} /> : <span className="muted">—</span>}</td>
              <td>
                <TxHash hash={e.txHash} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AuditLogPage() {
  const { data } = useApp();
  const [filter, setFilter] = useState("all");
  if (!data) return null;
  const names = [...new Set(data.events.map((e) => e.name))].sort();
  const events = data.events.filter((e) => filter === "all" || e.name === filter || e.contract === filter);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Transparency</div>
          <h1>Blockchain audit log</h1>
          <p className="muted">
            Every state change emitted by <code>GrantApplicationRegistry</code> and <code>GrantManagement</code>, read
            directly from the chain with <code>eth_getLogs</code>. Nothing here can be edited or deleted.
          </p>
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All events ({data.events.length})</option>
          <option value="Registry">GrantApplicationRegistry</option>
          <option value="Management">GrantManagement</option>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <Card>
        <EventList events={events} />
      </Card>
    </div>
  );
}
