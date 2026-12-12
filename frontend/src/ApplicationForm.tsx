import { useState, type FormEvent } from "react";
import { formatEther, parseEther } from "ethers";
import { browserProvider, CHAIN_ID, errorMessage, registryWith } from "./lib/chain";
import { uploadDocument } from "./lib/offchain";
import { CallPhase, type GrantCall } from "./lib/types";

interface ApplicationFormProps {
  call: GrantCall;
  now: number;
  walletAddress: string | null;
  walletChainId: number | null;
  alreadyApplied: boolean;
  onConnect: () => Promise<void>;
  onSwitchNetwork: () => Promise<void>;
  onSubmitted: () => Promise<void>;
}

export function ApplicationForm({
  call,
  now,
  walletAddress,
  walletChainId,
  alreadyApplied,
  onConnect,
  onSwitchNetwork,
  onSubmitted,
}: ApplicationFormProps) {
  const [title, setTitle] = useState("");
  const [applicantName, setApplicantName] = useState("");
  const [position, setPosition] = useState("");
  const [department, setDepartment] = useState("");
  const [team, setTeam] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("");
  const [durationMonths, setDurationMonths] = useState("");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const acceptingApplications = call.phase === CallPhase.Open && call.deadline > now;
  const amountLimit = formatEther(call.maxRequestAmount);
  const readyToSubmit = Boolean(
    walletAddress &&
      walletChainId === CHAIN_ID &&
      acceptingApplications &&
      !alreadyApplied &&
      !busy &&
      title.trim() &&
      summary.trim() &&
      description.trim() &&
      requestedAmount,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!walletAddress) {
      setError("Connect a wallet before submitting an application.");
      return;
    }
    if (walletChainId !== CHAIN_ID) {
      setError("Switch your wallet to the configured local network before submitting.");
      return;
    }
    if (!acceptingApplications) {
      setError("This grant call is no longer accepting applications.");
      return;
    }
    if (alreadyApplied) {
      setError("This wallet has already applied to this grant call.");
      return;
    }

    const cleanTitle = title.trim();
    const cleanApplicantName = applicantName.trim();
    const cleanPosition = position.trim();
    const cleanDepartment = department.trim();
    const cleanSummary = summary.trim();
    const cleanDescription = description.trim();
    if (!cleanTitle || !cleanSummary || !cleanDescription) {
      setError("Complete the project title, summary, and description.");
      return;
    }
    if (new TextEncoder().encode(cleanTitle).length > 200) {
      setError("The project title must be 200 bytes or fewer.");
      return;
    }

    let amount: bigint;
    try {
      amount = parseEther(requestedAmount.trim());
    } catch {
      setError("Enter a valid requested amount in ETH.");
      return;
    }
    if (amount <= 0n) {
      setError("The requested amount must be greater than zero.");
      return;
    }
    if (amount > call.maxRequestAmount) {
      setError(`The requested amount cannot exceed ${amountLimit} ETH for this call.`);
      return;
    }

    const budgetItems: { item: string; eth: number }[] = [];
    for (const [index, line] of budget.split(/\r?\n/).entries()) {
      const cleanLine = line.trim();
      if (!cleanLine) continue;
      const separator = cleanLine.lastIndexOf(":");
      if (separator <= 0) {
        setError(`Budget line ${index + 1} must use the format “Item: ETH amount”.`);
        return;
      }

      const item = cleanLine.slice(0, separator).trim();
      const amountText = cleanLine.slice(separator + 1).trim();
      let parsedAmount: bigint;
      try {
        parsedAmount = parseEther(amountText);
      } catch {
        setError(`Enter a valid ETH amount for budget line ${index + 1}.`);
        return;
      }
      const amountInEth = Number(amountText);
      if (!item || parsedAmount <= 0n || !Number.isFinite(amountInEth)) {
        setError(`Budget line ${index + 1} must have an item and a positive ETH amount.`);
        return;
      }
      budgetItems.push({ item, eth: amountInEth });
    }

    let duration: number | undefined;
    if (durationMonths.trim()) {
      duration = Number(durationMonths.trim());
      if (!Number.isInteger(duration) || duration <= 0) {
        setError("Duration must be a positive whole number of months.");
        return;
      }
    }

    setBusy(true);
    try {
      setSuccess(null);
      const document = {
        type: "grant-application",
        callId: call.id,
        title: cleanTitle,
        applicant: cleanApplicantName || undefined,
        position: cleanPosition || undefined,
        department: cleanDepartment || undefined,
        team: team.split(/\r?\n/).map((member) => member.trim()).filter(Boolean),
        summary: cleanSummary,
        description: cleanDescription,
        budget: budgetItems,
        durationMonths: duration,
      };

      const storedDocument = await uploadDocument(document);
      const signer = await browserProvider().getSigner(walletAddress);
      const transaction = await registryWith(signer).submitApplication(
        call.id,
        cleanTitle,
        storedDocument.uri,
        storedDocument.hash,
        amount,
      );
      const receipt = await transaction.wait();
      if (!receipt || receipt.status !== 1) {
        throw new Error("The application transaction did not confirm successfully.");
      }

      setSuccess(`Application submitted successfully in transaction ${receipt.hash}.`);
      await onSubmitted();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="application-panel" aria-labelledby="application-form-title">
      <div className="application-panel-heading">
        <div>
          <p className="eyebrow">Apply to call #{call.id}</p>
          <h2 id="application-form-title">{call.title}</h2>
        </div>
        <p className="application-limit">Maximum request: {amountLimit} ETH</p>
      </div>

      {!walletAddress ? (
        <div className="application-notice" role="status">
          <p>Connect your wallet to identify your application on-chain.</p>
          <button type="button" className="form-button" onClick={() => void onConnect()}>
            Connect wallet
          </button>
        </div>
      ) : walletChainId !== CHAIN_ID ? (
        <div className="application-notice" role="alert">
          <p>Your wallet is connected to the wrong network. Switch to chain {CHAIN_ID} to apply.</p>
          <button type="button" className="form-button" onClick={() => void onSwitchNetwork()}>
            Switch network
          </button>
        </div>
      ) : alreadyApplied ? (
        <p className="application-notice" role="status">
          {success ?? "This wallet has already applied to this grant call."}
        </p>
      ) : !acceptingApplications ? (
        <p className="application-notice" role="status">This call is no longer accepting applications.</p>
      ) : (
        <form className="application-form" onSubmit={(event) => void submit(event)}>
          <label>
            Project title <span>(recorded on-chain)</span>
            <input
              autoComplete="off"
              maxLength={200}
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Applicant name <span>(stored off-chain)</span>
            <input autoComplete="name" value={applicantName} onChange={(event) => setApplicantName(event.target.value)} />
          </label>
          <label>
            Position
            <input autoComplete="organization-title" value={position} onChange={(event) => setPosition(event.target.value)} />
          </label>
          <label>
            Department
            <input value={department} onChange={(event) => setDepartment(event.target.value)} />
          </label>
          <label>
            Requested amount (ETH)
            <input
              inputMode="decimal"
              max={amountLimit}
              min="0.000000000000000001"
              placeholder="e.g. 1.5"
              required
              step="any"
              type="number"
              value={requestedAmount}
              onChange={(event) => setRequestedAmount(event.target.value)}
            />
          </label>
          <label className="field-wide">
            Team members <span>(one per line)</span>
            <textarea rows={3} value={team} onChange={(event) => setTeam(event.target.value)} />
          </label>
          <label className="field-wide">
            Project summary <span>(stored off-chain)</span>
            <textarea required rows={3} value={summary} onChange={(event) => setSummary(event.target.value)} />
          </label>
          <label className="field-wide">
            Project description <span>(stored off-chain)</span>
            <textarea required rows={6} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label className="field-wide">
            Budget breakdown <span>(one item per line, for example “Equipment: 1.5”)</span>
            <textarea rows={4} value={budget} onChange={(event) => setBudget(event.target.value)} />
          </label>
          <label>
            Project duration (months)
            <input
              inputMode="numeric"
              min="1"
              step="1"
              type="number"
              value={durationMonths}
              onChange={(event) => setDurationMonths(event.target.value)}
            />
          </label>

          <p className="privacy-note field-wide">
            Your title, wallet address, requested amount, document reference, and document hash are public on-chain.
            Proposal details are stored off-chain but are not access-controlled; anyone with the document reference
            can retrieve them. Do not include information you do not want public.
          </p>
          {error && <p className="form-error field-wide" role="alert">{error}</p>}
          {success && <p className="form-success field-wide" role="status">{success}</p>}
          <button className="form-button field-wide" type="submit" disabled={!readyToSubmit}>
            {busy ? "Uploading and waiting for confirmation…" : "Submit application"}
          </button>
        </form>
      )}
    </section>
  );
}
