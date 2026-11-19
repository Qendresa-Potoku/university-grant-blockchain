import { network } from "hardhat";
import { parseEther, sha256, stringToBytes } from "viem";
import {
  DEMO_APPLICATIONS,
  DEMO_CALL,
  DEMO_CONFLICTS,
  DEMO_EVALUATIONS,
  DEMO_FEEDBACK,
  WEIGHTS,
} from "../scripts/demo-data.js";

export const connection = await network.create();
export const { viem, networkHelpers } = connection;

export const DAY = 24n * 60n * 60n;
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function docHash(doc: unknown) {
  return sha256(stringToBytes(JSON.stringify(doc, null, 2)));
}

export const weights = [...WEIGHTS] as [number, number, number, number];

/** Contracts deployed, 3 evaluators registered, treasury funded, call #1 open. */
export async function deployedFixture() {
  const wallets = await viem.getWalletClients();
  const [admin, a1, a2, a3, a4, a5, e1, e2, e3, outsider] = wallets;
  const applicants = [a1, a2, a3, a4, a5];
  const evaluators = [e1, e2, e3];
  const publicClient = await viem.getPublicClient();

  const registry = await viem.deployContract("GrantApplicationRegistry", [admin.account.address]);
  const management = await viem.deployContract("GrantManagement", [
    registry.address,
    admin.account.address,
  ]);

  for (const e of evaluators) {
    await registry.write.registerEvaluator([e.account.address]);
  }
  await management.write.fundTreasury({ value: parseEther("30") });

  const now = BigInt(await networkHelpers.time.latest());
  const deadline = now + 14n * DAY;
  await registry.write.createGrantCall([
    DEMO_CALL.title,
    "offchain://call-1",
    docHash(DEMO_CALL.details),
    deadline,
    parseEther(DEMO_CALL.maxRequestEth),
    DEMO_CALL.maxWinners,
    DEMO_CALL.minEvaluations,
    weights,
  ]);

  return { registry, management, publicClient, admin, applicants, evaluators, outsider, deadline };
}

/** + 5 applications submitted, 3 evaluators assigned to each, submissions closed. */
export async function submittedFixture() {
  const ctx = await deployedFixture();
  const { registry, applicants, evaluators, deadline } = ctx;
  for (let i = 0; i < DEMO_APPLICATIONS.length; i++) {
    const app = DEMO_APPLICATIONS[i];
    await registry.write.submitApplication(
      [1n, app.title, `offchain://app-${i + 1}`, docHash(app.document), parseEther(app.requestedEth)],
      { account: applicants[i].account },
    );
  }
  for (let id = 1n; id <= 5n; id++) {
    for (const e of evaluators) {
      await registry.write.assignEvaluator([id, e.account.address]);
    }
  }
  await networkHelpers.time.increaseTo(deadline);
  await registry.write.closeSubmissions([1n]);
  return ctx;
}

/** + conflict declarations and all evaluations from the demo data. */
export async function evaluatedFixture() {
  const ctx = await submittedFixture();
  const { registry, evaluators } = ctx;
  for (const c of DEMO_CONFLICTS) {
    await registry.write.declareConflict(
      [BigInt(c.applicationIndex + 1), c.reason, c.note],
      { account: evaluators[c.evaluatorIndex].account },
    );
  }
  for (let a = 0; a < DEMO_EVALUATIONS.length; a++) {
    for (let e = 0; e < evaluators.length; e++) {
      const scores = DEMO_EVALUATIONS[a][e];
      if (!scores) continue;
      const account = evaluators[e].account;
      await registry.write.declareNoConflict([BigInt(a + 1)], { account });
      await registry.write.submitEvaluation([BigInt(a + 1), scores, DEMO_FEEDBACK[a][e]!], { account });
    }
  }
  return ctx;
}

/** + ranking computed and winners selected on-chain. */
export async function finalizedFixture() {
  const ctx = await evaluatedFixture();
  await ctx.registry.write.finalizeSelection([1n]);
  return ctx;
}

/** + grants approved for both winners (10 ETH, 40/30/30). */
export async function grantsApprovedFixture() {
  const ctx = await finalizedFixture();
  await ctx.management.write.approveGrant([2n, parseEther("10"), [4000, 3000, 3000]]);
  await ctx.management.write.approveGrant([4n, parseEther("10"), [4000, 3000, 3000]]);
  return ctx;
}
