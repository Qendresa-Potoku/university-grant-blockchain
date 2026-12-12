import { useEffect, useState } from "react";
import { date, eth } from "./lib/format";
import { fetchProgramme, type IndexedEvent } from "./lib/programme";

const REFRESH_MS = 5_000;
const VISIBLE_EVENTS = 6;

type Programme = Awaited<ReturnType<typeof fetchProgramme>>;

/** Describes the main steps of the process. Other events are left to the audit log. */
function describe({ name, args }: IndexedEvent): { text: string; link?: string } | null {
  const application = `#/application/${args.applicationId}`;
  const grant = `#/grant/${args.grantId}`;
  const stage = Number(args.stageIndex) + 1;
  switch (name) {
    case "GrantCallCreated":
      return { text: `Grant call #${args.callId} was published` };
    case "ApplicationSubmitted":
      return { text: `Application #${args.applicationId} was submitted`, link: application };
    case "SubmissionsClosed":
      return { text: `Submissions closed for grant call #${args.callId}` };
    case "ConflictDeclared":
      return { text: `An evaluator declared a conflict on application #${args.applicationId}`, link: application };
    case "EvaluationSubmitted":
      return { text: `Application #${args.applicationId} received an evaluation`, link: application };
    case "EvaluationVoided":
      return { text: `An evaluation of application #${args.applicationId} was voided`, link: application };
    case "SelectionFinalized":
      return { text: `Winners were selected for grant call #${args.callId}` };
    case "GrantApproved":
      return { text: `Grant #${args.grantId} was approved for ${eth(BigInt(String(args.amount)))}`, link: grant };
    case "ReportSubmitted":
      return { text: `A report was submitted for stage ${stage} of grant #${args.grantId}`, link: grant };
    case "StageReleased":
      return { text: `${eth(BigInt(String(args.amount)))} was paid for stage ${stage} of grant #${args.grantId}`, link: grant };
    default:
      return null;
  }
}

export function ProgrammeActivity() {
  const [programme, setProgramme] = useState<Programme | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    const load = async () => {
      try {
        setProgramme(await fetchProgramme(controller.signal));
        setFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setFailed(true);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(load, REFRESH_MS);
    };
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const steps = (programme?.events ?? [])
    .flatMap((event) => {
      const step = describe(event);
      return step ? [{ ...step, event }] : [];
    })
    .slice(0, VISIBLE_EVENTS);
  const outdated = failed || Boolean(programme?.totals.index.error);

  return (
    <section className="section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Transparency</p>
          <h2>Programme activity</h2>
        </div>
        {programme && <span className="section-count">Up to block {programme.totals.index.lastBlock.toLocaleString()}</span>}
      </div>

      {!programme ? (
        <p className="application-notice" role="status">
          {failed ? "Programme activity is unavailable right now. Grant calls and applications still work." : "Loading activity…"}
        </p>
      ) : (
        <>
          {outdated && (
            <p className="application-notice activity-notice" role="status">
              New activity cannot be loaded right now. These are the last known figures.
            </p>
          )}
          <dl className="activity-totals">
            <Total label="Evaluations" value={programme.totals.evaluations} />
            <Total label="Conflicts of interest" value={programme.totals.conflictsOfInterest} />
            <Total label="Total awarded" value={eth(BigInt(programme.totals.amountAwarded))} />
            <Total label="Total paid" value={eth(BigInt(programme.totals.amountReleased))} />
            <Total label="Completed grants" value={programme.totals.grantsCompleted} />
          </dl>
          {steps.length > 0 && (
            <ul className="activity-list">
              {steps.map(({ text, link, event }) => (
                <li key={`${event.txHash}-${event.logIndex}`}>
                  {link ? <a href={link}>{text}</a> : <span>{text}</span>}
                  <time dateTime={new Date(event.timestamp * 1000).toISOString()}>{date(event.timestamp)}</time>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Total({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
