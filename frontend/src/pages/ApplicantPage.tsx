import { useState } from "react";
import { parseEther } from "ethers";
import { EvaluationsTable, GrantSummary, PhaseBadge, ScorePill, StageTimeline, StatusBadge } from "../components/domain";
import { Badge, Card, Empty, Field, Notice, Tabs } from "../components/ui";
import { managementWith, registryWith } from "../lib/chain";
import { date, eth, relative, sameAddr, stageNames } from "../lib/format";
import { uploadDocument } from "../lib/offchain";
import { AppStatus, CRITERIA, CallPhase, StageStatus, type Application, type ChainData, type Grant } from "../lib/types";
import { useApp } from "../state/AppContext";

type Tab = "calls" | "applications" | "grants";

export function ApplicantPage() {
  const { data, wallet, roles, connect } = useApp();
  const [tab, setTab] = useState<Tab>("calls");
  if (!data) return null;
  const mine = data.applications.filter((a) => sameAddr(a.applicant, wallet.address ?? ""));
  const myGrants = data.grants.filter((g) => sameAddr(g.recipient, wallet.address ?? ""));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Applicant</div>
          <h1>My grant applications</h1>
        </div>
      </div>
      {!wallet.address && (
        <Notice>
          Connect your wallet to submit an application. Your wallet address identifies you on-chain – no personal data
          is written to the blockchain. <button className="link-btn" onClick={connect}>Connect wallet →</button>
        </Notice>
      )}
      {(roles.isEvaluator || roles.isManager) && (
        <Notice tone="warning">
          The connected account is a committee member / grant manager. The contract forbids it from applying (conflict
          of interest prevention).
        </Notice>
      )}
      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "calls", label: "Available grants" },
          { id: "applications", label: "Submitted applications", count: mine.length },
          { id: "grants", label: "Grant disbursements", count: myGrants.length },
        ]}
      />
      {tab === "calls" && <CallsAndForm data={data} onSubmitted={() => setTab("applications")} />}
      {tab === "applications" &&
        (mine.length ? mine.map((a) => <MyApplication key={a.id} app={a} data={data} />) : <Empty>You have not applied yet.</Empty>)}
      {tab === "grants" &&
        (myGrants.length ? myGrants.map((g) => <MyGrant key={g.id} grant={g} data={data} />) : <Empty>No approved grants for this wallet.</Empty>)}
    </div>
  );
}

function CallsAndForm({ data, onSubmitted }: { data: ChainData; onSubmitted: () => void }) {
  const { runTx, wallet } = useApp();
  const openCalls = data.calls.filter((c) => c.phase === CallPhase.Open && c.deadline > data.chainTime);
  const [callId, setCallId] = useState<number | null>(openCalls[0]?.id ?? null);
  const [form, setForm] = useState({
    title: "",
    applicantName: "",
    position: "",
    department: "",
    team: "",
    summary: "",
    description: "",
    budget: "Equipment: 2\nPersonnel: 1",
    duration: "12",
    requested: "3",
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: any) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const call = data.calls.find((c) => c.id === callId);
  const already = call && data.applications.some((a) => a.callId === call.id && sameAddr(a.applicant, wallet.address ?? ""));

  async function submit() {
    if (!call) return;
    setBusy(true);
    try {
      const document = {
        type: "grant-application",
        title: form.title,
        applicant: form.applicantName,
        position: form.position,
        department: form.department,
        team: form.team.split("\n").filter(Boolean),
        summary: form.summary,
        description: form.description,
        budget: form.budget
          .split("\n")
          .filter(Boolean)
          .map((line) => {
            const [item, value] = line.split(":");
            return { item: item.trim(), eth: Number((value ?? "").trim()) || 0 };
          }),
        durationMonths: Number(form.duration),
      };
      // 1) store the full proposal off-chain (personal data stays off-chain)
      const doc = await uploadDocument(document);
      // 2) register the reference + hash on-chain
      const receipt = await runTx("Submit grant application", (s) =>
        registryWith(s).submitApplication(call.id, form.title, doc.uri, doc.hash, parseEther(form.requested)),
      );
      if (receipt) onSubmitted();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid-2-1">
      <Card title="Application form" subtitle="Your full proposal is stored off-chain; only its title, budget, reference and sha256 hash go on-chain.">
        {openCalls.length === 0 ? (
          <Empty>No grant call is currently accepting applications.</Empty>
        ) : (
          <div className="form">
            <Field label="Grant call">
              <select value={callId ?? ""} onChange={(e) => setCallId(Number(e.target.value))}>
                {openCalls.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} · {c.title} (max {eth(c.maxRequestAmount)})
                  </option>
                ))}
              </select>
            </Field>
            {already && <Notice tone="warning">This wallet has already applied to this call – the contract will reject a second application.</Notice>}
            <Field label="Project title (public, on-chain)">
              <input value={form.title} onChange={set("title")} maxLength={200} />
            </Field>
            <div className="row-3">
              <Field label="Principal investigator">
                <input value={form.applicantName} onChange={set("applicantName")} />
              </Field>
              <Field label="Position">
                <input value={form.position} onChange={set("position")} placeholder="PhD candidate" />
              </Field>
              <Field label="Department">
                <input value={form.department} onChange={set("department")} />
              </Field>
            </div>
            <Field label="Team members" hint="One per line">
              <textarea rows={2} value={form.team} onChange={set("team")} />
            </Field>
            <Field label="Summary">
              <textarea rows={2} value={form.summary} onChange={set("summary")} />
            </Field>
            <Field label="Project description">
              <textarea rows={5} value={form.description} onChange={set("description")} />
            </Field>
            <Field label="Budget breakdown" hint='One item per line: "Item: ETH"'>
              <textarea rows={3} value={form.budget} onChange={set("budget")} />
            </Field>
            <div className="row-3">
              <Field label="Duration (months)">
                <input type="number" min="1" value={form.duration} onChange={set("duration")} />
              </Field>
              <Field label="Requested budget (ETH)" hint={call ? `Max ${eth(call.maxRequestAmount)} (enforced on-chain)` : undefined}>
                <input type="number" min="0" step="0.1" value={form.requested} onChange={set("requested")} />
              </Field>
            </div>
            <button className="btn btn-primary" disabled={busy || !form.title || !form.description || !Number(form.requested)} onClick={submit}>
              {busy ? "Submitting…" : "Upload document & submit on-chain"}
            </button>
          </div>
        )}
      </Card>
      <div>
        {data.calls.map((c) => (
          <Card key={c.id} title={c.title} subtitle={`Call #${c.id}`} actions={<PhaseBadge phase={c.phase} />}>
            <dl className="kv">
              <dt>Deadline</dt>
              <dd>
                {date(c.deadline)} <span className="muted small">({relative(c.deadline, data.chainTime)})</span>
              </dd>
              <dt>Max. request</dt>
              <dd>{eth(c.maxRequestAmount)}</dd>
              <dt>Criteria</dt>
              <dd className="small">{CRITERIA.map((k, i) => `${k} ${c.weights[i]}%`).join(" · ")}</dd>
            </dl>
          </Card>
        ))}
      </div>
    </div>
  );
}

function MyApplication({ app, data }: { app: Application; data: ChainData }) {
  const call = data.calls.find((c) => c.id === app.callId)!;
  const published = call.phase === CallPhase.Finalized;
  const grant = data.grants.find((g) => g.applicationId === app.id);
  const steps = ["Submitted", "Under review", "Evaluated", "Decision"];
  const step =
    app.status === AppStatus.Submitted ? 0 : app.status === AppStatus.UnderReview ? 1 : app.status === AppStatus.Evaluated ? 2 : 3;
  return (
    <Card
      title={<a href={`#/application/${app.id}`}>{app.title}</a>}
      subtitle={`Application #${app.id} · ${call.title} · submitted ${date(app.submittedAt)}`}
      actions={<StatusBadge status={app.status} />}
    >
      <ol className="mini-steps">
        {steps.map((s, i) => (
          <li key={s} className={i < step ? "done" : i === step ? "current" : ""}>
            {i === 3 && published ? (app.status === AppStatus.Selected ? "Selected 🎓" : "Not selected") : s}
          </li>
        ))}
      </ol>
      {app.status === AppStatus.Ineligible && <Notice tone="danger">Marked ineligible: {app.ineligibilityReason}</Notice>}
      {!published ? (
        <p className="muted small">
          Evaluation in progress: {app.evaluationCount} of {app.assignedCount - app.conflictCount} eligible evaluations
          submitted. Results and feedback are published here once the committee finalizes the ranking.
        </p>
      ) : (
        <>
          <div className="result-row">
            <div>
              <div className="muted small">Final score</div>
              <ScorePill value={app.finalScore} />
            </div>
            <div>
              <div className="muted small">Rank</div>
              <strong>
                {app.rank ? `${app.rank} of ${call.ranking.length}` : "—"}
              </strong>
            </div>
            <div>
              <div className="muted small">Decision</div>
              {app.status === AppStatus.Selected ? <Badge tone="success">Selected for funding</Badge> : <Badge tone="muted">Not selected</Badge>}
            </div>
            {grant && (
              <div>
                <div className="muted small">Grant</div>
                <a href={`#/grant/${grant.id}`}>
                  {eth(grant.amount)} approved
                </a>
              </div>
            )}
          </div>
          <EvaluationsTable app={app} call={call} events={data.events} />
        </>
      )}
    </Card>
  );
}

function MyGrant({ grant, data }: { grant: Grant; data: ChainData }) {
  const { runTx } = useApp();
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const app = data.applications.find((a) => a.id === grant.applicationId);
  const current = grant.stages[grant.nextStage];

  async function submitReport() {
    setBusy(true);
    try {
      const doc = await uploadDocument({
        type: current.index === grant.stageCount - 1 ? "final-report" : "progress-report",
        grantId: grant.id,
        stage: current.index + 1,
        summary,
      });
      const r = await runTx(`Submit ${stageNames[current.index].toLowerCase()} – grant #${grant.id}`, (s) =>
        managementWith(s).submitReport(grant.id, doc.uri, doc.hash),
      );
      if (r) setSummary("");
    } catch (e: any) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <GrantSummary grant={grant} app={app} />
      <StageTimeline grant={grant} events={data.events} />
      {current?.status === StageStatus.AwaitingReport && (
        <div className="form report-form">
          <Field label={`${stageNames[current.index]} for stage ${current.index + 1}`} hint="Stored off-chain; the hash is recorded on-chain.">
            <textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Summary of progress, deliverables, spending…" />
          </Field>
          <button className="btn btn-primary" disabled={busy || !summary} onClick={submitReport}>
            Submit report
          </button>
        </div>
      )}
      {current?.status === StageStatus.ReportSubmitted && <Notice>Your report is waiting for approval by the grant manager.</Notice>}
      {current?.status === StageStatus.Approved && <Notice tone="success">Report approved – payment of {eth(current.amount)} is ready to be released.</Notice>}
    </Card>
  );
}
