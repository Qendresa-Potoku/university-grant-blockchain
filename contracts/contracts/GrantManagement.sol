// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// Minimal view of the registry that GrantManagement depends on.
interface IGrantApplicationRegistry {
    function getWinnerInfo(uint256 applicationId)
        external
        view
        returns (bool winner, address applicant, uint256 requestedAmount, uint256 callId);
}

/**
 * @title GrantManagement
 * @notice Funding layer of the University Grant Management System.
 *
 * Holds the grant treasury (test ETH only), approves grants for winners selected
 * by GrantApplicationRegistry and releases them in stages:
 *   stage 0 is unlocked by the grant approval itself,
 *   every later stage requires a report from the grantee that is approved by a
 *   grant manager, and the payment is executed by a treasurer.
 */
contract GrantManagement is AccessControl, ReentrancyGuard {
    bytes32 public constant GRANT_MANAGER_ROLE = keccak256("GRANT_MANAGER_ROLE");
    bytes32 public constant TREASURER_ROLE = keccak256("TREASURER_ROLE");

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_STAGES = 6;

    enum GrantStatus {
        None,
        Active,
        Completed
    }

    enum StageStatus {
        Locked, // previous stage not released yet
        AwaitingReport, // grantee must submit a report
        ReportSubmitted, // waiting for manager approval
        Approved, // ready to be paid
        Released // paid
    }

    struct Grant {
        uint256 id;
        uint256 applicationId;
        uint256 callId;
        address recipient;
        uint256 amount;
        uint256 released;
        uint8 stageCount;
        uint8 nextStage;
        GrantStatus status;
        uint256 approvedAt;
        address approvedBy;
    }

    struct Stage {
        uint16 percentBps;
        uint256 amount;
        StageStatus status;
        string reportURI;
        bytes32 reportHash;
        uint256 reportSubmittedAt;
        uint256 approvedAt;
        address approvedBy;
        uint256 releasedAt;
        address releasedBy;
        string rejectionReason;
    }

    IGrantApplicationRegistry public immutable registry;

    uint256 public grantCount;
    /// Approved but not yet released amount; the treasury must always cover it.
    uint256 public totalCommitted;
    uint256 public totalReleased;

    mapping(uint256 => Grant) private _grants;
    mapping(uint256 => Stage[]) private _stages;
    mapping(uint256 => uint256) public grantIdByApplication;
    mapping(address => uint256[]) private _recipientGrants;

    event TreasuryFunded(address indexed from, uint256 amount);
    event TreasuryWithdrawn(address indexed to, uint256 amount);
    event GrantApproved(uint256 indexed grantId, uint256 indexed applicationId, address indexed recipient, uint256 amount, uint16[] stageBps);
    event StageUnlocked(uint256 indexed grantId, uint256 indexed stageIndex);
    event ReportSubmitted(uint256 indexed grantId, uint256 indexed stageIndex, string reportURI, bytes32 reportHash);
    event ReportApproved(uint256 indexed grantId, uint256 indexed stageIndex, address indexed approver);
    event ReportRejected(uint256 indexed grantId, uint256 indexed stageIndex, address indexed approver, string reason);
    event StageReleased(uint256 indexed grantId, uint256 indexed stageIndex, address indexed recipient, uint256 amount);
    event GrantCompleted(uint256 indexed grantId, uint256 totalReleased);

    constructor(address registryAddress, address admin) {
        require(registryAddress != address(0) && admin != address(0), "Invalid address");
        registry = IGrantApplicationRegistry(registryAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(GRANT_MANAGER_ROLE, admin);
        _grantRole(TREASURER_ROLE, admin);
    }

    modifier grantExists(uint256 grantId) {
        require(grantId > 0 && grantId <= grantCount, "Grant does not exist");
        _;
    }

    // ------------------------------------------------------------------
    // Treasury
    // ------------------------------------------------------------------

    function fundTreasury() external payable {
        require(msg.value > 0, "No value");
        emit TreasuryFunded(msg.sender, msg.value);
    }

    receive() external payable {
        emit TreasuryFunded(msg.sender, msg.value);
    }

    function availableBalance() public view returns (uint256) {
        return address(this).balance - totalCommitted;
    }

    /// Only uncommitted funds can be withdrawn; approved grants stay covered.
    function withdrawUncommitted(address payable to, uint256 amount)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
        nonReentrant
    {
        require(to != address(0), "Invalid recipient");
        require(amount > 0 && amount <= availableBalance(), "Amount exceeds uncommitted funds");
        emit TreasuryWithdrawn(to, amount);
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "Transfer failed");
    }

    // ------------------------------------------------------------------
    // Grant approval
    // ------------------------------------------------------------------

    /// @param stageBps share of each stage in basis points, must sum to 10_000
    ///        (demo: [4000, 3000, 3000]).
    function approveGrant(uint256 applicationId, uint256 amount, uint16[] calldata stageBps)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        returns (uint256 grantId)
    {
        require(grantIdByApplication[applicationId] == 0, "Grant already approved");
        (bool winner, address applicant, uint256 requested, uint256 callId) = registry.getWinnerInfo(applicationId);
        require(winner, "Application is not a selected winner");
        require(amount > 0 && amount <= requested, "Amount must be within requested budget");
        require(stageBps.length > 0 && stageBps.length <= MAX_STAGES, "Invalid stage count");
        require(address(this).balance >= totalCommitted + amount, "Insufficient treasury balance");

        uint256 sumBps;
        for (uint256 i = 0; i < stageBps.length; i++) {
            require(stageBps[i] > 0, "Stage share must be > 0");
            sumBps += stageBps[i];
        }
        require(sumBps == BPS, "Stage shares must sum to 100%");

        grantId = ++grantCount;
        Grant storage g = _grants[grantId];
        g.id = grantId;
        g.applicationId = applicationId;
        g.callId = callId;
        g.recipient = applicant;
        g.amount = amount;
        g.stageCount = uint8(stageBps.length);
        g.status = GrantStatus.Active;
        g.approvedAt = block.timestamp;
        g.approvedBy = msg.sender;

        uint256 allocated;
        for (uint256 i = 0; i < stageBps.length; i++) {
            // last stage receives the remainder so the stages sum exactly to `amount`
            uint256 stageAmount = i == stageBps.length - 1 ? amount - allocated : (amount * stageBps[i]) / BPS;
            allocated += stageAmount;
            Stage storage s = _stages[grantId].push();
            s.percentBps = stageBps[i];
            s.amount = stageAmount;
            s.status = StageStatus.Locked;
        }
        // Stage 0 is approved by the grant approval itself.
        Stage storage first = _stages[grantId][0];
        first.status = StageStatus.Approved;
        first.approvedAt = block.timestamp;
        first.approvedBy = msg.sender;

        grantIdByApplication[applicationId] = grantId;
        _recipientGrants[applicant].push(grantId);
        totalCommitted += amount;

        emit GrantApproved(grantId, applicationId, applicant, amount, stageBps);
        emit ReportApproved(grantId, 0, msg.sender);
    }

    // ------------------------------------------------------------------
    // Reports
    // ------------------------------------------------------------------

    /// Grantee submits the progress / final report for the current stage.
    function submitReport(uint256 grantId, string calldata reportURI, bytes32 reportHash)
        external
        grantExists(grantId)
    {
        Grant storage g = _grants[grantId];
        require(msg.sender == g.recipient, "Only the grantee can submit reports");
        require(g.status == GrantStatus.Active, "Grant not active");
        require(bytes(reportURI).length > 0 && reportHash != bytes32(0), "Report reference required");
        Stage storage s = _stages[grantId][g.nextStage];
        require(s.status == StageStatus.AwaitingReport, "Stage is not awaiting a report");

        s.reportURI = reportURI;
        s.reportHash = reportHash;
        s.reportSubmittedAt = block.timestamp;
        s.rejectionReason = "";
        s.status = StageStatus.ReportSubmitted;
        emit ReportSubmitted(grantId, g.nextStage, reportURI, reportHash);
    }

    function approveReport(uint256 grantId, uint256 stageIndex)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        grantExists(grantId)
    {
        Grant storage g = _grants[grantId];
        require(stageIndex == g.nextStage, "Not the current stage");
        Stage storage s = _stages[grantId][stageIndex];
        require(s.status == StageStatus.ReportSubmitted, "No report to approve");
        s.status = StageStatus.Approved;
        s.approvedAt = block.timestamp;
        s.approvedBy = msg.sender;
        emit ReportApproved(grantId, stageIndex, msg.sender);
    }

    function rejectReport(uint256 grantId, uint256 stageIndex, string calldata reason)
        external
        onlyRole(GRANT_MANAGER_ROLE)
        grantExists(grantId)
    {
        Grant storage g = _grants[grantId];
        require(stageIndex == g.nextStage, "Not the current stage");
        Stage storage s = _stages[grantId][stageIndex];
        require(s.status == StageStatus.ReportSubmitted, "No report to reject");
        require(bytes(reason).length > 0, "Reason required");
        s.status = StageStatus.AwaitingReport;
        s.rejectionReason = reason;
        emit ReportRejected(grantId, stageIndex, msg.sender, reason);
    }

    // ------------------------------------------------------------------
    // Disbursement
    // ------------------------------------------------------------------

    /// Pays an approved stage. Stages are paid strictly in order and only once.
    /// Checks-Effects-Interactions + nonReentrant.
    function releaseStage(uint256 grantId, uint256 stageIndex)
        external
        onlyRole(TREASURER_ROLE)
        nonReentrant
        grantExists(grantId)
    {
        Grant storage g = _grants[grantId];
        // ---- checks
        require(g.status == GrantStatus.Active, "Grant not active");
        require(stageIndex == g.nextStage, "Stages must be released in order");
        Stage storage s = _stages[grantId][stageIndex];
        require(s.status != StageStatus.Released, "Stage already released");
        require(s.status == StageStatus.Approved, "Stage not approved");
        uint256 payment = s.amount;
        require(g.released + payment <= g.amount, "Exceeds approved grant amount");

        // ---- effects
        s.status = StageStatus.Released;
        s.releasedAt = block.timestamp;
        s.releasedBy = msg.sender;
        g.released += payment;
        g.nextStage++;
        totalCommitted -= payment;
        totalReleased += payment;

        emit StageReleased(grantId, stageIndex, g.recipient, payment);

        if (g.nextStage == g.stageCount) {
            g.status = GrantStatus.Completed;
            emit GrantCompleted(grantId, g.released);
        } else {
            _stages[grantId][g.nextStage].status = StageStatus.AwaitingReport;
            emit StageUnlocked(grantId, g.nextStage);
        }

        // ---- interaction
        (bool ok, ) = payable(g.recipient).call{value: payment}("");
        require(ok, "Transfer failed");
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    function getGrant(uint256 grantId) external view grantExists(grantId) returns (Grant memory) {
        return _grants[grantId];
    }

    function getStages(uint256 grantId) external view grantExists(grantId) returns (Stage[] memory) {
        return _stages[grantId];
    }

    function getRecipientGrantIds(address recipient) external view returns (uint256[] memory) {
        return _recipientGrants[recipient];
    }

    function remainingAmount(uint256 grantId) external view grantExists(grantId) returns (uint256) {
        Grant storage g = _grants[grantId];
        return g.amount - g.released;
    }
}
