import type { Roles } from "../lib/types";

export type RolePage = "admin" | "applicant" | "evaluator";
export type PageAccess = Record<RolePage, boolean>;

/**
 * Which role pages an account can use. This only keeps the interface simple:
 * the smart contracts check the roles again for every transaction.
 */
export function pageAccess(roles: Roles, account: { connected: boolean; hasApplied: boolean }): PageAccess {
  const { isAdmin, isManager, isTreasurer, isEvaluator } = roles;
  if (!account.connected) return { admin: false, applicant: false, evaluator: false };
  return {
    admin: isAdmin || isManager || isTreasurer,
    evaluator: isEvaluator,
    // An applicant who later gets another role must still be able to submit grant reports.
    applicant: account.hasApplied || !(isAdmin || isManager || isTreasurer || isEvaluator),
  };
}

export const isRolePage = (section: string): section is RolePage =>
  section === "admin" || section === "applicant" || section === "evaluator";
