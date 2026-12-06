import { useState } from "react";
import { date, shortAddr, shortHash } from "./lib/format";
import type { ChainEvent } from "./lib/types";
import { useApp } from "./state/AppContext";

type ContractFilter = "all" | ChainEvent["contract"];

const actorKeys = ["applicant", "evaluator", "recipient", "approver", "from", "to", "admin"] as const;

function actorOf(args: ChainEvent["args"]) {
  for (const key of actorKeys) {
    const value = args[key];
    if (typeof value === "string" && /^0x[a-f\d]{40}$/i.test(value)) return value;
  }
  return undefined;
}

function formatValue(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value || "—";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return String(value);
}

function formatLabel(value: string) {
  return value.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

export function AuditLogPage() {
  const { data } = useApp();
  const [contractFilter, setContractFilter] = useState<ContractFilter>("all");
  const [eventFilter, setEventFilter] = useState("all");

  if (!data) return null;

  const eventNames = [...new Set(data.events.map((event) => event.name))].sort();
  const events = [...data.events]
    .filter((event) => contractFilter === "all" || event.contract === contractFilter)
    .filter((event) => eventFilter === "all" || event.name === eventFilter)
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Transparency</p>
          <h1 className="page-title">Blockchain audit log</h1>
          <p className="audit-intro">
            Contract events are read directly from the blockchain and cannot be edited or deleted here.
          </p>
        </div>
        <div className="audit-filters">
          <label className="call-picker">
            Contract
            <select
              className="inline-select"
              value={contractFilter}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "all" || value === "Registry" || value === "Management") {
                  setContractFilter(value);
                }
              }}
            >
              <option value="all">All contracts</option>
              <option value="Registry">Grant registry</option>
              <option value="Management">Grant management</option>
            </select>
          </label>
          <label className="call-picker">
            Event
            <select className="inline-select" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)}>
              <option value="all">All events</option>
              {eventNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="section-heading audit-results-heading">
        <h2>Recorded activity</h2>
        <span className="section-count">{events.length} event{events.length === 1 ? "" : "s"}</span>
      </div>

      {events.length === 0 ? (
        <div className="empty-state">
          <h3>No matching events</h3>
          <p>Try changing the contract or event filter.</p>
        </div>
      ) : (
        <ol className="audit-list" aria-label="Blockchain events">
          {events.map((event) => {
            const actor = actorOf(event.args);
            return (
              <li className="audit-event" key={`${event.txHash}-${event.logIndex}`}>
                <div className="audit-event-heading">
                  <div>
                    <div className="audit-event-title">
                      <h3>{event.name}</h3>
                      <span className="phase">{event.contract === "Registry" ? "Grant registry" : "Grant management"}</span>
                    </div>
                    <p className="audit-event-meta">
                      Block #{event.blockNumber} · {date(event.timestamp)} · Actor {actor ? shortAddr(actor) : "not recorded"}
                    </p>
                  </div>
                  <code className="audit-tx-hash" title={event.txHash}>
                    {shortHash(event.txHash)}
                  </code>
                </div>
                <dl className="audit-arguments">
                  {Object.entries(event.args).map(([name, value]) => (
                    <div key={name}>
                      <dt>{formatLabel(name)}</dt>
                      <dd>{formatValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
