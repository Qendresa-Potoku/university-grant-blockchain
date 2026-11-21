import { Interface, type Log } from "ethers";
import {
  DEPLOYMENT_BLOCK,
  MANAGEMENT_ADDRESS,
  REGISTRY_ADDRESS,
  managementRead,
  readProvider,
  registryRead,
} from "./chain";
import type {
  Application,
  ChainData,
  ChainEvent,
  ConflictDeclaration,
  Evaluation,
  Grant,
  GrantCall,
  Review,
  Roles,
  Stage,
} from "./types";

const n = (v: unknown) => Number(v);

function toCall(r: any, ranking: bigint[]): GrantCall {
  return {
    id: n(r.id),
    title: r.title,
    detailsURI: r.detailsURI,
    detailsHash: r.detailsHash,
    deadline: n(r.deadline),
    maxRequestAmount: r.maxRequestAmount,
    maxWinners: n(r.maxWinners),
    minEvaluations: n(r.minEvaluations),
    weights: [...r.weights].map(n),
    phase: n(r.phase),
    createdAt: n(r.createdAt),
    finalizedAt: n(r.finalizedAt),
    applicationCount: n(r.applicationCount),
    ranking: ranking.map(n),
  };
}

function toEvaluation(r: any): Evaluation {
  return {
    evaluator: r.evaluator,
    scores: [...r.scores].map(n),
    weightedScore: n(r.weightedScore),
    feedback: r.feedback,
    submittedAt: n(r.submittedAt),
    submitted: r.submitted,
    voided: r.voided,
    voidReason: r.voidReason,
  };
}

function toConflict(r: any): ConflictDeclaration {
  return { status: n(r.status), reason: n(r.reason), note: r.note, declaredAt: n(r.declaredAt) };
}

function toStage(r: any, index: number): Stage {
  return {
    index,
    percentBps: n(r.percentBps),
    amount: r.amount,
    status: n(r.status),
    reportURI: r.reportURI,
    reportHash: r.reportHash,
    reportSubmittedAt: n(r.reportSubmittedAt),
    approvedAt: n(r.approvedAt),
    approvedBy: r.approvedBy,
    releasedAt: n(r.releasedAt),
    releasedBy: r.releasedBy,
    rejectionReason: r.rejectionReason,
  };
}

const blockTimes = new Map<number, number>();

async function loadEvents(): Promise<ChainEvent[]> {
  const sources = [
    { contract: "Registry" as const, address: REGISTRY_ADDRESS, iface: registryRead.interface as Interface },
    { contract: "Management" as const, address: MANAGEMENT_ADDRESS, iface: managementRead.interface as Interface },
  ];
  const out: ChainEvent[] = [];
  for (const s of sources) {
    const logs: Log[] = await readProvider.getLogs({ address: s.address, fromBlock: DEPLOYMENT_BLOCK, toBlock: "latest" });
    for (const log of logs) {
      const parsed = s.iface.parseLog(log);
      if (!parsed) continue;
      const args: Record<string, unknown> = {};
      parsed.fragment.inputs.forEach((input, i) => {
        const v = parsed.args[i];
        args[input.name] = typeof v === "object" && v !== null && "toArray" in v ? (v as any).toArray() : v;
      });
      out.push({
        contract: s.contract,
        name: parsed.name,
        args,
        blockNumber: log.blockNumber,
        txHash: log.transactionHash,
        logIndex: log.index,
        timestamp: 0,
      });
    }
  }
  const missing = [...new Set(out.map((e) => e.blockNumber))].filter((b) => !blockTimes.has(b));
  await Promise.all(
    missing.map(async (b) => {
      const block = await readProvider.getBlock(b);
      if (block) blockTimes.set(b, block.timestamp);
    }),
  );
  for (const e of out) e.timestamp = blockTimes.get(e.blockNumber) ?? 0;
  return out.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
}

export async function loadChainData(): Promise<ChainData> {
  const [block, callCount, appCount, evaluatorsRes, grantCount, balance, committed, released] = await Promise.all([
    readProvider.getBlock("latest"),
    registryRead.callCount(),
    registryRead.applicationCount(),
    registryRead.getEvaluators(),
    managementRead.grantCount(),
    readProvider.getBalance(MANAGEMENT_ADDRESS),
    managementRead.totalCommitted(),
    managementRead.totalReleased(),
  ]);

  const evaluators = (evaluatorsRes[0] as string[]).map((address, i) => ({
    address,
    active: Boolean(evaluatorsRes[1][i]),
  }));

  const calls = await Promise.all(
    Array.from({ length: n(callCount) }, async (_, i) => {
      const id = i + 1;
      const [c, ranking] = await Promise.all([registryRead.getGrantCall(id), registryRead.getRanking(id)]);
      return toCall(c, [...ranking]);
    }),
  );

  const applications: Application[] = await Promise.all(
    Array.from({ length: n(appCount) }, async (_, i) => {
      const id = i + 1;
      const [a, score, pending] = await Promise.all([
        registryRead.getApplication(id),
        registryRead.finalScore(id),
        registryRead.pendingEvaluations(id),
      ]);
      const reviews: Review[] = (
        await Promise.all(
          evaluators.map(async ({ address }) => {
            const [assigned, conflict, evaluation] = await Promise.all([
              registryRead.isAssigned(id, address),
              registryRead.getConflict(id, address),
              registryRead.getEvaluation(id, address),
            ]);
            return {
              evaluator: address,
              assigned: Boolean(assigned),
              conflict: toConflict(conflict),
              evaluation: toEvaluation(evaluation),
            };
          }),
        )
      ).filter((r) => r.assigned || r.conflict.status !== 0 || r.evaluation.submitted);

      return {
        id,
        callId: n(a.callId),
        applicant: a.applicant,
        title: a.title,
        documentURI: a.documentURI,
        documentHash: a.documentHash,
        requestedAmount: a.requestedAmount,
        submittedAt: n(a.submittedAt),
        status: n(a.status),
        assignedCount: n(a.assignedCount),
        conflictCount: n(a.conflictCount),
        evaluationCount: n(a.evaluationCount),
        voidedCount: n(a.voidedCount),
        totalWeightedScore: a.totalWeightedScore,
        rank: n(a.rank),
        ineligibilityReason: a.ineligibilityReason,
        finalScore: n(score),
        pending: n(pending),
        reviews,
      };
    }),
  );

  const grants: Grant[] = await Promise.all(
    Array.from({ length: n(grantCount) }, async (_, i) => {
      const id = i + 1;
      const [g, stages] = await Promise.all([managementRead.getGrant(id), managementRead.getStages(id)]);
      return {
        id,
        applicationId: n(g.applicationId),
        callId: n(g.callId),
        recipient: g.recipient,
        amount: g.amount,
        released: g.released,
        stageCount: n(g.stageCount),
        nextStage: n(g.nextStage),
        status: n(g.status),
        approvedAt: n(g.approvedAt),
        approvedBy: g.approvedBy,
        stages: [...stages].map(toStage),
      };
    }),
  );

  const events = await loadEvents();

  return {
    chainTime: block?.timestamp ?? Math.floor(Date.now() / 1000),
    blockNumber: block?.number ?? 0,
    calls,
    applications,
    evaluators,
    grants,
    treasury: { balance, committed, released, available: balance - committed },
    events,
  };
}

export async function loadRoles(address: string): Promise<Roles> {
  const [adminRole, managerRole, evaluatorRole, treasurerRole] = await Promise.all([
    registryRead.DEFAULT_ADMIN_ROLE(),
    registryRead.GRANT_MANAGER_ROLE(),
    registryRead.EVALUATOR_ROLE(),
    managementRead.TREASURER_ROLE(),
  ]);
  const [isAdmin, isManager, isEvaluator, isTreasurer] = await Promise.all([
    registryRead.hasRole(adminRole, address),
    registryRead.hasRole(managerRole, address),
    registryRead.hasRole(evaluatorRole, address),
    managementRead.hasRole(treasurerRole, address),
  ]);
  return { isAdmin, isManager, isEvaluator, isTreasurer };
}
