import { formatEther } from "ethers";
import { DEMO_ACCOUNTS } from "./chain";
import { AppStatus, CallPhase, ConflictReason, ConflictStatus, GrantStatus, StageStatus } from "./types";

export function eth(v: bigint, digits = 2) {
  const s = Number(formatEther(v));
  return `${s.toLocaleString(undefined, { maximumFractionDigits: digits })} ETH`;
}

export function score(scaled: number) {
  return (scaled / 10_000).toFixed(2);
}

export function weighted(x100: number) {
  return (x100 / 100).toFixed(2);
}

export function shortAddr(a?: string) {
  if (!a) return "—";
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function shortHash(h?: string) {
  if (!h) return "—";
  return `${h.slice(0, 10)}…${h.slice(-6)}`;
}

export function accountLabel(address?: string) {
  if (!address) return undefined;
  return DEMO_ACCOUNTS.find((a) => a.address.toLowerCase() === address.toLowerCase())?.label;
}

export function sameAddr(a?: string, b?: string) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

export function date(ts: number) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function relative(ts: number, now: number) {
  const d = ts - now;
  const abs = Math.abs(d);
  const unit =
    abs >= 86400 ? `${Math.round(abs / 86400)} day(s)` : abs >= 3600 ? `${Math.round(abs / 3600)} hour(s)` : `${Math.max(1, Math.round(abs / 60))} min`;
  return d >= 0 ? `in ${unit}` : `${unit} ago`;
}

export const phaseLabel: Record<CallPhase, string> = {
  [CallPhase.Open]: "Open for applications",
  [CallPhase.Evaluation]: "Under evaluation",
  [CallPhase.Finalized]: "Winners selected",
};

export const statusLabel: Record<AppStatus, string> = {
  [AppStatus.Submitted]: "Submitted",
  [AppStatus.UnderReview]: "Under review",
  [AppStatus.Evaluated]: "Evaluated – ready",
  [AppStatus.Selected]: "Selected",
  [AppStatus.NotSelected]: "Not selected",
  [AppStatus.Ineligible]: "Ineligible",
};

export const statusTone: Record<AppStatus, Tone> = {
  [AppStatus.Submitted]: "neutral",
  [AppStatus.UnderReview]: "info",
  [AppStatus.Evaluated]: "purple",
  [AppStatus.Selected]: "success",
  [AppStatus.NotSelected]: "muted",
  [AppStatus.Ineligible]: "danger",
};

export const conflictStatusLabel: Record<ConflictStatus, string> = {
  [ConflictStatus.Undeclared]: "Not declared",
  [ConflictStatus.NoConflict]: "No conflict",
  [ConflictStatus.Conflict]: "Conflict declared",
};

export const conflictReasonLabel: Record<ConflictReason, string> = {
  [ConflictReason.None]: "—",
  [ConflictReason.ResearchTeamMember]: "Member of the research team",
  [ConflictReason.PersonalRelationship]: "Personal relationship",
  [ConflictReason.ProfessionalRelationship]: "Professional relationship",
  [ConflictReason.FinancialInterest]: "Financial interest",
  [ConflictReason.Other]: "Other",
};

export const grantStatusLabel: Record<GrantStatus, string> = {
  [GrantStatus.None]: "—",
  [GrantStatus.Active]: "Active",
  [GrantStatus.Completed]: "Completed",
};

export const stageStatusLabel: Record<StageStatus, string> = {
  [StageStatus.Locked]: "Locked",
  [StageStatus.AwaitingReport]: "Awaiting report",
  [StageStatus.ReportSubmitted]: "Report submitted",
  [StageStatus.Approved]: "Approved – ready to pay",
  [StageStatus.Released]: "Released",
};

export const stageTone: Record<StageStatus, Tone> = {
  [StageStatus.Locked]: "muted",
  [StageStatus.AwaitingReport]: "neutral",
  [StageStatus.ReportSubmitted]: "warning",
  [StageStatus.Approved]: "info",
  [StageStatus.Released]: "success",
};

export const stageNames = ["Grant approval", "Progress report", "Final report", "Stage 4", "Stage 5", "Stage 6"];

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "muted" | "purple" | "gold";
