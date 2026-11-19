// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title GrantApplicationRegistry
 * @notice Competitive selection layer of the University Grant Management System.
 *
 * Responsibilities:
 *  - grant calls (deadline, eligibility limit, evaluation criteria weights)
 *  - application registration (only references + hashes of off-chain documents)
 *  - evaluator registry and evaluator-to-application assignment
 *  - conflict of interest declarations (enforced on-chain)
 *  - immutable evaluation submissions and automatic score calculation
 *  - deterministic on-chain ranking and winner selection
 *
 * The companion contract `GrantManagement` only READS this registry
 * (see `getWinnerInfo`) to decide whether an application may be funded.
 */
contract GrantApplicationRegistry is AccessControl {
    // ------------------------------------------------------------------
    // Roles & constants
    // ------------------------------------------------------------------

    bytes32 public constant GRANT_MANAGER_ROLE = keccak256("GRANT_MANAGER_ROLE");
    bytes32 public constant EVALUATOR_ROLE = keccak256("EVALUATOR_ROLE");

    uint8 public constant CRITERIA_COUNT = 4; // Innovation, Feasibility, Academic value, Budget justification
    uint8 public constant MIN_SCORE = 1;
    uint8 public constant MAX_SCORE = 10;
    uint256 public constant MAX_APPLICATIONS_PER_CALL = 50;
    uint256 public constant MAX_EVALUATORS_PER_APPLICATION = 7;
    uint256 public constant MAX_FEEDBACK_LENGTH = 2000;
    uint256 public constant MAX_TITLE_LENGTH = 200;

    /// Weighted score of one evaluation = sum(score_i * weight_i), weights sum to 100
    /// => scaled by 100 (e.g. 855 = 8.55). The final score is scaled by 10_000.
    uint256 public constant FINAL_SCORE_SCALE = 10_000;

    // ------------------------------------------------------------------
    // Types
    // ------------------------------------------------------------------

    enum CallPhase {
        Open, // accepting applications
        Evaluation, // submissions closed, committee evaluates
        Finalized // ranking computed, winners selected (immutable)
    }

    enum ApplicationStatus {
        Submitted, // registered, no evaluator assigned yet
        UnderReview, // evaluators assigned, evaluations pending
        Evaluated, // all assigned eligible evaluators submitted, ready for selection
        Selected, // winner
        NotSelected, // ranked but not among the winners
        Ineligible // failed eligibility screening
    }

    enum ConflictStatus {
        Undeclared,
        NoConflict,
        Conflict
    }

    enum ConflictReason {
        None,
        ResearchTeamMember,
        PersonalRelationship,
        ProfessionalRelationship,
        FinancialInterest,
        Other
    }

    struct GrantCall {
        uint256 id;
        string title;
        string detailsURI; // off-chain call text (eligibility rules, guidelines)
        bytes32 detailsHash; // sha256 of the off-chain document
        uint256 deadline;
        uint256 maxRequestAmount; // on-chain eligibility rule (wei)
        uint8 maxWinners;
        uint8 minEvaluations; // eligible evaluations required per application
        uint8[4] weights; // criteria weights in percent, sum = 100
        CallPhase phase;
        uint256 createdAt;
        uint256 finalizedAt;
        uint256 applicationCount;
    }

    struct Application {
        uint256 id;
        uint256 callId;
        address applicant;
        string title;
        string documentURI; // off-chain proposal document
        bytes32 documentHash; // sha256 of that document
        uint256 requestedAmount;
        uint256 submittedAt;
        ApplicationStatus status;
        uint8 assignedCount;
        uint8 conflictCount;
        uint8 evaluationCount; // valid (non-voided) evaluations
        uint8 voidedCount;
        uint256 totalWeightedScore;
        uint256 rank; // 1-based, 0 = not ranked
        string ineligibilityReason;
    }

    struct Evaluation {
        address evaluator;
        uint8[4] scores;
        uint256 weightedScore; // scaled by 100
        string feedback;
        uint256 submittedAt;
        bool submitted;
        bool voided;
        string voidReason;
    }

    struct ConflictDeclaration {
        ConflictStatus status;
        ConflictReason reason;
        string note;
        uint256 declaredAt;
    }

    // ------------------------------------------------------------------
    // Storage
    // ------------------------------------------------------------------

    uint256 public callCount;
    uint256 public applicationCount;

    mapping(uint256 => GrantCall) private _calls;
    mapping(uint256 => Application) private _applications;
    mapping(uint256 => uint256[]) private _callApplications;
    mapping(address => uint256[]) private _applicantApplications;
    mapping(uint256 => mapping(address => bool)) public hasApplied;

    address[] private _evaluatorList;
    mapping(address => bool) private _everEvaluator;

    mapping(uint256 => address[]) private _assignedEvaluators;
    mapping(uint256 => mapping(address => bool)) public isAssigned;
    mapping(address => uint256[]) private _evaluatorAssignments;
    mapping(uint256 => mapping(address => bool)) private _everAssigned;

    mapping(uint256 => mapping(address => ConflictDeclaration)) private _conflicts;
    mapping(uint256 => mapping(address => Evaluation)) private _evaluations;

    mapping(uint256 => uint256[]) private _ranking; // callId => application ids ordered by rank

    // ------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------

    event GrantCallCreated(uint256 indexed callId, string title, uint256 deadline, uint256 maxRequestAmount, uint8 maxWinners, uint8 minEvaluations, uint8[4] weights);
    event SubmissionsClosed(uint256 indexed callId, uint256 applicationCount);
    event ApplicationSubmitted(uint256 indexed applicationId, uint256 indexed callId, address indexed applicant, string title, uint256 requestedAmount, bytes32 documentHash);
    event ApplicationMarkedIneligible(uint256 indexed applicationId, string reason);
    event ApplicationStatusChanged(uint256 indexed applicationId, ApplicationStatus status);
    event EvaluatorRegistered(address indexed evaluator);
    event EvaluatorRemoved(address indexed evaluator);
    event EvaluatorAssigned(uint256 indexed applicationId, address indexed evaluator);
    event EvaluatorUnassigned(uint256 indexed applicationId, address indexed evaluator, string reason);
    event NoConflictDeclared(uint256 indexed applicationId, address indexed evaluator);
    event ConflictDeclared(uint256 indexed applicationId, address indexed evaluator, ConflictReason reason, string note);
    event EvaluationSubmitted(uint256 indexed applicationId, address indexed evaluator, uint8[4] scores, uint256 weightedScore);
    event EvaluationVoided(uint256 indexed applicationId, address indexed evaluator, address indexed admin, string reason);
    event ApplicationRanked(uint256 indexed applicationId, uint256 indexed callId, uint256 rank, uint256 finalScore, bool selected);
    event SelectionFinalized(uint256 indexed callId, uint256[] winners);

    // ------------------------------------------------------------------
    // Constructor
    // ------------------------------------------------------------------

    constructor(address admin) {
        require(admin != address(0), "Invalid admin");
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(GRANT_MANAGER_ROLE, admin);
        // Grant managers (not only the super admin) manage the evaluator pool.
        _setRoleAdmin(EVALUATOR_ROLE, GRANT_MANAGER_ROLE);
    }

    // ------------------------------------------------------------------
    // Modifiers / internal checks
    // ------------------------------------------------------------------

    modifier callExists(uint256 callId) {
        require(callId > 0 && callId <= callCount, "Grant call does not exist");
        _;
    }

    modifier applicationExists(uint256 applicationId) {
        require(applicationId > 0 && applicationId <= applicationCount, "Application does not exist");
        _;
    }

    // ------------------------------------------------------------------
    // Evaluator registry
    // ------------------------------------------------------------------

    function registerEvaluator(address evaluator) external onlyRole(GRANT_MANAGER_ROLE) {
        require(evaluator != address(0), "Invalid evaluator");
        require(!hasRole(EVALUATOR_ROLE, evaluator), "Already an evaluator");
        require(!hasRole(GRANT_MANAGER_ROLE, evaluator), "Managers cannot evaluate");
        _grantRole(EVALUATOR_ROLE, evaluator);
    }

    function removeEvaluator(address evaluator) external onlyRole(GRANT_MANAGER_ROLE) {
        require(hasRole(EVALUATOR_ROLE, evaluator), "Not an evaluator");
        _revokeRole(EVALUATOR_ROLE, evaluator);
    }

    /// Keeps the enumerable evaluator list in sync no matter which path grants the role.
    function _grantRole(bytes32 role, address account) internal override returns (bool granted) {
        granted = super._grantRole(role, account);
        if (granted && role == EVALUATOR_ROLE) {
            if (!_everEvaluator[account]) {
                _everEvaluator[account] = true;
                _evaluatorList.push(account);
            }
            emit EvaluatorRegistered(account);
        }
    }

    function _revokeRole(bytes32 role, address account) internal override returns (bool revoked) {
        revoked = super._revokeRole(role, account);
        if (revoked && role == EVALUATOR_ROLE) {
            emit EvaluatorRemoved(account);
        }
    }

    // ------------------------------------------------------------------
    // Grant calls
    // ------------------------------------------------------------------

    function createGrantCall(
        string calldata title,
        string calldata detailsURI,
        bytes32 detailsHash,
        uint256 deadline,
        uint256 maxRequestAmount,
        uint8 maxWinners,
        uint8 minEvaluations,
        uint8[4] calldata weights
    ) external onlyRole(GRANT_MANAGER_ROLE) returns (uint256 callId) {
        require(bytes(title).length > 0 && bytes(title).length <= MAX_TITLE_LENGTH, "Invalid title");
        require(deadline > block.timestamp, "Deadline must be in the future");
        require(maxRequestAmount > 0, "Max request must be > 0");
        require(maxWinners > 0, "At least one winner");
        require(minEvaluations > 0 && minEvaluations <= MAX_EVALUATORS_PER_APPLICATION, "Invalid minimum evaluations");
        uint256 sum;
        for (uint256 i = 0; i < CRITERIA_COUNT; i++) {
            require(weights[i] > 0, "Weights must be > 0");
            sum += weights[i];
        }
        require(sum == 100, "Weights must sum to 100");

        callId = ++callCount;
        GrantCall storage c = _calls[callId];
        c.id = callId;
        c.title = title;
        c.detailsURI = detailsURI;
        c.detailsHash = detailsHash;
        c.deadline = deadline;
        c.maxRequestAmount = maxRequestAmount;
        c.maxWinners = maxWinners;
        c.minEvaluations = minEvaluations;
        c.weights = weights;
        c.phase = CallPhase.Open;
        c.createdAt = block.timestamp;

        emit GrantCallCreated(callId, title, deadline, maxRequestAmount, maxWinners, minEvaluations, weights);
    }

    /// Submissions can only be closed once the published deadline has passed,
    /// so the administrator cannot cut a competition short.
    function closeSubmissions(uint256 callId) external onlyRole(GRANT_MANAGER_ROLE) callExists(callId) {
        GrantCall storage c = _calls[callId];
        require(c.phase == CallPhase.Open, "Call is not open");
        require(block.timestamp >= c.deadline, "Deadline not reached");
        c.phase = CallPhase.Evaluation;
        emit SubmissionsClosed(callId, c.applicationCount);
    }

    // ------------------------------------------------------------------
    // Applications
    // ------------------------------------------------------------------

    function submitApplication(
        uint256 callId,
        string calldata title,
        string calldata documentURI,
        bytes32 documentHash,
        uint256 requestedAmount
    ) external callExists(callId) returns (uint256 applicationId) {
        GrantCall storage c = _calls[callId];
        require(c.phase == CallPhase.Open, "Call is not open");
        require(block.timestamp < c.deadline, "Application deadline has passed");
        require(!hasApplied[callId][msg.sender], "Already applied to this call");
        require(!hasRole(EVALUATOR_ROLE, msg.sender), "Evaluators cannot apply");
        require(!hasRole(GRANT_MANAGER_ROLE, msg.sender), "Managers cannot apply");
        require(bytes(title).length > 0 && bytes(title).length <= MAX_TITLE_LENGTH, "Invalid title");
        require(bytes(documentURI).length > 0, "Document reference required");
        require(documentHash != bytes32(0), "Document hash required");
        require(requestedAmount > 0, "Requested amount must be > 0");
        require(requestedAmount <= c.maxRequestAmount, "Requested amount exceeds call limit");
        require(c.applicationCount < MAX_APPLICATIONS_PER_CALL, "Call is full");

        applicationId = ++applicationCount;
        Application storage a = _applications[applicationId];
        a.id = applicationId;
        a.callId = callId;
        a.applicant = msg.sender;
        a.title = title;
        a.documentURI = documentURI;
        a.documentHash = documentHash;
        a.requestedAmount = requestedAmount;
        a.submittedAt = block.timestamp;
        a.status = ApplicationStatus.Submitted;

        hasApplied[callId][msg.sender] = true;
        c.applicationCount++;
        _callApplications[callId].push(applicationId);
        _applicantApplications[msg.sender].push(applicationId);

        emit ApplicationSubmitted(applicationId, callId, msg.sender, title, requestedAmount, documentHash);
    }

    /// Eligibility screening. Only possible before any valid evaluation exists
    /// and before finalization; the reason is recorded publicly.
    function markIneligible(uint256 applicationId, string calldata reason)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        applicationExists(applicationId)
    {
        Application storage a = _applications[applicationId];
        require(_calls[a.callId].phase != CallPhase.Finalized, "Call finalized");
        require(a.status != ApplicationStatus.Ineligible, "Already ineligible");
        require(a.evaluationCount == 0 && a.voidedCount == 0, "Evaluation already started");
        require(bytes(reason).length > 0, "Reason required");
        a.status = ApplicationStatus.Ineligible;
        a.ineligibilityReason = reason;
        emit ApplicationMarkedIneligible(applicationId, reason);
        emit ApplicationStatusChanged(applicationId, ApplicationStatus.Ineligible);
    }

    // ------------------------------------------------------------------
    // Evaluator assignment
    // ------------------------------------------------------------------

    function assignEvaluator(uint256 applicationId, address evaluator)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        applicationExists(applicationId)
    {
        Application storage a = _applications[applicationId];
        require(_calls[a.callId].phase != CallPhase.Finalized, "Call finalized");
        require(a.status != ApplicationStatus.Ineligible, "Application ineligible");
        require(hasRole(EVALUATOR_ROLE, evaluator), "Not a registered evaluator");
        require(evaluator != a.applicant, "Applicant cannot evaluate own application");
        require(!isAssigned[applicationId][evaluator], "Evaluator already assigned");
        require(!_evaluations[applicationId][evaluator].submitted, "Evaluator already evaluated");
        require(_assignedEvaluators[applicationId].length < MAX_EVALUATORS_PER_APPLICATION, "Too many evaluators");

        isAssigned[applicationId][evaluator] = true;
        _assignedEvaluators[applicationId].push(evaluator);
        a.assignedCount++;
        if (!_everAssigned[applicationId][evaluator]) {
            _everAssigned[applicationId][evaluator] = true;
            _evaluatorAssignments[evaluator].push(applicationId);
        }
        emit EvaluatorAssigned(applicationId, evaluator);
        _refreshStatus(applicationId);
    }

    /// Removes a PENDING assignment (no evaluation, no conflict declared yet),
    /// e.g. an evaluator who is unavailable. Recorded with a reason.
    function unassignEvaluator(uint256 applicationId, address evaluator, string calldata reason)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        applicationExists(applicationId)
    {
        Application storage a = _applications[applicationId];
        require(_calls[a.callId].phase != CallPhase.Finalized, "Call finalized");
        require(isAssigned[applicationId][evaluator], "Evaluator not assigned");
        require(!_evaluations[applicationId][evaluator].submitted, "Evaluation already submitted");
        require(_conflicts[applicationId][evaluator].status != ConflictStatus.Conflict, "Conflict record must stay");
        require(bytes(reason).length > 0, "Reason required");

        isAssigned[applicationId][evaluator] = false;
        address[] storage list = _assignedEvaluators[applicationId];
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == evaluator) {
                list[i] = list[list.length - 1];
                list.pop();
                break;
            }
        }
        a.assignedCount--;
        emit EvaluatorUnassigned(applicationId, evaluator, reason);
        _refreshStatus(applicationId);
    }

    // ------------------------------------------------------------------
    // Conflict of interest
    // ------------------------------------------------------------------

    /// An evaluator must explicitly attest "no conflict" before scoring.
    function declareNoConflict(uint256 applicationId) external applicationExists(applicationId) {
        require(isAssigned[applicationId][msg.sender], "Not assigned to this application");
        require(_calls[_applications[applicationId].callId].phase != CallPhase.Finalized, "Call finalized");
        ConflictDeclaration storage d = _conflicts[applicationId][msg.sender];
        require(d.status == ConflictStatus.Undeclared, "Already declared");
        d.status = ConflictStatus.NoConflict;
        d.declaredAt = block.timestamp;
        emit NoConflictDeclared(applicationId, msg.sender);
    }

    /// Declares a conflict of interest. Irreversible: the evaluator is permanently
    /// excluded from scoring this application. Allowed until an evaluation is submitted.
    function declareConflict(uint256 applicationId, ConflictReason reason, string calldata note)
        external
        applicationExists(applicationId)
    {
        require(isAssigned[applicationId][msg.sender], "Not assigned to this application");
        require(_calls[_applications[applicationId].callId].phase != CallPhase.Finalized, "Call finalized");
        require(reason != ConflictReason.None, "Reason required");
        require(bytes(note).length <= 500, "Note too long");
        ConflictDeclaration storage d = _conflicts[applicationId][msg.sender];
        require(d.status != ConflictStatus.Conflict, "Conflict already declared");
        require(!_evaluations[applicationId][msg.sender].submitted, "Evaluation already submitted");

        d.status = ConflictStatus.Conflict;
        d.reason = reason;
        d.note = note;
        d.declaredAt = block.timestamp;
        _applications[applicationId].conflictCount++;

        emit ConflictDeclared(applicationId, msg.sender, reason, note);
        _refreshStatus(applicationId);
    }

    // ------------------------------------------------------------------
    // Evaluation
    // ------------------------------------------------------------------

    function submitEvaluation(uint256 applicationId, uint8[4] calldata scores, string calldata feedback)
        external
        applicationExists(applicationId)
    {
        Application storage a = _applications[applicationId];
        GrantCall storage c = _calls[a.callId];

        require(hasRole(EVALUATOR_ROLE, msg.sender), "Caller is not an evaluator");
        require(isAssigned[applicationId][msg.sender], "Not assigned to this application");
        require(c.phase == CallPhase.Evaluation, "Call is not in evaluation phase");
        require(
            a.status == ApplicationStatus.UnderReview || a.status == ApplicationStatus.Evaluated,
            "Application not under review"
        );

        ConflictStatus cs = _conflicts[applicationId][msg.sender].status;
        require(cs != ConflictStatus.Conflict, "Conflict of interest declared");
        require(cs == ConflictStatus.NoConflict, "Declare no conflict first");

        Evaluation storage e = _evaluations[applicationId][msg.sender];
        require(!e.submitted, "Evaluation already submitted");
        require(bytes(feedback).length > 0 && bytes(feedback).length <= MAX_FEEDBACK_LENGTH, "Invalid feedback");

        uint256 weighted;
        for (uint256 i = 0; i < CRITERIA_COUNT; i++) {
            require(scores[i] >= MIN_SCORE && scores[i] <= MAX_SCORE, "Score out of range");
            weighted += uint256(scores[i]) * c.weights[i];
        }

        e.evaluator = msg.sender;
        e.scores = scores;
        e.weightedScore = weighted;
        e.feedback = feedback;
        e.submittedAt = block.timestamp;
        e.submitted = true;

        a.evaluationCount++;
        a.totalWeightedScore += weighted;

        emit EvaluationSubmitted(applicationId, msg.sender, scores, weighted);
        _refreshStatus(applicationId);
    }

    /// Explicit, audited administrative correction: the super admin may void an
    /// evaluation (e.g. an undeclared conflict discovered later). The admin can NOT
    /// edit scores; the voided evaluator can never re-score this application and a
    /// replacement evaluator must be assigned if not enough evaluations remain.
    function voidEvaluation(uint256 applicationId, address evaluator, string calldata reason)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
        applicationExists(applicationId)
    {
        Application storage a = _applications[applicationId];
        require(_calls[a.callId].phase == CallPhase.Evaluation, "Call is not in evaluation phase");
        Evaluation storage e = _evaluations[applicationId][evaluator];
        require(e.submitted && !e.voided, "No valid evaluation");
        require(bytes(reason).length > 0, "Reason required");

        e.voided = true;
        e.voidReason = reason;
        a.evaluationCount--;
        a.voidedCount++;
        a.totalWeightedScore -= e.weightedScore;

        emit EvaluationVoided(applicationId, evaluator, msg.sender, reason);
        _refreshStatus(applicationId);
    }

    // ------------------------------------------------------------------
    // Ranking & winner selection
    // ------------------------------------------------------------------

    /// Computes the ranking on-chain and selects the top `maxWinners` applications.
    /// Requires every eligible application to be fully evaluated. Ties are broken
    /// by earlier submission (lower id). Nobody can choose winners manually.
    function finalizeSelection(uint256 callId) external onlyRole(GRANT_MANAGER_ROLE) callExists(callId) {
        GrantCall storage c = _calls[callId];
        require(c.phase == CallPhase.Evaluation, "Call is not in evaluation phase");

        uint256[] storage ids = _callApplications[callId];
        uint256[] memory ranked = new uint256[](ids.length);
        uint256[] memory scores = new uint256[](ids.length);
        uint256 n;

        for (uint256 i = 0; i < ids.length; i++) {
            Application storage a = _applications[ids[i]];
            if (a.status == ApplicationStatus.Ineligible) continue;
            require(a.status == ApplicationStatus.Evaluated, "Not all applications are ready");
            uint256 s = _finalScore(a);
            // insertion sort: descending score, ascending id on ties (ids are increasing)
            uint256 j = n;
            while (j > 0 && scores[j - 1] < s) {
                ranked[j] = ranked[j - 1];
                scores[j] = scores[j - 1];
                j--;
            }
            ranked[j] = a.id;
            scores[j] = s;
            n++;
        }

        uint256 winnerCount = n < c.maxWinners ? n : c.maxWinners;
        uint256[] memory winners = new uint256[](winnerCount);

        for (uint256 r = 0; r < n; r++) {
            Application storage a = _applications[ranked[r]];
            bool selected = r < winnerCount;
            a.rank = r + 1;
            a.status = selected ? ApplicationStatus.Selected : ApplicationStatus.NotSelected;
            if (selected) winners[r] = a.id;
            _ranking[callId].push(a.id);
            emit ApplicationRanked(a.id, callId, r + 1, scores[r], selected);
            emit ApplicationStatusChanged(a.id, a.status);
        }

        c.phase = CallPhase.Finalized;
        c.finalizedAt = block.timestamp;
        emit SelectionFinalized(callId, winners);
    }

    // ------------------------------------------------------------------
    // Internal helpers
    // ------------------------------------------------------------------

    function _pending(Application storage a) private view returns (uint256) {
        return uint256(a.assignedCount) - a.conflictCount - a.evaluationCount - a.voidedCount;
    }

    function _finalScore(Application storage a) private view returns (uint256) {
        if (a.evaluationCount == 0) return 0;
        return (a.totalWeightedScore * 100) / a.evaluationCount;
    }

    function _refreshStatus(uint256 applicationId) private {
        Application storage a = _applications[applicationId];
        ApplicationStatus s = a.status;
        if (s == ApplicationStatus.Ineligible || s == ApplicationStatus.Selected || s == ApplicationStatus.NotSelected) {
            return;
        }
        ApplicationStatus next;
        if (a.assignedCount == 0) {
            next = ApplicationStatus.Submitted;
        } else if (_pending(a) == 0 && a.evaluationCount >= _calls[a.callId].minEvaluations) {
            next = ApplicationStatus.Evaluated;
        } else {
            next = ApplicationStatus.UnderReview;
        }
        if (next != s) {
            a.status = next;
            emit ApplicationStatusChanged(applicationId, next);
        }
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    function getGrantCall(uint256 callId) external view callExists(callId) returns (GrantCall memory) {
        return _calls[callId];
    }

    function getApplication(uint256 applicationId)
        external
        view
        applicationExists(applicationId)
        returns (Application memory)
    {
        return _applications[applicationId];
    }

    function getCallApplicationIds(uint256 callId) external view returns (uint256[] memory) {
        return _callApplications[callId];
    }

    function getApplicantApplicationIds(address applicant) external view returns (uint256[] memory) {
        return _applicantApplications[applicant];
    }

    function getAssignedEvaluators(uint256 applicationId) external view returns (address[] memory) {
        return _assignedEvaluators[applicationId];
    }

    /// Every application this evaluator was ever assigned to (check `isAssigned` for current state).
    function getEvaluatorAssignmentIds(address evaluator) external view returns (uint256[] memory) {
        return _evaluatorAssignments[evaluator];
    }

    function getEvaluators() external view returns (address[] memory list, bool[] memory active) {
        list = _evaluatorList;
        active = new bool[](list.length);
        for (uint256 i = 0; i < list.length; i++) {
            active[i] = hasRole(EVALUATOR_ROLE, list[i]);
        }
    }

    function getEvaluation(uint256 applicationId, address evaluator) external view returns (Evaluation memory) {
        return _evaluations[applicationId][evaluator];
    }

    function getConflict(uint256 applicationId, address evaluator) external view returns (ConflictDeclaration memory) {
        return _conflicts[applicationId][evaluator];
    }

    function getRanking(uint256 callId) external view returns (uint256[] memory) {
        return _ranking[callId];
    }

    /// Average of the weighted scores of all valid evaluations, scaled by 10_000.
    function finalScore(uint256 applicationId) external view applicationExists(applicationId) returns (uint256) {
        return _finalScore(_applications[applicationId]);
    }

    function pendingEvaluations(uint256 applicationId) external view applicationExists(applicationId) returns (uint256) {
        return _pending(_applications[applicationId]);
    }

    function isReadyForSelection(uint256 applicationId) external view applicationExists(applicationId) returns (bool) {
        return _applications[applicationId].status == ApplicationStatus.Evaluated;
    }

    function isWinner(uint256 applicationId) public view returns (bool) {
        return applicationId > 0 && applicationId <= applicationCount
            && _applications[applicationId].status == ApplicationStatus.Selected;
    }

    /// Interface consumed by GrantManagement.
    function getWinnerInfo(uint256 applicationId)
        external
        view
        returns (bool winner, address applicant, uint256 requestedAmount, uint256 callId)
    {
        winner = isWinner(applicationId);
        if (applicationId > 0 && applicationId <= applicationCount) {
            Application storage a = _applications[applicationId];
            applicant = a.applicant;
            requestedAmount = a.requestedAmount;
            callId = a.callId;
        }
    }
}
