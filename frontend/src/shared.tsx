import type { ReactNode } from "react";
import { ConflictStatus, type Review } from "./lib/types";

export function Panel({ eyebrow, title, aside, children }: { eyebrow: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <article className="application-panel">
      <div className="application-panel-heading">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </article>
  );
}

/** An assigned evaluator who still has to declare or score. */
export function isReviewPending(review: Review) {
  return review.assigned && !review.evaluation.submitted && review.conflict.status !== ConflictStatus.Conflict;
}

export function ReviewBadge({ review }: { review: Review }) {
  const [tone, label] = review.evaluation.voided
    ? ["finalized", "Evaluation voided"]
    : review.evaluation.submitted
      ? ["open", "Evaluation submitted"]
      : review.conflict.status === ConflictStatus.Conflict
        ? ["evaluation", "Conflict declared"]
        : !review.assigned
          ? ["finalized", "Unassigned"]
          : review.conflict.status === ConflictStatus.NoConflict
            ? ["evaluation", "Ready to score"]
            : ["evaluation", "Declaration needed"];
  return <span className={`phase phase-${tone}`}>{label}</span>;
}
