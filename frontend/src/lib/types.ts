export const CRITERIA = ["Innovation", "Feasibility", "Academic value", "Budget justification"] as const;

export enum CallPhase {
  Open,
  Evaluation,
  Finalized,
}
export enum AppStatus {
  Submitted,
  UnderReview,
  Evaluated,
  Selected,
  NotSelected,
  Ineligible,
}
export enum ConflictStatus {
  Undeclared,
  NoConflict,
  Conflict,
}
export enum ConflictReason {
  None,
  ResearchTeamMember,
  PersonalRelationship,
  ProfessionalRelationship,
  FinancialInterest,
  Other,
}
export enum GrantStatus {
  None,
  Active,
  Completed,
}
export enum StageStatus {
  Locked,
  AwaitingReport,
  ReportSubmitted,
  Approved,
  Released,
}

export interface GrantCall {
  id: number;
  title: string;
  detailsURI: string;
  detailsHash: string;
  deadline: number;
  maxRequestAmount: bigint;
  maxWinners: number;
  minEvaluations: number;
  weights: number[];
  phase: CallPhase;
  createdAt: number;
  finalizedAt: number;
  applicationCount: number;
  ranking: number[];
}

export interface Evaluation {
  evaluator: string;
  scores: number[];
  weightedScore: number;
  feedback: string;
  submittedAt: number;
  submitted: boolean;
  voided: boolean;
  voidReason: string;
}

export interface ConflictDeclaration {
  status: ConflictStatus;
  reason: ConflictReason;
  note: string;
  declaredAt: number;
}

export interface Review {
  evaluator: string;
  assigned: boolean;
  conflict: ConflictDeclaration;
  evaluation: Evaluation;
}

export interface Application {
  id: number;
  callId: number;
  applicant: string;
  title: string;
  documentURI: string;
  documentHash: string;
  requestedAmount: bigint;
  submittedAt: number;
  status: AppStatus;
  assignedCount: number;
  conflictCount: number;
  evaluationCount: number;
  voidedCount: number;
  totalWeightedScore: bigint;
  rank: number;
  ineligibilityReason: string;
  finalScore: number; // scaled by 10_000
  pending: number;
  /** every evaluator who was ever assigned (current assignment in `assigned`) */
  reviews: Review[];
}

export interface Stage {
  index: number;
  percentBps: number;
  amount: bigint;
  status: StageStatus;
  reportURI: string;
  reportHash: string;
  reportSubmittedAt: number;
  approvedAt: number;
  approvedBy: string;
  releasedAt: number;
  releasedBy: string;
  rejectionReason: string;
}

export interface Grant {
  id: number;
  applicationId: number;
  callId: number;
  recipient: string;
  amount: bigint;
  released: bigint;
  stageCount: number;
  nextStage: number;
  status: GrantStatus;
  approvedAt: number;
  approvedBy: string;
  stages: Stage[];
}

export interface ChainEvent {
  contract: "Registry" | "Management";
  name: string;
  args: Record<string, unknown>;
  blockNumber: number;
  txHash: string;
  logIndex: number;
  timestamp: number;
}

export interface Evaluator {
  address: string;
  active: boolean;
}

export interface Roles {
  isAdmin: boolean;
  isManager: boolean;
  isEvaluator: boolean;
  isTreasurer: boolean;
}

export interface ChainData {
  chainTime: number;
  blockNumber: number;
  calls: GrantCall[];
  applications: Application[];
  evaluators: Evaluator[];
  grants: Grant[];
  treasury: { balance: bigint; committed: bigint; released: bigint; available: bigint };
  events: ChainEvent[];
}
