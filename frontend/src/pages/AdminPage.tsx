import { useMemo, useState } from "react";
import { isAddress, parseEther } from "ethers";
import {
  GrantSummary,
  Lifecycle,
  PhaseBadge,
  RankingTable,
  ReviewStatus,
  ScorePill,
  StageTimeline,
  StatusBadge,
} from "../components/domain";
import { Address, Badge, Card, Empty, Field, Modal, Notice, Stat, Tabs, TxHash } from "../components/ui";
import { managementWith, registryWith } from "../lib/chain";
import { accountLabel, conflictReasonLabel, date, eth, relative, stageNames } from "../lib/format";
import { uploadDocument } from "../lib/offchain";
import {
  AppStatus,
  CRITERIA,
  CallPhase,
  ConflictStatus,
  StageStatus,
  type Application,
  type ChainData,
  type GrantCall,
} from "../lib/types";
import { useApp } from "../state/AppContext";

type Tab = "overview" | "calls" | "applications" | "evaluators" | "progress" | "conflicts" | "ranking" | "grants";

export function AdminPage() {
  const { data, roles, wallet } = useApp();
  const [tab, setTab] = useState<Tab>("overview");
  const defaultCall = useMemo(() => {
    if (!data) return 1;
    return ([...data.calls].reverse().find((c) => data.applications.some((a) => a.callId === c.id)) ?? data.calls[0])?.id ?? 1;
  }, [data?.calls.length]);
  const [callId, setCallId] = useState<number>(defaultCall);
  if (!data) return null;
  const call = data.calls.find((c) => c.id === callId) ?? data.calls[0];
  const apps = data.applications.filter((a) => a.callId === call?.id);
  const conflicts = data.applications.flatMap((a) =>
    a.reviews.filter((r) => r.conflict.status === ConflictStatus.Conflict).map((r) => ({ app: a, review: r })),
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Administrator</div>
          <h1>Grant management console</h1>
        </div>
        {data.calls.length > 0 && (
          <Field label="Grant call">
            <select value={call?.id} onChange={(e) => setCallId(Number(e.target.value))}>
              {data.calls.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} · {c.title}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {(!wallet.address || !roles.isManager) && (
        <Notice tone="warning">
          {wallet.address
            ? "The connected account does not hold the GRANT_MANAGER role. You can browse, but every administrative transaction will be rejected by the smart contracts."
            : "Connect the administrator wallet to perform administrative actions."}
        </Notice>
      )}

      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "calls", label: "Grant calls", count: data.calls.length },
          { id: "applications", label: "Applications", count: apps.length },
          { id: "evaluators", label: "Evaluators", count: data.evaluators.filter((e) => e.active).length },
          { id: "progress", label: "Evaluation progress" },
          { id: "conflicts", label: "Conflicts of interest", count: conflicts.length },
          { id: "ranking", label: "Ranking & winners" },
          { id: "grants", label: "Grants & disbursements", count: data.grants.length },
        ]}
      />

      {!call && tab !== "calls" && tab !== "evaluators" ? (
        <Empty>Create a grant call first.</Empty>
      ) : (
        <>
          {tab === "overview" && <Overview data={data} call={call!} apps={apps} conflicts={conflicts.length} />}
          {tab === "calls" && <CallsTab data={data} />}
          {tab === "applications" && <ApplicationsTab data={data} call={call!} apps={apps} />}
          {tab === "evaluators" && <EvaluatorsTab data={data} />}
          {tab === "progress" && <ProgressTab data={data} call={call!} apps={apps} />}
          {tab === "conflicts" && <ConflictsTab data={data} conflicts={conflicts} />}
          {tab === "ranking" && <RankingTab data={data} call={call!} apps={apps} />}
          {tab === "grants" && <GrantsTab data={data} />}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- overview
function Overview({ data, call, apps, conflicts }: { data: ChainData; call: GrantCall; apps: Application[]; conflicts: number }) {
  const totalSlots = apps.reduce((s, a) => s + a.assignedCount - a.conflictCount, 0);
  const done = apps.reduce((s, a) => s + a.evaluationCount + a.voidedCount, 0);
  return (
    <>
      <div className="stats">
        <Stat label="Applications" value={apps.length} hint={call.title} />
        <Stat label="Evaluations" value={`${done}/${totalSlots}`} hint="submitted / required" />
        <Stat label="Conflicts declared" value={conflicts} tone="warning" />
        <Stat label="Ready for selection" value={apps.filter((a) => a.status >= AppStatus.Evaluated && a.status !== AppStatus.Ineligible).length} />
        <Stat label="Treasury available" value={eth(data.treasury.available)} hint={`${eth(data.treasury.committed)} committed`} tone="success" />
      </div>
      <Card title="Lifecycle" subtitle={<PhaseBadge phase={call.phase} />}>
        <Lifecycle call={call} data={data} />
      </Card>
      <Card title="Ranking">
        <RankingTable call={call} data={data} />
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- calls
function CallsTab({ data }: { data: ChainData }) {
  const { runTx } = useApp();
  const toLocalInput = (ts: number) => {
    const d = new Date(ts * 1000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const [form, setForm] = useState({
    title: "",
    summary: "",
    eligibility: "Enrolled students, researchers and academic staff\nOne application per applicant",
    deadline: toLocalInput(data.chainTime + 14 * 86400),
    maxRequest: "10",
    maxWinners: "2",
    minEvaluations: "2",
    weights: ["30", "25", "25", "20"],
  });
  const weightSum = form.weights.reduce((s, w) => s + Number(w || 0), 0);
  const set = (k: keyof typeof form, v: any) => setForm((f) => ({ ...f, [k]: v }));

  async function create() {
    const details = {
      type: "grant-call",
      title: form.title,
      summary: form.summary,
      eligibility: form.eligibility.split("\n").filter(Boolean),
      criteria: CRITERIA.map((c, i) => ({ name: c, weight: Number(form.weights[i]) })),
    };
    let doc;
    try {
      doc = await uploadDocument(details);
    } catch (e: any) {
      alert(e.message);
      return;
    }
    const deadline = Math.floor(new Date(form.deadline).getTime() / 1000);
    await runTx("Create grant call", (s) =>
      registryWith(s).createGrantCall(
        form.title,
        doc.uri,
        doc.hash,
        deadline,
        parseEther(form.maxRequest),
        Number(form.maxWinners),
        Number(form.minEvaluations),
        form.weights.map(Number),
      ),
    );
  }

  return (
    <div className="grid-2-1">
      <div>
        {data.calls.map((c) => (
          <CallAdminCard key={c.id} call={c} data={data} />
        ))}
      </div>
      <Card title="Publish a new grant call" subtitle="The call text is stored off-chain; its sha256 hash and the rules are stored on-chain.">
        <div className="form">
          <Field label="Title">
            <input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Green Campus Research Grants 2028" />
          </Field>
          <Field label="Summary">
            <textarea rows={2} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
          </Field>
          <Field label="Eligibility requirements" hint="One per line (off-chain). The budget limit below is enforced on-chain.">
            <textarea rows={3} value={form.eligibility} onChange={(e) => set("eligibility", e.target.value)} />
          </Field>
          <Field label="Application deadline" hint="Interpreted against blockchain time (shown in the top bar).">
            <input type="datetime-local" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
          </Field>
          <div className="row-3">
            <Field label="Max. request (ETH)">
              <input type="number" min="0" step="0.1" value={form.maxRequest} onChange={(e) => set("maxRequest", e.target.value)} />
            </Field>
            <Field label="Winners">
              <input type="number" min="1" value={form.maxWinners} onChange={(e) => set("maxWinners", e.target.value)} />
            </Field>
            <Field label="Min. evaluations">
              <input type="number" min="1" max="7" value={form.minEvaluations} onChange={(e) => set("minEvaluations", e.target.value)} />
            </Field>
          </div>
          <div className="field-label">Evaluation criteria weights (%)</div>
          <div className="row-4">
            {CRITERIA.map((c, i) => (
              <Field key={c} label={c}>
                <input
                  type="number"
                  min="1"
                  value={form.weights[i]}
                  onChange={(e) => set("weights", form.weights.map((w, j) => (j === i ? e.target.value : w)))}
                />
              </Field>
            ))}
          </div>
          <div className={weightSum === 100 ? "muted small" : "danger-text small"}>Sum: {weightSum}% (must be 100%)</div>
          <button className="btn btn-primary" disabled={!form.title || weightSum !== 100} onClick={create}>
            Publish call on-chain
          </button>
        </div>
      </Card>
    </div>
  );
}

function CallAdminCard({ call, data }: { call: GrantCall; data: ChainData }) {
  const { runTx } = useApp();
  const apps = data.applications.filter((a) => a.callId === call.id);
  const eligible = apps.filter((a) => a.status !== AppStatus.Ineligible);
  const ready = eligible.filter((a) => a.status === AppStatus.Evaluated).length;
  const deadlinePassed = data.chainTime >= call.deadline;
  return (
    <Card title={`#${call.id} · ${call.title}`} actions={<PhaseBadge phase={call.phase} />}>
      <dl className="kv">
        <dt>Deadline</dt>
        <dd>
          {date(call.deadline)} <span className="muted small">({relative(call.deadline, data.chainTime)})</span>
        </dd>
        <dt>Rules</dt>
        <dd>
          max {eth(call.maxRequestAmount)} · {call.maxWinners} winners · ≥{call.minEvaluations} eligible evaluations ·
          weights {call.weights.join("/")}
        </dd>
        <dt>Applications</dt>
        <dd>
          {apps.length} ({ready}/{eligible.length} ready for selection)
        </dd>
      </dl>
      <div className="card-foot">
        {call.phase === CallPhase.Open && (
          <button
            className="btn btn-outline btn-sm"
            disabled={!deadlinePassed}
            title={deadlinePassed ? "" : "The contract only allows closing after the deadline"}
            onClick={() => runTx(`Close submissions for call #${call.id}`, (s) => registryWith(s).closeSubmissions(call.id))}
          >
            Close submissions {deadlinePassed ? "" : "(after deadline)"}
          </button>
        )}
        {call.phase === CallPhase.Evaluation && (
          <button
            className="btn btn-gold btn-sm"
            onClick={() => runTx(`Finalize selection for call #${call.id}`, (s) => registryWith(s).finalizeSelection(call.id))}
          >
            Finalize selection ({ready}/{eligible.length} ready)
          </button>
        )}
        {call.phase === CallPhase.Finalized && <span className="muted small">Finalized {date(call.finalizedAt)}</span>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- applications
function ApplicationsTab({ data, call, apps }: { data: ChainData; call: GrantCall; apps: Application[] }) {
  const { runTx } = useApp();
  const [ineligible, setIneligible] = useState<Application | null>(null);
  const [reason, setReason] = useState("");
  const [assignSel, setAssignSel] = useState<Record<number, string>>({});
  const activeEvaluators = data.evaluators.filter((e) => e.active);

  return (
    <Card title="Applications" subtitle={`${call.title} · eligibility screening and evaluator assignment`}>
      {apps.length === 0 ? (
        <Empty>No applications yet.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Application</th>
                <th>Requested</th>
                <th>Evaluators</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => {
                const assigned = a.reviews.filter((r) => r.assigned).map((r) => r.evaluator.toLowerCase());
                const candidates = activeEvaluators.filter(
                  (e) => !assigned.includes(e.address.toLowerCase()) && e.address.toLowerCase() !== a.applicant.toLowerCase(),
                );
                const locked = call.phase === CallPhase.Finalized || a.status === AppStatus.Ineligible;
                return (
                  <tr key={a.id}>
                    <td>{a.id}</td>
                    <td>
                      <a className="strong" href={`#/application/${a.id}`}>
                        {a.title}
                      </a>
                      <div className="small">
                        <Address value={a.applicant} />
                      </div>
                    </td>
                    <td>{eth(a.requestedAmount)}</td>
                    <td>
                      {a.assignedCount} assigned
                      {a.conflictCount > 0 && <span className="warning-text"> · {a.conflictCount} conflict</span>}
                    </td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td>
                      {!locked && (
                        <div className="inline-actions">
                          <select
                            value={assignSel[a.id] ?? ""}
                            onChange={(e) => setAssignSel((s) => ({ ...s, [a.id]: e.target.value }))}
                          >
                            <option value="">Assign evaluator…</option>
                            {candidates.map((e) => (
                              <option key={e.address} value={e.address}>
                                {labelOf(e.address)}
                              </option>
                            ))}
                          </select>
                          <button
                            className="btn btn-outline btn-sm"
                            disabled={!assignSel[a.id]}
                            onClick={() =>
                              runTx(`Assign evaluator to #${a.id}`, (s) => registryWith(s).assignEvaluator(a.id, assignSel[a.id]))
                            }
                          >
                            Assign
                          </button>
                          {a.evaluationCount === 0 && a.voidedCount === 0 && (
                            <button className="btn btn-ghost btn-sm danger-text" onClick={() => setIneligible(a)}>
                              Mark ineligible
                            </button>
                          )}
                        </div>
                      )}
                      {a.status === AppStatus.Ineligible && <span className="small muted">{a.ineligibilityReason}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={!!ineligible}
        title={`Mark application #${ineligible?.id} ineligible`}
        onClose={() => setIneligible(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setIneligible(null)}>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              disabled={!reason}
              onClick={async () => {
                const id = ineligible!.id;
                setIneligible(null);
                await runTx(`Mark #${id} ineligible`, (s) => registryWith(s).markIneligible(id, reason));
                setReason("");
              }}
            >
              Record on-chain
            </button>
          </>
        }
      >
        <p className="muted small">
          Allowed only before any evaluation is submitted. The reason is public and permanent.
        </p>
        <Field label="Reason">
          <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </Card>
  );
}

function labelOf(address: string) {
  return accountLabel(address) ?? address;
}

// ---------------------------------------------------------------- evaluators
function EvaluatorsTab({ data }: { data: ChainData }) {
  const { runTx } = useApp();
  const [addr, setAddr] = useState("");
  return (
    <div className="grid-2-1">
      <Card title="Evaluation committee" subtitle="Holders of EVALUATOR_ROLE in GrantApplicationRegistry">
        {data.evaluators.length === 0 ? (
          <Empty>No evaluators registered.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Evaluator</th>
                <th className="num">Assigned</th>
                <th className="num">Submitted</th>
                <th className="num">Conflicts</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.evaluators.map((e) => {
                const reviews = data.applications.flatMap((a) => a.reviews.filter((r) => r.evaluator === e.address));
                return (
                  <tr key={e.address}>
                    <td>
                      <Address value={e.address} />
                    </td>
                    <td className="num">{reviews.filter((r) => r.assigned).length}</td>
                    <td className="num">{reviews.filter((r) => r.evaluation.submitted).length}</td>
                    <td className="num">{reviews.filter((r) => r.conflict.status === ConflictStatus.Conflict).length}</td>
                    <td>{e.active ? <Badge tone="success">Active</Badge> : <Badge tone="muted">Removed</Badge>}</td>
                    <td>
                      {e.active && (
                        <button
                          className="btn btn-ghost btn-sm danger-text"
                          onClick={() => runTx("Remove evaluator", (s) => registryWith(s).removeEvaluator(e.address))}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="Register evaluator">
        <div className="form">
          <Field label="Wallet address" hint="Evaluators cannot submit applications, and cannot be assigned to their own application.">
            <input value={addr} onChange={(e) => setAddr(e.target.value.trim())} placeholder="0x…" />
          </Field>
          <button
            className="btn btn-primary"
            disabled={!isAddress(addr)}
            onClick={async () => {
              const r = await runTx("Register evaluator", (s) => registryWith(s).registerEvaluator(addr));
              if (r) setAddr("");
            }}
          >
            Grant EVALUATOR_ROLE
          </button>
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- progress
function ProgressTab({ data, call, apps }: { data: ChainData; call: GrantCall; apps: Application[] }) {
  const { runTx, roles } = useApp();
  const [voidTarget, setVoidTarget] = useState<{ app: Application; evaluator: string } | null>(null);
  const [reason, setReason] = useState("");
  const evaluators = data.evaluators;
  return (
    <Card
      title="Evaluation progress matrix"
      subtitle="Each cell is read from the contract: conflict declaration and evaluation state per (application, evaluator)."
    >
      <div className="table-wrap">
        <table className="table matrix">
          <thead>
            <tr>
              <th>Application</th>
              {evaluators.map((e) => (
                <th key={e.address}>
                  <Address value={e.address} />
                </th>
              ))}
              <th>Pending</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id}>
                <td>
                  <a href={`#/application/${a.id}`} className="strong">
                    #{a.id}
                  </a>{" "}
                  <span className="small">{a.title.slice(0, 38)}…</span>
                </td>
                {evaluators.map((e) => {
                  const r = a.reviews.find((x) => x.evaluator === e.address);
                  const finalized = call.phase === CallPhase.Finalized;
                  return (
                    <td key={e.address} className="matrix-cell">
                      {r ? (
                        <>
                          <ReviewStatus review={r} />
                          {r.evaluation.submitted && !r.evaluation.voided && (
                            <div className="small">
                              weighted <strong>{(r.evaluation.weightedScore / 100).toFixed(2)}</strong>
                            </div>
                          )}
                          {!finalized && r.assigned && !r.evaluation.submitted && r.conflict.status !== ConflictStatus.Conflict && (
                            <button
                              className="link-btn small"
                              onClick={() =>
                                runTx(`Unassign evaluator from #${a.id}`, (s) =>
                                  registryWith(s).unassignEvaluator(a.id, e.address, "Evaluator unavailable"),
                                )
                              }
                            >
                              unassign
                            </button>
                          )}
                          {call.phase === CallPhase.Evaluation && r.evaluation.submitted && !r.evaluation.voided && roles.isAdmin && (
                            <button className="link-btn small danger-text" onClick={() => setVoidTarget({ app: a, evaluator: e.address })}>
                              void…
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="muted small">not assigned</span>
                      )}
                    </td>
                  );
                })}
                <td className="num">{a.status === AppStatus.Ineligible ? "—" : a.pending}</td>
                <td>
                  <StatusBadge status={a.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small table-note">
        Readiness rule (enforced on-chain): no pending evaluator and at least {call.minEvaluations} valid evaluations from
        evaluators without a conflict of interest.
      </p>
      <Modal
        open={!!voidTarget}
        title="Administrative correction: void evaluation"
        onClose={() => setVoidTarget(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setVoidTarget(null)}>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              disabled={!reason}
              onClick={async () => {
                const t = voidTarget!;
                setVoidTarget(null);
                await runTx(`Void evaluation on #${t.app.id}`, (s) => registryWith(s).voidEvaluation(t.app.id, t.evaluator, reason));
                setReason("");
              }}
            >
              Void evaluation
            </button>
          </>
        }
      >
        <Notice tone="warning">
          The administrator cannot edit scores. Voiding removes this evaluation from the average, is recorded permanently
          with your reason, and the evaluator can never re-score this application. A replacement evaluator must be
          assigned if not enough evaluations remain.
        </Notice>
        <Field label="Reason (public)">
          <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Undisclosed conflict of interest discovered" />
        </Field>
      </Modal>
    </Card>
  );
}

// ---------------------------------------------------------------- conflicts
function ConflictsTab({ data, conflicts }: { data: ChainData; conflicts: { app: Application; review: Application["reviews"][number] }[] }) {
  return (
    <Card
      title="Conflict of interest register"
      subtitle="Declarations are irreversible. A conflicted evaluator is blocked by the contract from scoring the application."
    >
      {conflicts.length === 0 ? (
        <Empty>No conflicts declared.</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Application</th>
              <th>Evaluator</th>
              <th>Reason</th>
              <th>Note</th>
              <th>Declared</th>
              <th>Transaction</th>
            </tr>
          </thead>
          <tbody>
            {conflicts.map(({ app, review }) => (
              <tr key={`${app.id}-${review.evaluator}`}>
                <td>
                  <a href={`#/application/${app.id}`}>#{app.id}</a> {app.title}
                </td>
                <td>
                  <Address value={review.evaluator} />
                </td>
                <td>
                  <Badge tone="warning">{conflictReasonLabel[review.conflict.reason]}</Badge>
                </td>
                <td className="small">{review.conflict.note || "—"}</td>
                <td className="small">{date(review.conflict.declaredAt)}</td>
                <td>
                  <TxHash
                    hash={
                      data.events.find(
                        (e) =>
                          e.name === "ConflictDeclared" &&
                          Number(e.args.applicationId) === app.id &&
                          String(e.args.evaluator).toLowerCase() === review.evaluator.toLowerCase(),
                      )?.txHash
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- ranking
function RankingTab({ data, call, apps }: { data: ChainData; call: GrantCall; apps: Application[] }) {
  const { runTx } = useApp();
  const eligible = apps.filter((a) => a.status !== AppStatus.Ineligible);
  const notReady = eligible.filter((a) => a.status !== AppStatus.Evaluated && call.phase !== CallPhase.Finalized);
  return (
    <>
      <Card
        title="Winner selection"
        subtitle="Winners are computed by finalizeSelection(): highest average weighted score first, ties broken by earlier submission. The administrator only triggers it."
        actions={
          call.phase === CallPhase.Evaluation ? (
            <button
              className="btn btn-gold"
              disabled={notReady.length > 0}
              onClick={() => runTx(`Finalize selection for call #${call.id}`, (s) => registryWith(s).finalizeSelection(call.id))}
            >
              Finalize & select {call.maxWinners} winners
            </button>
          ) : (
            <PhaseBadge phase={call.phase} />
          )
        }
      >
        {call.phase === CallPhase.Open && <Notice>Submissions are still open – close them after the deadline first.</Notice>}
        {call.phase === CallPhase.Evaluation && notReady.length > 0 && (
          <Notice tone="warning">
            Not ready: {notReady.map((a) => `#${a.id} (${a.pending} pending, ${a.evaluationCount} valid)`).join(", ")}. The
            contract will reject finalization until every eligible application is fully evaluated.
          </Notice>
        )}
        <RankingTable call={call} data={data} />
      </Card>
      <Card title="Score breakdown">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Application</th>
                <th className="num">Valid evaluations</th>
                <th className="num">Sum of weighted scores</th>
                <th className="num">Average (final)</th>
              </tr>
            </thead>
            <tbody>
              {eligible.map((a) => (
                <tr key={a.id}>
                  <td>
                    #{a.id} {a.title}
                  </td>
                  <td className="num">{a.evaluationCount}</td>
                  <td className="num">{(Number(a.totalWeightedScore) / 100).toFixed(2)}</td>
                  <td className="num">
                    <ScorePill value={a.finalScore} muted={!a.evaluationCount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- grants
function GrantsTab({ data }: { data: ChainData }) {
  const { runTx } = useApp();
  const [fund, setFund] = useState("10");
  const [approve, setApprove] = useState<Application | null>(null);
  const [amount, setAmount] = useState("10");
  const [stages, setStages] = useState("40,30,30");
  const [reject, setReject] = useState<{ grant: number; stage: number } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const winners = data.applications.filter((a) => a.status === AppStatus.Selected);
  const stageBps = stages.split(",").map((s) => Math.round(Number(s.trim()) * 100));
  const stagesValid = stageBps.every((b) => b > 0) && stageBps.reduce((s, b) => s + b, 0) === 10000;

  return (
    <>
      <div className="stats">
        <Stat label="Treasury balance" value={eth(data.treasury.balance)} />
        <Stat label="Committed to grants" value={eth(data.treasury.committed)} tone="warning" />
        <Stat label="Available" value={eth(data.treasury.available)} tone="success" />
        <Stat label="Total disbursed" value={eth(data.treasury.released)} tone="gold" />
      </div>

      <div className="grid-2-1">
        <Card title="Selected winners" subtitle="Only applications marked Selected by the registry can receive a grant (checked on-chain).">
          {winners.length === 0 ? (
            <Empty>No winners selected yet.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Application</th>
                  <th>Requested</th>
                  <th>Grant</th>
                </tr>
              </thead>
              <tbody>
                {winners.map((a) => {
                  const g = data.grants.find((x) => x.applicationId === a.id);
                  return (
                    <tr key={a.id}>
                      <td>
                        <a href={`#/application/${a.id}`} className="strong">
                          #{a.id} {a.title}
                        </a>
                        <div className="small">
                          <Address value={a.applicant} />
                        </div>
                      </td>
                      <td>{eth(a.requestedAmount)}</td>
                      <td>
                        {g ? (
                          <a href={`#/grant/${g.id}`}>Grant #{g.id}</a>
                        ) : (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setAmount(String(Math.min(10, Number(a.requestedAmount / 10n ** 15n) / 1000)));
                              setApprove(a);
                            }}
                          >
                            Approve grant
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Fund treasury" subtitle="Test ETH from the connected wallet">
          <div className="form">
            <Field label="Amount (ETH)">
              <input type="number" min="0" value={fund} onChange={(e) => setFund(e.target.value)} />
            </Field>
            <button
              className="btn btn-outline"
              disabled={!Number(fund)}
              onClick={() => runTx(`Fund treasury with ${fund} ETH`, (s) => managementWith(s).fundTreasury({ value: parseEther(fund) }))}
            >
              Send to GrantManagement
            </button>
          </div>
        </Card>
      </div>

      <h2 className="section-title">Grant disbursements</h2>
      {data.grants.length === 0 && <Empty>No grants approved yet.</Empty>}
      {data.grants.map((g) => {
        const app = data.applications.find((a) => a.id === g.applicationId);
        const current = g.stages[g.nextStage];
        return (
          <Card key={g.id}>
            <GrantSummary grant={g} app={app} />
            <StageTimeline grant={g} events={data.events} />
            {current && (
              <div className="card-foot">
                <span className="muted small">
                  Current: stage {current.index + 1} ({stageNames[current.index]})
                </span>
                {current.status === StageStatus.ReportSubmitted && (
                  <>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => runTx(`Approve report – grant #${g.id}, stage ${current.index + 1}`, (s) => managementWith(s).approveReport(g.id, current.index))}
                    >
                      Approve report
                    </button>
                    <button className="btn btn-ghost btn-sm danger-text" onClick={() => setReject({ grant: g.id, stage: current.index })}>
                      Reject report
                    </button>
                  </>
                )}
                {current.status === StageStatus.Approved && (
                  <button
                    className="btn btn-gold btn-sm"
                    onClick={() =>
                      runTx(`Release stage ${current.index + 1} of grant #${g.id} (${eth(current.amount)})`, (s) =>
                        managementWith(s).releaseStage(g.id, current.index),
                      )
                    }
                  >
                    Release {eth(current.amount)}
                  </button>
                )}
                {current.status === StageStatus.AwaitingReport && <Badge tone="neutral">Waiting for the grantee's report</Badge>}
              </div>
            )}
          </Card>
        );
      })}

      <Modal
        open={!!approve}
        title={`Approve grant for application #${approve?.id}`}
        onClose={() => setApprove(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setApprove(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={!stagesValid || !Number(amount)}
              onClick={async () => {
                const a = approve!;
                setApprove(null);
                await runTx(`Approve grant for #${a.id}`, (s) => managementWith(s).approveGrant(a.id, parseEther(amount), stageBps));
              }}
            >
              Approve on-chain
            </button>
          </>
        }
      >
        <p className="small muted">{approve?.title}</p>
        <Field label="Grant amount (ETH)" hint={`Must not exceed the requested ${approve ? eth(approve.requestedAmount) : ""}; the treasury must cover it.`}>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Disbursement stages (%)" hint="Comma separated, must total 100. Stage 1 is unlocked by approval, later stages by approved reports.">
          <input value={stages} onChange={(e) => setStages(e.target.value)} />
        </Field>
        {!stagesValid && <div className="danger-text small">Stages must be positive and sum to 100%.</div>}
      </Modal>

      <Modal
        open={!!reject}
        title="Reject report"
        onClose={() => setReject(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setReject(null)}>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              disabled={!rejectReason}
              onClick={async () => {
                const r = reject!;
                setReject(null);
                await runTx(`Reject report – grant #${r.grant}`, (s) => managementWith(s).rejectReport(r.grant, r.stage, rejectReason));
                setRejectReason("");
              }}
            >
              Reject
            </button>
          </>
        }
      >
        <Field label="Reason (sent on-chain, the grantee must resubmit)">
          <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        </Field>
      </Modal>
    </>
  );
}
