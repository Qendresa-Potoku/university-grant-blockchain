import assert from "node:assert/strict";
import { it } from "node:test";
import { pageAccess } from "../src/state/access.ts";
import { NO_ROLES } from "../src/state/walletSync.ts";

const account = { connected: true, hasApplied: false };

it("shows no role pages without a wallet", () => {
  assert.deepEqual(pageAccess(NO_ROLES, { connected: false, hasApplied: false }), {
    admin: false,
    applicant: false,
    evaluator: false,
  });
});

it("shows each role only its own page", () => {
  const admin = { admin: true, applicant: false, evaluator: false };
  assert.deepEqual(pageAccess({ ...NO_ROLES, isAdmin: true }, account), admin);
  assert.deepEqual(pageAccess({ ...NO_ROLES, isManager: true }, account), admin);
  assert.deepEqual(pageAccess({ ...NO_ROLES, isTreasurer: true }, account), admin);
  assert.deepEqual(pageAccess({ ...NO_ROLES, isEvaluator: true }, account), {
    admin: false,
    applicant: false,
    evaluator: true,
  });
  assert.deepEqual(pageAccess(NO_ROLES, account), { admin: false, applicant: true, evaluator: false });
});

it("keeps the applicant page for an applicant who later becomes an evaluator", () => {
  assert.deepEqual(pageAccess({ ...NO_ROLES, isEvaluator: true }, { connected: true, hasApplied: true }), {
    admin: false,
    applicant: true,
    evaluator: true,
  });
});
