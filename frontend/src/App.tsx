import { lazy, Suspense, useCallback, useState } from "react";
import { AdminPage } from "./AdminPage";
import { CallDetails } from "./CallDetails";
import { EvaluatorPage } from "./EvaluatorPage";
import { FundingPage } from "./FundingPage";
import { MyGrantsPage } from "./MyGrantsPage";
import { RPC_URL } from "./lib/chain";
import { date, eth, relative } from "./lib/format";
import { AppStatus, CallPhase, CRITERIA, GrantStatus, type GrantCall } from "./lib/types";
import { ProgrammeActivity } from "./ProgrammeActivity";
import { useApp } from "./state/AppContext";
import { useRoute } from "./state/router";
import { Toasts } from "./Toasts";

const ApplicationDetailsPage = lazy(() =>
  import("./ApplicationDetailsPage").then(({ ApplicationDetailsPage: page }) => ({ default: page })),
);
const AuditLogPage = lazy(() =>
  import("./AuditLogPage").then(({ AuditLogPage: page }) => ({ default: page })),
);
const ApplicationForm = lazy(() =>
  import("./ApplicationForm").then(({ ApplicationForm: form }) => ({ default: form })),
);
const GrantDetailsPage = lazy(() =>
  import("./GrantDetailsPage").then(({ GrantDetailsPage: page }) => ({ default: page })),
);
const MyApplicationsPage = lazy(() =>
  import("./MyApplicationsPage").then(({ MyApplicationsPage: page }) => ({ default: page })),
);

const phaseLabels: Record<CallPhase, string> = {
  [CallPhase.Open]: "Accepting applications",
  [CallPhase.Evaluation]: "Under evaluation",
  [CallPhase.Finalized]: "Selection finalized",
};

export function App() {
  const { data, loadError: error, refresh: reload, wallet, wrongNetwork, connect, switchNetwork } = useApp();
  const walletAddress = wallet.address;
  const route = useRoute();
  const grantRoute = /^\/grant\/(\d+)$/.exec(route);
  const grantId = grantRoute ? Number(grantRoute[1]) : null;
  const applicationRoute = /^\/application\/(\d+)$/.exec(route);
  const applicationId = applicationRoute ? Number(applicationRoute[1]) : null;
  const page =
    route === "/evaluator" ||
    route === "/admin" ||
    route === "/funding" ||
    route === "/my-grants" ||
    route === "/audit-log" ||
    route === "/my-applications" ||
    grantId !== null ||
    applicationId !== null
      ? route
      : "/";
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCallId, setSelectedCallId] = useState<number | null>(null);
  const loading = refreshing || (!data && !error);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const activeCalls = data?.calls.filter((call) => call.phase !== CallPhase.Finalized).length ?? 0;
  const selectedApplications = data?.applications.filter((application) => application.status === AppStatus.Selected).length ?? 0;
  const activeGrants = data?.grants.filter((grant) => grant.status === GrantStatus.Active).length ?? 0;
  const selectedCall = data?.calls.find((call) => call.id === selectedCallId) ?? null;

  return (
    <main className="portal">
      <header className="topbar">
        <a className="brand" href="/" aria-label="University Grant Portal home">
          <span className="brand-mark" aria-hidden="true">UG</span>
          <span>University Grant Portal</span>
        </a>
        <nav className="site-nav" aria-label="Main">
          <a href="#/" aria-current={page === "/" ? "page" : undefined}>Grants</a>
          <a href="#/evaluator" aria-current={page === "/evaluator" ? "page" : undefined}>Evaluator</a>
          <a href="#/admin" aria-current={page === "/admin" ? "page" : undefined}>Manager</a>
          <a href="#/funding" aria-current={page === "/funding" ? "page" : undefined}>Funding</a>
          <a href="#/my-grants" aria-current={page === "/my-grants" ? "page" : undefined}>My grants</a>
          <a href="#/my-applications" aria-current={page === "/my-applications" ? "page" : undefined}>My applications</a>
          <a href="#/audit-log" aria-current={page === "/audit-log" ? "page" : undefined}>Audit log</a>
        </nav>
        <div className="topbar-actions">
          {walletAddress ? (
            <>
              <span className="wallet-address" title={walletAddress}>
                {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
              </span>
              {wrongNetwork && (
                <button className="refresh-button" type="button" onClick={() => void switchNetwork()}>
                  Switch network
                </button>
              )}
            </>
          ) : (
            <button className="refresh-button" type="button" onClick={() => void connect()}>
              Connect wallet
            </button>
          )}
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh data"}
          </button>
        </div>
      </header>

      {page === "/" && (
        <section className="hero">
          <p className="eyebrow">Research &amp; Innovation</p>
          <h1>Transparent funding, from application to award.</h1>
          <p className="hero-copy">
            Explore grant calls and follow funding activity recorded by the university grant smart contracts.
          </p>
        </section>
      )}

      {error && (
        <section className="message message-error" role="alert">
          <div>
            <h2>Grant data is unavailable</h2>
            <p>Check that the local blockchain is running at {RPC_URL} and the contracts have been deployed.</p>
            <p className="error-detail">{error}</p>
          </div>
          <button type="button" className="retry-button" onClick={() => void refresh()} disabled={loading}>
            Try again
          </button>
        </section>
      )}

      {!data && !error && (
        <p className="message" role="status">Loading grant data from the blockchain…</p>
      )}

      {page === "/evaluator" && <EvaluatorPage />}
      {page === "/admin" && <AdminPage />}
      {page === "/funding" && <FundingPage />}
      {page === "/my-grants" && <MyGrantsPage />}
      {page === "/audit-log" && (
        <Suspense fallback={<p className="message" role="status">Loading audit log…</p>}>
          <AuditLogPage />
        </Suspense>
      )}
      {grantId !== null && (
        <Suspense fallback={<p className="message" role="status">Loading grant details…</p>}>
          <GrantDetailsPage id={grantId} />
        </Suspense>
      )}
      {(page === "/my-applications" || applicationId !== null) && (
        <Suspense fallback={<p className="message" role="status">Loading applicant workspace…</p>}>
          {page === "/my-applications" && <MyApplicationsPage />}
          {applicationId !== null && <ApplicationDetailsPage id={applicationId} />}
        </Suspense>
      )}

      {data && page === "/" && (
        <>
          <section className="stats" aria-label="Grant programme summary">
            <Stat label="Active grant calls" value={activeCalls} />
            <Stat label="Applications received" value={data.applications.length} />
            <Stat label="Selected applicants" value={selectedApplications} />
            <Stat label="Active grants" value={activeGrants} />
            <Stat label="Available treasury" value={eth(data.treasury.available)} />
          </section>

          <section className="section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Opportunities</p>
                <h2>Grant calls</h2>
              </div>
              <span className="section-count">{data.calls.length} total</span>
            </div>
            {data.calls.length === 0 ? (
              <div className="empty-state">
                <h3>No grant calls yet</h3>
                <p>Published calls will appear here when they are created by a grant manager.</p>
              </div>
            ) : (
              <div className="call-grid">
                {[...data.calls].reverse().map((call) => (
                  <CallCard
                    key={call.id}
                    call={call}
                    now={data.chainTime}
                    applicationCount={data.applications.filter((application) => application.callId === call.id).length}
                    alreadyApplied={data.applications.some(
                      (application) => application.callId === call.id && application.applicant.toLowerCase() === walletAddress?.toLowerCase(),
                    )}
                    onApply={() => setSelectedCallId(call.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {selectedCall && (
            <Suspense fallback={<p className="message" role="status">Loading application form…</p>}>
              <ApplicationForm
                call={selectedCall}
                now={data.chainTime}
                walletAddress={walletAddress}
                walletChainId={wallet.chainId}
                alreadyApplied={data.applications.some(
                  (application) =>
                    application.callId === selectedCall.id &&
                    application.applicant.toLowerCase() === walletAddress?.toLowerCase(),
                )}
                onConnect={connect}
                onSwitchNetwork={switchNetwork}
                onSubmitted={refresh}
              />
            </Suspense>
          )}

          <ProgrammeActivity />
        </>
      )}

      <footer className="footer">
        <span>University Grant Portal</span>
        {data && <span>Block {data.blockNumber.toLocaleString()}</span>}
      </footer>
      <Toasts />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <article className="stat">
      <p>{label}</p>
      <strong>{value}</strong>
    </article>
  );
}

function CallCard({
  call,
  now,
  applicationCount,
  alreadyApplied,
  onApply,
}: {
  call: GrantCall;
  now: number;
  applicationCount: number;
  alreadyApplied: boolean;
  onApply: () => void;
}) {
  const isAcceptingApplications = call.phase === CallPhase.Open && call.deadline > now;
  const statusLabel =
    call.phase === CallPhase.Open
      ? isAcceptingApplications
        ? "Accepting applications"
        : "Deadline passed"
      : phaseLabels[call.phase];

  return (
    <article className="call-card">
      <div className="call-card-heading">
        <span className={`phase phase-${isAcceptingApplications ? "open" : CallPhase[call.phase].toLowerCase()}`}>
          {statusLabel}
        </span>
        <span className="call-id">Call #{call.id}</span>
      </div>
      <h3>{call.title}</h3>
      <dl className="call-details">
        <div>
          <dt>Deadline</dt>
          <dd>{date(call.deadline)}</dd>
        </div>
        <div>
          <dt>Maximum request</dt>
          <dd>{eth(call.maxRequestAmount)}</dd>
        </div>
        <div>
          <dt>Applications</dt>
          <dd>{applicationCount}</dd>
        </div>
        <div>
          <dt>Winners</dt>
          <dd>{call.maxWinners}</dd>
        </div>
      </dl>
      <div className="call-card-footer">
        <span>
          {isAcceptingApplications
            ? `Closes ${relative(call.deadline, now)}`
            : call.phase === CallPhase.Open
              ? "Applications are closed"
              : phaseLabels[call.phase]}
        </span>
        <span>{call.minEvaluations} required evaluation(s)</span>
        {isAcceptingApplications && (
          <button className="apply-button" type="button" onClick={onApply} disabled={alreadyApplied}>
            {alreadyApplied ? "Already applied" : "Apply"}
          </button>
        )}
      </div>
      <div className="criteria" aria-label="Evaluation criteria weights">
        {call.weights.map((weight, index) => (
          <span key={CRITERIA[index]}>{CRITERIA[index]} {weight}%</span>
        ))}
      </div>
      <CallDetails call={call} />
    </article>
  );
}
