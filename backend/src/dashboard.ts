import type { EventIndexer, IndexedEvent } from "./indexer.js";

const sumOf = (events: IndexedEvent[], field: string) =>
  events.reduce((total, event) => total + BigInt(event.args[field] as string), 0n).toString();

/** Programme totals calculated only from the indexed events. Amounts are in wei. */
export function summarize(indexer: EventIndexer) {
  const named = (name: string) => indexer.find({ name });
  const approved = named("GrantApproved");
  return {
    grantCalls: named("GrantCallCreated").length,
    applications: named("ApplicationSubmitted").length,
    evaluations: named("EvaluationSubmitted").length - named("EvaluationVoided").length,
    conflictsOfInterest: named("ConflictDeclared").length,
    winners: named("ApplicationRanked").filter((event) => event.args.selected === true).length,
    grantsApproved: approved.length,
    grantsCompleted: named("GrantCompleted").length,
    amountAwarded: sumOf(approved, "amount"),
    amountReleased: sumOf(named("StageReleased"), "amount"),
  };
}
