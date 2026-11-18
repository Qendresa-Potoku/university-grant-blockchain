
 // SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.34;

contract GrantApplicationRegistry {

    // ========================================
    // ADMINISTRATOR
    // ========================================

    address public owner;

    modifier onlyOwner() {
        require(
            msg.sender == owner,
            "Only administrator can perform this action"
        );
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    // ========================================
    // GRANT ROUNDS
    // ========================================

    uint256 public grantRoundCount;

    struct GrantRound {
        string title;
        uint256 deadline;
        uint256 budget;
        uint256 maxWinners;
        bool isOpen;
    }

    mapping(uint256 => GrantRound) private grantRounds;

    event GrantRoundCreated(
        uint256 indexed grantId,
        string title,
        uint256 deadline,
        uint256 budget,
        uint256 maxWinners
    );

    function createGrantRound(
        string memory title,
        uint256 deadline,
        uint256 budget,
        uint256 maxWinners
    ) external onlyOwner {

        require(
            bytes(title).length > 0,
            "Title cannot be empty"
        );

        require(
            deadline > block.timestamp,
            "Deadline must be in the future"
        );

        require(
            budget > 0,
            "Budget must be greater than zero"
        );

        require(
            maxWinners > 0,
            "Must allow at least one winner"
        );

        grantRoundCount++;

        grantRounds[grantRoundCount] = GrantRound({
            title: title,
            deadline: deadline,
            budget: budget,
            maxWinners: maxWinners,
            isOpen: true
        });

        emit GrantRoundCreated(
            grantRoundCount,
            title,
            deadline,
            budget,
            maxWinners
        );
    }

    function getGrantRound(
        uint256 grantId
    ) external view returns (GrantRound memory) {

        require(
            grantId > 0 && grantId <= grantRoundCount,
            "Grant round does not exist"
        );

        return grantRounds[grantId];
    }

    // ========================================
    // STUDENT APPLICATIONS
    // ========================================

    // Application lifecycle starts as Submitted.
    // Additional statuses will be used later
    // when the committee evaluates applications.
    enum ApplicationStatus {
        Submitted,
        UnderReview,
        Approved,
        Rejected,
        Funded
    }

    uint256 public applicationCount;

    struct Application {
        uint256 grantId;
        address applicant;
        string documentCID;
        ApplicationStatus status;
    }

    // Application ID => Application details
    mapping(uint256 => Application) private applications;

    // Grant ID => Student address => Has applied
    mapping(uint256 => mapping(address => bool))
        public hasApplied;

    event ApplicationSubmitted(
        uint256 indexed applicationId,
        uint256 indexed grantId,
        address indexed applicant,
        string documentCID
    );

    // ========================================
    // SUBMIT APPLICATION
    // ========================================

    function submitApplication(
        uint256 grantId,
        string memory documentCID
    ) external {

        // 1. Check that the grant exists
        require(
            grantId > 0 && grantId <= grantRoundCount,
            "Grant round does not exist"
        );

        GrantRound storage grant = grantRounds[grantId];

        // 2. Check that the grant is open
        require(
            grant.isOpen,
            "Grant round is closed"
        );

        // 3. Check that the deadline has not passed
        require(
            block.timestamp < grant.deadline,
            "Application deadline has passed"
        );

        // 4. Prevent duplicate applications
        require(
            !hasApplied[grantId][msg.sender],
            "Student has already applied"
        );

        // 5. Require a document reference
        require(
            bytes(documentCID).length > 0,
            "Document CID cannot be empty"
        );

        // 6. Generate a unique application ID
        applicationCount++;

        // 7. Store the application
        applications[applicationCount] = Application({
            grantId: grantId,
            applicant: msg.sender,
            documentCID: documentCID,
            status: ApplicationStatus.Submitted
        });

        // 8. Mark this wallet as having applied
        hasApplied[grantId][msg.sender] = true;

        // 9. Record the submission event
        emit ApplicationSubmitted(
            applicationCount,
            grantId,
            msg.sender,
            documentCID
        );
    }

    // ========================================
    // GET APPLICATION
    // ========================================

    function getApplication(
        uint256 applicationId
    ) external view returns (Application memory) {

        require(
            applicationId > 0 &&
            applicationId <= applicationCount,
            "Application does not exist"
        );

        return applications[applicationId];
    }
}
