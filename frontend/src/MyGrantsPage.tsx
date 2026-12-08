import { useState, type FormEvent } from "react";
import { managementWith } from "./lib/chain";
import { date, eth, grantStatusLabel, stageStatusLabel } from "./lib/format";
import { uploadDocument } from "./lib/offchain";
import { GrantStatus, StageStatus, type Grant } from "./lib/types";
import { Panel } from "./shared";
import { useApp } from "./state/AppContext";

export function MyGrantsPage() {
  const { data, wallet, connect } = useApp();

  if (!data) return null;

  const grants = wallet.address
    ? data.grants.filter((grant) => grant.recipient.toLowerCase() === wallet.address!.toLowerCase())
    : [];

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Applicant portal</p>
          <h1 className="page-title">My grants</h1>
        </div>
        {wallet.address && <span className="section-count">{grants.length} grant(s)</span>}
      </div>

      {!wallet.address ? (
        <div className="application-notice" role="status">
          <p>Connect the wallet that received a grant to view its payment stages and submit progress reports.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      ) : grants.length === 0 ? (
        <div className="empty-state">
          <h2>No grants for this wallet</h2>
          <p>Approved awards addressed to your connected wallet will appear here.</p>
        </div>
      ) : (
        <div className="workspace">
          {grants.map((grant) => (
            <RecipientGrant key={grant.id} grant={grant} />
          ))}
        </div>
      )}
    </section>
  );
}

function RecipientGrant({ grant }: { grant: Grant }) {
  const { data, runTx } = useApp();
  const [summary, setSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!data) return null;

  const application = data.applications.find((item) => item.id === grant.applicationId);
  const currentStage = grant.stages[grant.nextStage];
  const isActive = grant.status === GrantStatus.Active;
  const stageLabel =
    currentStage && currentStage.index === grant.stageCount - 1 ? "Final report" : "Progress report";

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanSummary = summary.trim();
    if (!currentStage || currentStage.status !== StageStatus.AwaitingReport || !cleanSummary) return;

    setBusy(true);
    setError(null);
    try {
      const document = await uploadDocument({
        type: currentStage.index === grant.stageCount - 1 ? "final-report" : "progress-report",
        grantId: grant.id,
        stage: currentStage.index + 1,
        summary: cleanSummary,
      });
      const receipt = await runTx(`Submit report for grant #${grant.id}`, (signer) =>
        managementWith(signer).submitReport(grant.id, document.uri, document.hash),
      );
      if (receipt) setSummary("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      eyebrow={`Grant #${grant.id} · ${grantStatusLabel[grant.status]}`}
      title={application?.title ?? `Application #${grant.applicationId}`}
      aside={<span className="application-limit">{eth(grant.released)} of {eth(grant.amount)} released</span>}
    >
      <dl className="call-details">
        <div>
          <dt>Approved</dt>
          <dd>{date(grant.approvedAt)}</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{eth(grant.amount - grant.released)}</dd>
        </div>
      </dl>

      <div className="grant-stage-list">
        {grant.stages.map((stage) => (
          <div className="grant-stage" key={stage.index}>
            <span>Stage {stage.index + 1} · {stage.percentBps / 100}%</span>
            <strong>{eth(stage.amount)}</strong>
            <span>{stageStatusLabel[stage.status]}</span>
          </div>
        ))}
      </div>
      <a className="grant-details-link" href={`#/grant/${grant.id}`}>View grant details and history</a>

      {isActive && currentStage?.status === StageStatus.AwaitingReport && (
        <form className="report-form" onSubmit={(event) => void submitReport(event)}>
          <label>
            {stageLabel} for stage {currentStage.index + 1}
            <span className="report-hint">Stored off-chain; its content hash will be recorded on-chain.</span>
            <textarea
              required
              rows={5}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="Describe progress, completed deliverables, and relevant spending."
            />
          </label>
          {currentStage.rejectionReason && (
            <p className="form-error" role="status">
              The previous report was rejected: {currentStage.rejectionReason}
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="form-button" type="submit" disabled={busy || !summary.trim()}>
            {busy ? "Uploading and waiting for confirmation…" : `Submit ${stageLabel.toLowerCase()}`}
          </button>
        </form>
      )}

      {isActive && currentStage?.status === StageStatus.ReportSubmitted && (
        <p className="application-notice" role="status">
          Your report was submitted on {date(currentStage.reportSubmittedAt)} and is waiting for manager review.
        </p>
      )}

      {isActive && currentStage?.status === StageStatus.Approved && (
        <p className="application-notice" role="status">
          The current stage is approved and awaiting treasury release.
        </p>
      )}

      {!isActive && <p className="application-notice" role="status">All grant stages are complete.</p>}
    </Panel>
  );
}
