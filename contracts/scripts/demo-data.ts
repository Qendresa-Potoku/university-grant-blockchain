/**
 * Deterministic demonstration data shared by the seed script and the tests.
 *
 * Only the title, requested amount and a sha256 hash/URI of each document go
 * on-chain. The full JSON documents below are written to the off-chain
 * document store (see frontend/vite.config.ts and scripts/offchain-store.ts).
 */

export const CRITERIA = [
  "Innovation",
  "Feasibility",
  "Academic value",
  "Budget justification",
] as const;

/** Default weights in percent (sum = 100). */
export const WEIGHTS = [30, 25, 25, 20] as const;

/** Demo account layout (indices into the Hardhat default accounts). */
export const ACCOUNT_INDEX = {
  admin: 0,
  applicants: [1, 2, 3, 4, 5],
  evaluators: [6, 7, 8],
} as const;

export const DEMO_CALL = {
  title: "University Research Innovation Grants 2027",
  maxRequestEth: "10",
  maxWinners: 2,
  minEvaluations: 2,
  /** Grant approved per winner (ETH) and staged split in basis points. */
  grantEth: "10",
  stageBps: [4000, 3000, 3000],
  details: {
    type: "grant-call",
    title: "University Research Innovation Grants 2027",
    organizer: "Office for Research & Innovation",
    summary:
      "Competitive internal funding for interdisciplinary research projects led by students, researchers and academic staff.",
    eligibility: [
      "Applicant is an enrolled student, researcher or member of academic staff.",
      "Requested budget must not exceed 10 ETH (test network).",
      "One application per applicant per call.",
      "Members of the evaluation committee and grant managers cannot apply.",
    ],
    criteria: [
      { name: "Innovation", weight: 30 },
      { name: "Feasibility", weight: 25 },
      { name: "Academic value", weight: 25 },
      { name: "Budget justification", weight: 20 },
    ],
    disbursement: [
      "Stage 1 - 40% after grant approval",
      "Stage 2 - 30% after the progress report is approved",
      "Stage 3 - 30% after the final report is approved",
    ],
  },
};

export const SECOND_CALL = {
  title: "Student Mobility & Conference Grants 2027",
  maxRequestEth: "3",
  maxWinners: 3,
  minEvaluations: 2,
  details: {
    type: "grant-call",
    title: "Student Mobility & Conference Grants 2027",
    organizer: "Office for Research & Innovation",
    summary:
      "Open call supporting conference participation and short research visits. Use this call to demonstrate a live application submission.",
    eligibility: [
      "Enrolled students and early-career researchers.",
      "Requested budget must not exceed 3 ETH (test network).",
    ],
    criteria: [
      { name: "Innovation", weight: 30 },
      { name: "Feasibility", weight: 25 },
      { name: "Academic value", weight: 25 },
      { name: "Budget justification", weight: 20 },
    ],
  },
};

export interface DemoApplication {
  title: string;
  requestedEth: string;
  document: Record<string, unknown>;
}

export const DEMO_APPLICATIONS: DemoApplication[] = [
  {
    title: "Low-Cost IoT Sensor Network for River Water Quality Monitoring",
    requestedEth: "8",
    document: {
      type: "grant-application",
      title: "Low-Cost IoT Sensor Network for River Water Quality Monitoring",
      applicant: "Arta Gashi",
      position: "PhD Candidate",
      department: "Faculty of Civil & Environmental Engineering",
      team: ["Arta Gashi (PI)", "Leon Morina (MSc student)"],
      summary:
        "Deploy 25 solar-powered sensor nodes measuring pH, turbidity, temperature and dissolved oxygen along the river basin, with open real-time data for municipalities.",
      description:
        "Existing monitoring relies on monthly manual sampling, which misses pollution events. The project designs a low-cost sensor node (< 120 EUR per unit), calibrates it against laboratory measurements and publishes an open dataset. Expected outputs: an open hardware design, a 12-month dataset and one journal article.",
      budget: [
        { item: "Sensor hardware (25 nodes)", eth: 4 },
        { item: "Laboratory calibration", eth: 2 },
        { item: "Field work and maintenance", eth: 2 },
      ],
      durationMonths: 12,
    },
  },
  {
    title: "AI-Assisted Early Screening of Diabetic Retinopathy in Primary Care",
    requestedEth: "10",
    document: {
      type: "grant-application",
      title: "AI-Assisted Early Screening of Diabetic Retinopathy in Primary Care",
      applicant: "Dr. Blerina Shala",
      position: "Postdoctoral Researcher",
      department: "Faculty of Medicine / Department of Computer Science",
      team: ["Dr. Blerina Shala (PI)", "Erion Kelmendi (PhD student)", "Partner: University Clinical Centre, Ophthalmology"],
      summary:
        "Train and clinically validate a lightweight deep-learning model that screens retinal photographs taken with low-cost smartphone adapters in primary care centres.",
      description:
        "Diabetic retinopathy is a leading cause of preventable blindness, yet specialist screening capacity is limited. The project builds an anonymised dataset of 8,000 graded images under ethics approval, trains a model that runs offline on a tablet and evaluates sensitivity/specificity in a prospective pilot in three primary care centres.",
      budget: [
        { item: "Smartphone fundus adapters and tablets", eth: 3 },
        { item: "Image grading by ophthalmologists", eth: 3 },
        { item: "GPU compute", eth: 2 },
        { item: "Clinical pilot and dissemination", eth: 2 },
      ],
      durationMonths: 18,
    },
  },
  {
    title: "Blockchain-Based Verification of Academic Credentials",
    requestedEth: "7",
    document: {
      type: "grant-application",
      title: "Blockchain-Based Verification of Academic Credentials",
      applicant: "Driton Rexhepi",
      position: "MSc Student",
      department: "Department of Computer Science",
      team: ["Driton Rexhepi (PI)", "Supervisor: Distributed Systems Lab"],
      summary:
        "A permissioned registry where the university issues diploma hashes so that employers can verify credentials without contacting the registrar.",
      description:
        "Diploma fraud and slow manual verification are recurring problems. The project prototypes a W3C Verifiable Credentials issuer anchored on an Ethereum test network, evaluates privacy (no personal data on-chain) and measures verification time against the current process.",
      budget: [
        { item: "Development and testing", eth: 4 },
        { item: "Security audit", eth: 2 },
        { item: "User study with employers", eth: 1 },
      ],
      durationMonths: 10,
    },
  },
  {
    title: "Digital Archive and Speech Corpus of Endangered Regional Dialects",
    requestedEth: "10",
    document: {
      type: "grant-application",
      title: "Digital Archive and Speech Corpus of Endangered Regional Dialects",
      applicant: "Prof. Ass. Vjosa Berisha",
      position: "Assistant Professor",
      department: "Faculty of Philology",
      team: ["Prof. Ass. Vjosa Berisha (PI)", "Two MA students in linguistics", "Partner: National Library"],
      summary:
        "Record, transcribe and openly publish 200 hours of speech from elderly speakers of rapidly disappearing regional dialects.",
      description:
        "Several regional dialects are no longer transmitted to younger generations. The project performs field recordings with informed consent, produces time-aligned transcriptions, and publishes a searchable open archive and a speech corpus suitable for speech-technology research.",
      budget: [
        { item: "Field recording equipment", eth: 2 },
        { item: "Field trips", eth: 3 },
        { item: "Transcription and annotation", eth: 4 },
        { item: "Archive hosting", eth: 1 },
      ],
      durationMonths: 24,
    },
  },
  {
    title: "Smart Campus Energy Optimisation Using Occupancy Data",
    requestedEth: "9",
    document: {
      type: "grant-application",
      title: "Smart Campus Energy Optimisation Using Occupancy Data",
      applicant: "Ilir Hoxha",
      position: "BSc Student",
      department: "Faculty of Electrical & Computer Engineering",
      team: ["Ilir Hoxha (PI)", "Two BSc students"],
      summary:
        "Use Wi-Fi occupancy estimates to schedule heating in lecture halls and reduce campus energy consumption.",
      description:
        "Lecture halls are heated on fixed schedules regardless of use. The project estimates occupancy from anonymised Wi-Fi connection counts and proposes heating schedules for two buildings; savings are estimated through simulation.",
      budget: [
        { item: "Sensors and controllers", eth: 5 },
        { item: "Software development", eth: 3 },
        { item: "Contingency", eth: 1 },
      ],
      durationMonths: 9,
    },
  },
];

export const EVALUATOR_PROFILES = [
  { name: "Prof. Dr. Elira Krasniqi", field: "Biomedical Engineering" },
  { name: "Prof. Dr. Arben Dervishi", field: "Computer Science" },
  { name: "Prof. Dr. Teuta Leka", field: "Social Sciences & Humanities" },
];

/** Conflict-of-interest declarations: applicationIndex/evaluatorIndex are 0-based. */
export const DEMO_CONFLICTS = [
  {
    applicationIndex: 2,
    evaluatorIndex: 1,
    reason: 1, // ConflictReason.ResearchTeamMember
    note: "I lead the Distributed Systems Lab that supervises this project.",
  },
];

/**
 * scores[applicationIndex][evaluatorIndex] = [Innovation, Feasibility, Academic value, Budget]
 * null = the evaluator declared a conflict of interest and does not score.
 *
 * Weighted per evaluator = 30*I + 25*F + 25*A + 20*B (scale x100)
 *  App1: 725, 725, 750           -> avg 733.33 -> 7.3333
 *  App2: 855, 880, 845           -> avg 860.00 -> 8.6000   (winner #1)
 *  App3: 735, (conflict), 775   -> avg 755.00 -> 7.5500   (evaluator 2 conflicted)
 *  App4: 825, 800, 830           -> avg 818.33 -> 8.1833   (winner #2)
 *  App5: 580, 625, 550           -> avg 585.00 -> 5.8500
 */
export const DEMO_EVALUATIONS: ([number, number, number, number] | null)[][] = [
  [[7, 8, 7, 7], [7, 7, 8, 7], [8, 7, 7, 8]],
  [[9, 8, 9, 8], [9, 9, 9, 8], [8, 8, 9, 9]],
  [[9, 6, 7, 7], null, [8, 7, 8, 8]], // 735, -, 775 -> avg 755 -> 7.55
  [[8, 8, 9, 8], [8, 7, 9, 8], [9, 8, 8, 8]],
  [[6, 6, 6, 5], [6, 7, 6, 6], [5, 6, 6, 5]],
];

export const DEMO_FEEDBACK: (string | null)[][] = [
  [
    "Relevant environmental problem and a sound open-hardware approach. Calibration plan is credible; dissemination to municipalities should be more concrete.",
    "Good feasibility. The innovation is incremental compared to existing low-cost sensor projects.",
    "Clear budget and realistic timeline. Strong societal value, moderate academic novelty.",
  ],
  [
    "Excellent proposal with clear clinical impact. Ethics approval and validation protocol are well designed.",
    "Highly innovative use of lightweight models for offline screening. Strong interdisciplinary team.",
    "Very strong academic value and convincing partner letter. Budget is well justified.",
  ],
  [
    "Innovative and timely topic. The privacy analysis is a strength; the user study is somewhat thin.",
    null,
    "Solid technical plan and appropriate budget. The academic contribution should be positioned against existing VC frameworks.",
  ],
  [
    "Outstanding cultural and academic value. Field work plan is realistic and consent procedures are well described.",
    "Valuable open corpus. The 24-month timeline is ambitious but achievable with the partner library.",
    "Highly original for the region and strongly aligned with university priorities. Budget is reasonable.",
  ],
  [
    "Useful idea but the energy savings are only simulated; a pilot measurement is missing.",
    "Technically feasible, but the budget for hardware is not well justified.",
    "Limited academic novelty; the proposal reads more like an operations project.",
  ],
];

/** Expected ranking (1-based application ids) and final scores (x10_000). */
export const EXPECTED_RANKING = [2n, 4n, 3n, 1n, 5n];
export const EXPECTED_FINAL_SCORES: Record<string, bigint> = {
  "1": 73333n,
  "2": 86000n,
  "3": 75500n,
  "4": 81833n,
  "5": 58500n,
};
export const EXPECTED_WINNERS = [2n, 4n];

export const DEMO_REPORTS = {
  progress: {
    type: "progress-report",
    summary:
      "Milestone 1 completed: data collection protocol approved, equipment procured, first results presented at the internal research seminar.",
  },
  final: {
    type: "final-report",
    summary:
      "Project completed: all deliverables published, open dataset released and a manuscript submitted to a peer-reviewed journal.",
  },
};
