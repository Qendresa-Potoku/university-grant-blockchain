import { useCallback, useEffect, useState } from "react";
import { ApplicationForm } from "./ApplicationForm";
import { browserProvider, CHAIN_ID, errorMessage, hasWallet, RPC_URL, switchToLocalNetwork } from "./lib/chain";
import { loadChainData } from "./lib/data";
import { date, eth, relative } from "./lib/format";
import { AppStatus, CallPhase, CRITERIA, GrantStatus, type ChainData, type GrantCall } from "./lib/types";

const phaseLabels: Record<CallPhase, string> = {
  [CallPhase.Open]: "Accepting applications",
  [CallPhase.Evaluation]: "Under evaluation",
  [CallPhase.Finalized]: "Selection finalized",
};

export function App() {
  const [data, setData] = useState<ChainData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await loadChainData());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const syncWallet = useCallback(async () => {
    if (!hasWallet()) return;
    const accounts = (await window.ethereum!.request({ method: "eth_accounts" })) as string[];
    const chainHex = (await window.ethereum!.request({ method: "eth_chainId" })) as string;
    setWalletAddress(accounts[0] ?? null);
    setWalletChainId(Number.parseInt(chainHex, 16));
  }, []);

  useEffect(() => {
    if (!hasWallet()) return;
    const handleChange = () => {
      void syncWallet().catch((cause) => setWalletError(errorMessage(cause)));
    };

    void syncWallet().catch((cause) => setWalletError(errorMessage(cause)));
    window.ethereum!.on?.("accountsChanged", handleChange);
    window.ethereum!.on?.("chainChanged", handleChange);
    return () => {
      window.ethereum!.removeListener?.("accountsChanged", handleChange);
      window.ethereum!.removeListener?.("chainChanged", handleChange);
    };
  }, [syncWallet]);

  const connectWallet = useCallback(async () => {
    if (!hasWallet()) {
      setWalletError("Install a compatible browser wallet to submit an application.");
      return;
    }
    try {
      await window.ethereum!.request({ method: "eth_requestAccounts" });
      await syncWallet();
      setWalletError(null);
    } catch (cause) {
      setWalletError(errorMessage(cause));
    }
  }, [syncWallet]);

  const switchNetwork = useCallback(async () => {
    try {
      await switchToLocalNetwork();
      await syncWallet();
      setWalletError(null);
    } catch (cause) {
      setWalletError(errorMessage(cause));
    }
  }, [syncWallet]);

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
        <div className="topbar-actions">
          {walletAddress ? (
            <>
              <span className="wallet-address" title={walletAddress}>
                {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
              </span>
              {walletChainId !== CHAIN_ID && (
                <button className="refresh-button" type="button" onClick={() => void switchNetwork()}>
                  Switch network
                </button>
              )}
            </>
          ) : (
            <button className="refresh-button" type="button" onClick={() => void connectWallet()}>
              Connect wallet
            </button>
          )}
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh data"}
          </button>
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">Research &amp; Innovation</p>
        <h1>Transparent funding, from application to award.</h1>
        <p className="hero-copy">
          Explore grant calls and follow funding activity recorded by the university grant smart contracts.
        </p>
      </section>

      {walletError && <p className="wallet-error" role="alert">{walletError}</p>}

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

      {data && (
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
            <ApplicationForm
              call={selectedCall}
              now={data.chainTime}
              walletAddress={walletAddress}
              walletChainId={walletChainId}
              alreadyApplied={data.applications.some(
                (application) =>
                  application.callId === selectedCall.id &&
                  application.applicant.toLowerCase() === walletAddress?.toLowerCase(),
              )}
              onConnect={connectWallet}
              onSwitchNetwork={switchNetwork}
              onSubmitted={refresh}
            />
          )}
        </>
      )}

      <footer className="footer">
        <span>University Grant Portal</span>
        {data && <span>Block {data.blockNumber.toLocaleString()}</span>}
      </footer>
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
    </article>
  );
}
