import { useState, type FormEvent } from "react";
import { parseEther } from "ethers";
import { registryRead, registryWith } from "./lib/chain";
import { uploadDocument } from "./lib/offchain";
import { CRITERIA } from "./lib/types";
import { Panel } from "./shared";
import { useApp } from "./state/AppContext";

const DAY = 86_400;
const MAX_TITLE_BYTES = 200;
const MAX_APPLICATIONS = 50;
const MAX_EVALUATIONS = 7;

/** Unix seconds as the local time expected by a datetime-local input. */
function toLocalInput(timestamp: number) {
  const value = new Date(timestamp * 1000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
}

function wholeNumber(text: string, max: number) {
  const value = Number(text);
  return text.trim() && Number.isInteger(value) && value >= 1 && value <= max ? value : null;
}

function ethAmount(text: string) {
  try {
    const amount = parseEther(text.trim());
    return amount > 0n ? amount : null;
  } catch {
    return null;
  }
}

export function CreateCallForm({
  chainTime,
  blocked,
  onCreated,
  onCancel,
}: {
  chainTime: number;
  blocked: boolean;
  onCreated: (callId: number) => void;
  onCancel: () => void;
}) {
  const { runTx } = useApp();
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [eligibility, setEligibility] = useState("");
  const [deadline, setDeadline] = useState(() => toLocalInput(chainTime + 14 * DAY));
  const [maxRequest, setMaxRequest] = useState("10");
  const [maxWinners, setMaxWinners] = useState("2");
  const [minEvaluations, setMinEvaluations] = useState("2");
  const [weights, setWeights] = useState(["30", "25", "25", "20"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalWeight = weights.reduce((sum, weight) => sum + (Number(weight) || 0), 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const deadlineTime = Math.floor(new Date(deadline).getTime() / 1000);
    const amount = ethAmount(maxRequest);
    const winners = wholeNumber(maxWinners, MAX_APPLICATIONS);
    const evaluations = wholeNumber(minEvaluations, MAX_EVALUATIONS);
    const shares = weights.map((weight) => wholeNumber(weight, 100));

    const problem = !cleanTitle
      ? "Enter a title."
      : new TextEncoder().encode(cleanTitle).length > MAX_TITLE_BYTES
        ? `The title must be ${MAX_TITLE_BYTES} bytes or fewer.`
        : !(deadlineTime > chainTime)
          ? "The deadline must be later than the current blockchain time."
          : !amount
            ? "Enter a maximum request greater than zero."
            : !winners
              ? `The number of winners must be between 1 and ${MAX_APPLICATIONS}.`
              : !evaluations
                ? `The number of evaluations must be between 1 and ${MAX_EVALUATIONS}.`
                : shares.includes(null) || totalWeight !== 100
                  ? "The criteria weights must be whole numbers above zero that add up to 100%."
                  : null;
    setError(problem);
    if (problem) return;

    setBusy(true);
    try {
      const details = await uploadDocument({
        type: "grant-call",
        title: cleanTitle,
        summary: summary.trim(),
        eligibility: eligibility.split("\n").map((line) => line.trim()).filter(Boolean),
        criteria: CRITERIA.map((name, index) => ({ name, weight: shares[index] })),
      });
      const receipt = await runTx("Publish grant call", (signer) =>
        registryWith(signer).createGrantCall(
          cleanTitle, details.uri, details.hash, deadlineTime, amount, winners, evaluations, shares,
        ),
      );
      const created = receipt?.logs
        .map((log) => registryRead.interface.parseLog(log))
        .find((parsed) => parsed?.name === "GrantCallCreated");
      if (created) onCreated(Number(created.args.callId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel eyebrow="New grant call" title="Publish a grant call">
      <form className="application-form" noValidate onSubmit={(event) => void submit(event)}>
        <label className="field-wide">
          Title <span>(recorded on-chain)</span>
          <input autoComplete="off" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field-wide">
          Summary <span>(stored off-chain)</span>
          <textarea rows={3} value={summary} onChange={(event) => setSummary(event.target.value)} />
        </label>
        <label className="field-wide">
          Who can apply <span>(one requirement per line, stored off-chain)</span>
          <textarea rows={3} value={eligibility} onChange={(event) => setEligibility(event.target.value)} />
        </label>
        <label>
          Application deadline <span>(your local time)</span>
          <input type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        </label>
        <label>
          Maximum request <span>(ETH)</span>
          <input type="number" min="0" step="any" value={maxRequest} onChange={(event) => setMaxRequest(event.target.value)} />
        </label>
        <label>
          Number of winners
          <input type="number" min="1" max={MAX_APPLICATIONS} value={maxWinners} onChange={(event) => setMaxWinners(event.target.value)} />
        </label>
        <label>
          Evaluations needed per application
          <input type="number" min="1" max={MAX_EVALUATIONS} value={minEvaluations} onChange={(event) => setMinEvaluations(event.target.value)} />
        </label>
        <fieldset className="field-wide weight-fields">
          <legend>Criteria weights (total {totalWeight}%)</legend>
          {CRITERIA.map((criterion, index) => (
            <label key={criterion}>
              {criterion}
              <input
                type="number"
                min="1"
                max="97"
                value={weights[index]}
                onChange={(event) =>
                  setWeights(weights.map((weight, position) => (position === index ? event.target.value : weight)))
                }
              />
            </label>
          ))}
        </fieldset>
        <p className="privacy-note field-wide">
          The rules cannot be changed after publishing. The contract rejects applications after the deadline or above
          the maximum request.
        </p>
        {error && <p className="form-error field-wide" role="alert">{error}</p>}
        <div className="step-actions field-wide">
          <button type="submit" className="form-button" disabled={blocked || busy}>
            {busy ? "Publishing…" : "Publish call"}
          </button>
          <button type="button" className="refresh-button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Panel>
  );
}
