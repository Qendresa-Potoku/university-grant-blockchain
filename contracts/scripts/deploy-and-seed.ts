/**
 * Deploys both contracts to the local Hardhat node and initialises the
 * deterministic demonstration scenario through REAL transactions.
 *
 *   npx hardhat node                                              (terminal 1)
 *   npx hardhat run scripts/deploy-and-seed.ts --network localhost (terminal 2)
 *
 * DEMO_STAGE controls how far the scenario is pre-executed, so parts of the
 * lifecycle can be performed live in the UI during the presentation:
 *   deploy     contracts, evaluators, treasury, open call (no applications)
 *   submitted  + 5 applications, evaluators assigned, deadline passed
 *   evaluated  + submissions closed, conflict declared, all evaluations
 *   full       + winners selected, grants approved, staged disbursements (default)
 */
import { network } from "hardhat";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEther, type Hash } from "viem";
import {
  DEMO_APPLICATIONS,
  DEMO_CALL,
  DEMO_CONFLICTS,
  DEMO_EVALUATIONS,
  DEMO_FEEDBACK,
  DEMO_REPORTS,
  EVALUATOR_PROFILES,
  SECOND_CALL,
  WEIGHTS,
} from "./demo-data.js";
import { saveDocument, STORE_DIR } from "./offchain-store.js";

const STAGES = ["deploy", "submitted", "evaluated", "full"] as const;
type Stage = (typeof STAGES)[number];
const stage = (process.env.DEMO_STAGE ?? "full") as Stage;
if (!STAGES.includes(stage)) throw new Error(`DEMO_STAGE must be one of ${STAGES.join(", ")}`);
const reach = (s: Stage) => STAGES.indexOf(stage) >= STAGES.indexOf(s);

const here = path.dirname(fileURLToPath(import.meta.url));
const contractsRoot = path.resolve(here, "..");
const frontendConfig = path.resolve(contractsRoot, "../frontend/src/config/deployment.json");

const { viem, provider } = await network.getOrCreate();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
if (chainId !== 31337) {
  throw new Error(`Seed script is meant for the local Hardhat node (31337), got chain ${chainId}`);
}

const wallets = await viem.getWalletClients();
const [admin, a1, a2, a3, a4, a5, e1, e2, e3] = wallets;
const applicants = [a1, a2, a3, a4, a5];
const evaluators = [e1, e2, e3];

let txCount = 0;
async function send(label: string, tx: Promise<Hash>) {
  const hash = await tx;
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted (${hash})`);
  txCount++;
  console.log(`  ✓ ${label.padEnd(58)} ${hash}`);
  return receipt;
}

async function timeTravel(seconds: number) {
  await provider.request({ method: "evm_increaseTime", params: [seconds] });
  await provider.request({ method: "evm_mine", params: [] });
}

async function now() {
  return (await publicClient.getBlock()).timestamp;
}

console.log(`\nUniversity Grant Management – deploy & seed (stage: ${stage})\n`);

// ---------------------------------------------------------------- deploy
console.log("1. Deploying contracts");
const registry = await viem.deployContract("GrantApplicationRegistry", [admin.account.address]);
const management = await viem.deployContract("GrantManagement", [registry.address, admin.account.address]);
const deploymentBlock = await publicClient.getBlockNumber();
console.log(`  GrantApplicationRegistry  ${registry.address}`);
console.log(`  GrantManagement           ${management.address}`);

console.log("\n2. Committee & treasury");
for (const [i, e] of evaluators.entries()) {
  await send(`registerEvaluator(${EVALUATOR_PROFILES[i].name})`, registry.write.registerEvaluator([e.account.address]));
}
await send("fundTreasury(30 ETH)", management.write.fundTreasury({ value: parseEther("30") }));

console.log("\n3. Grant call");
const callDoc = saveDocument(DEMO_CALL.details);
const DAY = 24 * 60 * 60;
await send(
  `createGrantCall(#1 ${DEMO_CALL.title.slice(0, 30)}…)`,
  registry.write.createGrantCall([
    DEMO_CALL.title,
    callDoc.uri,
    callDoc.hash,
    (await now()) + BigInt(14 * DAY),
    parseEther(DEMO_CALL.maxRequestEth),
    DEMO_CALL.maxWinners,
    DEMO_CALL.minEvaluations,
    [...WEIGHTS] as [number, number, number, number],
  ]),
);

if (reach("submitted")) {
  console.log("\n4. Applications (submitted by each applicant wallet)");
  for (const [i, app] of DEMO_APPLICATIONS.entries()) {
    const doc = saveDocument(app.document);
    await send(
      `submitApplication(#${i + 1} by applicant ${i + 1})`,
      registry.write.submitApplication([1n, app.title, doc.uri, doc.hash, parseEther(app.requestedEth)], {
        account: applicants[i].account,
      }),
    );
  }

  console.log("\n5. Evaluator assignment (3 evaluators per application)");
  for (let id = 1n; id <= 5n; id++) {
    for (const [i, e] of evaluators.entries()) {
      await send(`assignEvaluator(app ${id}, evaluator ${i + 1})`, registry.write.assignEvaluator([id, e.account.address]));
    }
  }

  console.log("\n   ⏩ advancing local chain time by 15 days (past the deadline)");
  await timeTravel(15 * DAY);
}

if (reach("evaluated")) {
  console.log("\n6. Closing submissions");
  await send("closeSubmissions(#1)", registry.write.closeSubmissions([1n]));

  console.log("\n7. Conflict of interest declarations");
  for (const c of DEMO_CONFLICTS) {
    await send(
      `declareConflict(app ${c.applicationIndex + 1}, evaluator ${c.evaluatorIndex + 1})`,
      registry.write.declareConflict([BigInt(c.applicationIndex + 1), c.reason, c.note], {
        account: evaluators[c.evaluatorIndex].account,
      }),
    );
  }

  console.log("\n8. Evaluations");
  for (const [a, row] of DEMO_EVALUATIONS.entries()) {
    for (const [e, scores] of row.entries()) {
      if (!scores) continue;
      const account = evaluators[e].account;
      const id = BigInt(a + 1);
      await send(`declareNoConflict(app ${id}, evaluator ${e + 1})`, registry.write.declareNoConflict([id], { account }));
      await send(
        `submitEvaluation(app ${id}, evaluator ${e + 1}) [${scores.join(",")}]`,
        registry.write.submitEvaluation([id, scores, DEMO_FEEDBACK[a][e]!], { account }),
      );
    }
  }
}

if (reach("full")) {
  console.log("\n9. On-chain ranking & winner selection");
  await send("finalizeSelection(#1)", registry.write.finalizeSelection([1n]));
  const ranking = await registry.read.getRanking([1n]);
  for (const [i, id] of ranking.entries()) {
    const score = await registry.read.finalScore([id]);
    console.log(`   #${i + 1}  application ${id}  score ${(Number(score) / 10_000).toFixed(4)}${i < 2 ? "  ★ winner" : ""}`);
  }
  const winners = ranking.slice(0, DEMO_CALL.maxWinners);

  console.log("\n10. Grant approval (10 ETH each, 40/30/30)");
  for (const id of winners) {
    await send(
      `approveGrant(application ${id})`,
      management.write.approveGrant([id, parseEther(DEMO_CALL.grantEth), DEMO_CALL.stageBps]),
    );
  }

  console.log("\n11. Staged disbursements");
  const grantee = (id: bigint) => applicants[Number(id) - 1];
  // Grant 1 – complete lifecycle
  await send("releaseStage(grant 1, stage 1 – 40%)", management.write.releaseStage([1n, 0n]));
  const progress = saveDocument({ ...DEMO_REPORTS.progress, applicationId: Number(winners[0]) });
  await send(
    "submitReport(grant 1, progress report)",
    management.write.submitReport([1n, progress.uri, progress.hash], { account: grantee(winners[0]).account }),
  );
  await send("approveReport(grant 1, stage 2)", management.write.approveReport([1n, 1n]));
  await send("releaseStage(grant 1, stage 2 – 30%)", management.write.releaseStage([1n, 1n]));
  const final = saveDocument({ ...DEMO_REPORTS.final, applicationId: Number(winners[0]) });
  await send(
    "submitReport(grant 1, final report)",
    management.write.submitReport([1n, final.uri, final.hash], { account: grantee(winners[0]).account }),
  );
  await send("approveReport(grant 1, stage 3)", management.write.approveReport([1n, 2n]));
  await send("releaseStage(grant 1, stage 3 – 30%)", management.write.releaseStage([1n, 2n]));
  // Grant 2 – stage 1 paid, progress report waiting for approval (approve live in the UI)
  await send("releaseStage(grant 2, stage 1 – 40%)", management.write.releaseStage([2n, 0n]));
  const progress2 = saveDocument({ ...DEMO_REPORTS.progress, applicationId: Number(winners[1]) });
  await send(
    "submitReport(grant 2, progress report)",
    management.write.submitReport([2n, progress2.uri, progress2.hash], { account: grantee(winners[1]).account }),
  );
}

// A second, open call so that a new application can be submitted live.
console.log("\n12. Second (open) call for live submissions");
const call2Doc = saveDocument(SECOND_CALL.details);
await send(
  "createGrantCall(#2 Student Mobility…)",
  registry.write.createGrantCall([
    SECOND_CALL.title,
    call2Doc.uri,
    call2Doc.hash,
    (await now()) + BigInt(30 * DAY),
    parseEther(SECOND_CALL.maxRequestEth),
    SECOND_CALL.maxWinners,
    SECOND_CALL.minEvaluations,
    [...WEIGHTS] as [number, number, number, number],
  ]),
);

// ---------------------------------------------------------------- frontend config
function abiOf(name: string) {
  const file = path.join(contractsRoot, "artifacts/contracts", `${name}.sol`, `${name}.json`);
  return JSON.parse(readFileSync(file, "utf8")).abi;
}

const accounts = [
  { role: "admin", label: "University Grant Manager", address: admin.account.address },
  ...applicants.map((w, i) => ({
    role: "applicant",
    label: `Applicant ${i + 1} – ${(DEMO_APPLICATIONS[i].document as { applicant: string }).applicant}`,
    address: w.account.address,
  })),
  ...evaluators.map((w, i) => ({
    role: "evaluator",
    label: `Evaluator ${i + 1} – ${EVALUATOR_PROFILES[i].name}`,
    address: w.account.address,
  })),
];

mkdirSync(path.dirname(frontendConfig), { recursive: true });
writeFileSync(
  frontendConfig,
  JSON.stringify(
    {
      chainId,
      rpcUrl: "http://127.0.0.1:8545",
      deploymentBlock: Number(deploymentBlock),
      seededStage: stage,
      registry: { address: registry.address, abi: abiOf("GrantApplicationRegistry") },
      management: { address: management.address, abi: abiOf("GrantManagement") },
      accounts,
    },
    null,
    2,
  ),
);

console.log(`\nDone: ${txCount} transactions confirmed.`);
console.log(`Frontend config written to ${frontendConfig}`);
console.log(`Off-chain documents stored in ${STORE_DIR}\n`);
console.log("Demo accounts:");
for (const a of accounts) console.log(`  ${a.address}  ${a.label}`);
