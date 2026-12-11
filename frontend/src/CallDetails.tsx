import { useEffect, useState } from "react";
import { fetchDocument, type VerifiedDocument } from "./lib/offchain";
import type { GrantCall } from "./lib/types";

interface CallDocument {
  summary?: string;
  eligibility?: string[];
}

/** The off-chain text of a grant call, loaded when it is opened. */
export function CallDetails({ call }: { call: GrantCall }) {
  const [open, setOpen] = useState(false);
  const [document, setDocument] = useState<VerifiedDocument<CallDocument> | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchDocument<CallDocument>(call.detailsURI, call.detailsHash).then((result) => {
      if (active) setDocument(result);
    });
    return () => {
      active = false;
    };
  }, [open, call.detailsURI, call.detailsHash]);

  const details = document?.data;
  const eligibility = Array.isArray(details?.eligibility) ? details.eligibility : [];

  return (
    <details className="call-text" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>About this call</summary>
      {!document ? (
        <p>Loading…</p>
      ) : !details ? (
        <p>The call text is unavailable: {document.error}</p>
      ) : (
        <>
          {!document.verified && (
            <p className="form-error" role="alert">This text does not match its on-chain hash. It was changed after publishing.</p>
          )}
          {details.summary && <p>{details.summary}</p>}
          {eligibility.length > 0 && (
            <ul>
              {eligibility.map((requirement, index) => (
                <li key={index}>{requirement}</li>
              ))}
            </ul>
          )}
          {!details.summary && eligibility.length === 0 && <p>No further details were published.</p>}
        </>
      )}
    </details>
  );
}
