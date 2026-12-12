import { date, eth, sameAddr, score, statusLabel } from "./lib/format";
import { AppStatus } from "./lib/types";
import { useApp } from "./state/AppContext";

function statusPhase(status: AppStatus) {
  if (status === AppStatus.Selected || status === AppStatus.Evaluated) return "open";
  if (status === AppStatus.UnderReview) return "evaluation";
  return "finalized";
}

export function MyApplicationsPage() {
  const { data, wallet, connect } = useApp();

  if (!data) return null;

  const applications = wallet.address
    ? data.applications
        .filter((application) => sameAddr(application.applicant, wallet.address!))
        .sort((a, b) => b.submittedAt - a.submittedAt)
    : [];

  return (
    <section className="section workspace-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Applicant portal</p>
          <h1 className="page-title">My applications</h1>
        </div>
        {wallet.address && <span className="section-count">{applications.length} application(s)</span>}
      </div>

      {!wallet.address ? (
        <div className="application-notice" role="status">
          <p>Connect the wallet used to apply to see your submitted applications.</p>
          <button type="button" className="form-button" onClick={() => void connect()}>
            Connect wallet
          </button>
        </div>
      ) : applications.length === 0 ? (
        <div className="empty-state">
          <h2>No applications for this wallet</h2>
          <p>Applications submitted with this wallet will appear here.</p>
          <a className="grant-details-link" href="#/">Browse grant calls</a>
        </div>
      ) : (
        <div className="record-list">
          {applications.map((application) => {
            const call = data.calls.find((item) => item.id === application.callId);
            return (
              <article className="record" key={application.id}>
                <div className="record-heading">
                  <div>
                    <h3>#{application.id} · {application.title}</h3>
                    <p className="step-hint">
                      {call?.title ?? `Grant call #${application.callId}`} · submitted {date(application.submittedAt)}
                    </p>
                  </div>
                  <div className="record-result">
                    {application.evaluationCount > 0 && <strong>{score(application.finalScore)}</strong>}
                    <span className={`phase phase-${statusPhase(application.status)}`}>
                      {statusLabel[application.status]}
                    </span>
                  </div>
                </div>
                <dl className="call-details">
                  <div>
                    <dt>Requested</dt>
                    <dd>{eth(application.requestedAmount)}</dd>
                  </div>
                  <div>
                    <dt>Evaluations</dt>
                    <dd>{application.evaluationCount}</dd>
                  </div>
                  <div>
                    <dt>Rank</dt>
                    <dd>{application.rank > 0 ? application.rank : "Pending"}</dd>
                  </div>
                </dl>
                <a className="grant-details-link" href={`#/application/${application.id}`}>
                  View application details
                </a>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
