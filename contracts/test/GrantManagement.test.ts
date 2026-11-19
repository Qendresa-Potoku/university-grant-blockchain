import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getAddress, parseEther } from "viem";
import {
  docHash,
  finalizedFixture,
  grantsApprovedFixture,
  networkHelpers,
  viem,
} from "./fixtures.js";

const Stage = { Locked: 0, AwaitingReport: 1, ReportSubmitted: 2, Approved: 3, Released: 4 };
const GrantStatus = { None: 0, Active: 1, Completed: 2 };
const STAGES = [4000, 3000, 3000];
const TEN = parseEther("10");

describe("GrantManagement", () => {
  // ----------------------------------------------------------------------------
  describe("Grant approval", () => {
    it("approves a grant for a selected winner with 40/30/30 stages", async () => {
      const { management, applicants } = await networkHelpers.loadFixture(finalizedFixture);
      await viem.assertions.emit(management.write.approveGrant([2n, TEN, STAGES]), management, "GrantApproved");
      const g = await management.read.getGrant([1n]);
      assert.equal(g.recipient, getAddress(applicants[1].account.address));
      assert.equal(g.amount, TEN);
      assert.equal(g.status, GrantStatus.Active);
      const stages = await management.read.getStages([1n]);
      assert.deepEqual(stages.map((s) => s.amount), [parseEther("4"), parseEther("3"), parseEther("3")]);
      assert.deepEqual(stages.map((s) => s.status), [Stage.Approved, Stage.Locked, Stage.Locked]);
      assert.equal(await management.read.totalCommitted(), TEN);
      assert.equal(await management.read.grantIdByApplication([2n]), 1n);
    });

    it("(10) only an authorized grant manager can approve grants", async () => {
      const { management, outsider, applicants, evaluators } = await networkHelpers.loadFixture(finalizedFixture);
      for (const caller of [outsider, applicants[1], evaluators[0]]) {
        await viem.assertions.revertWithCustomError(
          management.write.approveGrant([2n, TEN, STAGES], { account: caller.account }),
          management,
          "AccessControlUnauthorizedAccount",
        );
      }
    });

    it("rejects grants for non-winners, duplicates, over-budget amounts and bad stage splits", async () => {
      const { management } = await networkHelpers.loadFixture(finalizedFixture);
      await viem.assertions.revertWith(
        management.write.approveGrant([3n, parseEther("7"), STAGES]),
        "Application is not a selected winner",
      );
      await viem.assertions.revertWith(
        management.write.approveGrant([2n, parseEther("11"), STAGES]),
        "Amount must be within requested budget",
      );
      await viem.assertions.revertWith(
        management.write.approveGrant([2n, TEN, [5000, 3000, 3000]]),
        "Stage shares must sum to 100%",
      );
      await management.write.approveGrant([2n, TEN, STAGES]);
      await viem.assertions.revertWith(management.write.approveGrant([2n, TEN, STAGES]), "Grant already approved");
    });

    it("refuses to approve grants the treasury cannot cover", async () => {
      const { management, admin } = await networkHelpers.loadFixture(finalizedFixture);
      // treasury holds 30 ETH; withdraw 15 -> 15 left, enough for one grant only
      await management.write.withdrawUncommitted([admin.account.address, parseEther("15")]);
      await management.write.approveGrant([2n, TEN, STAGES]);
      await viem.assertions.revertWith(
        management.write.approveGrant([4n, TEN, STAGES]),
        "Insufficient treasury balance",
      );
    });

    it("cannot withdraw funds committed to grants", async () => {
      const { management, admin } = await networkHelpers.loadFixture(grantsApprovedFixture);
      // 30 funded, 20 committed => 10 available
      assert.equal(await management.read.availableBalance(), TEN);
      await viem.assertions.revertWith(
        management.write.withdrawUncommitted([admin.account.address, parseEther("10.1")]),
        "Amount exceeds uncommitted funds",
      );
    });
  });

  // ----------------------------------------------------------------------------
  describe("Staged disbursement", () => {
    it("(11) disbursements follow the predefined stages and reports", async () => {
      const { management, applicants } = await networkHelpers.loadFixture(grantsApprovedFixture);
      const grantee = applicants[1];
      const addr = grantee.account.address;

      // Stage 1: 40% right after approval
      await viem.assertions.balancesHaveChanged(management.write.releaseStage([1n, 0n]), [
        { address: addr, amount: parseEther("4") },
      ]);

      // Stage 2 cannot be released before a progress report is approved
      await viem.assertions.revertWith(management.write.releaseStage([1n, 1n]), "Stage not approved");
      await viem.assertions.revertWith(management.write.approveReport([1n, 1n]), "No report to approve");

      await management.write.submitReport([1n, "offchain://progress", docHash("progress")], { account: grantee.account });
      await management.write.approveReport([1n, 1n]);
      await viem.assertions.balancesHaveChanged(management.write.releaseStage([1n, 1n]), [
        { address: addr, amount: parseEther("3") },
      ]);

      // Stage 3 after the final report
      await management.write.submitReport([1n, "offchain://final", docHash("final")], { account: grantee.account });
      await management.write.approveReport([1n, 2n]);
      await viem.assertions.emit(management.write.releaseStage([1n, 2n]), management, "GrantCompleted");

      const g = await management.read.getGrant([1n]);
      assert.equal(g.released, TEN);
      assert.equal(g.status, GrantStatus.Completed);
      assert.equal(await management.read.remainingAmount([1n]), 0n);
      const stages = await management.read.getStages([1n]);
      assert.ok(stages.every((s) => s.status === Stage.Released && s.releasedAt > 0n));
      assert.equal(await management.read.totalCommitted(), TEN); // grant #2 still committed
    });

    it("stages must be released in order", async () => {
      const { management } = await networkHelpers.loadFixture(grantsApprovedFixture);
      await viem.assertions.revertWith(management.write.releaseStage([1n, 2n]), "Stages must be released in order");
    });

    it("(12) duplicate disbursements are prevented", async () => {
      const { management } = await networkHelpers.loadFixture(grantsApprovedFixture);
      await management.write.releaseStage([1n, 0n]);
      await viem.assertions.revertWith(management.write.releaseStage([1n, 0n]), "Stages must be released in order");
      const g = await management.read.getGrant([1n]);
      assert.equal(g.released, parseEther("4"));
    });

    it("(13) payments cannot exceed the approved grant amount", async () => {
      const { management, applicants } = await networkHelpers.loadFixture(grantsApprovedFixture);
      const grantee = applicants[1];
      await management.write.releaseStage([1n, 0n]);
      for (const stage of [1n, 2n]) {
        await management.write.submitReport([1n, "offchain://r", docHash(`r${stage}`)], { account: grantee.account });
        await management.write.approveReport([1n, stage]);
        await management.write.releaseStage([1n, stage]);
      }
      // Grant is completed: any further release attempt fails, total paid == approved amount
      await viem.assertions.revertWith(management.write.releaseStage([1n, 3n]), "Grant not active");
      await viem.assertions.revertWith(
        management.write.submitReport([1n, "offchain://extra", docHash("extra")], { account: grantee.account }),
        "Grant not active",
      );
      assert.equal((await management.read.getGrant([1n])).released, TEN);
      assert.equal(await management.read.totalReleased(), TEN);
    });

    it("(14) unauthorized users cannot release funds or approve reports", async () => {
      const { management, applicants, outsider, evaluators } = await networkHelpers.loadFixture(grantsApprovedFixture);
      for (const caller of [outsider, applicants[1], evaluators[0]]) {
        await viem.assertions.revertWithCustomError(
          management.write.releaseStage([1n, 0n], { account: caller.account }),
          management,
          "AccessControlUnauthorizedAccount",
        );
      }
      await management.write.releaseStage([1n, 0n]);
      await management.write.submitReport([1n, "offchain://p", docHash("p")], { account: applicants[1].account });
      await viem.assertions.revertWithCustomError(
        management.write.approveReport([1n, 1n], { account: applicants[1].account }),
        management,
        "AccessControlUnauthorizedAccount",
      );
    });

    it("only the grantee can submit reports, and rejected reports must be resubmitted", async () => {
      const { management, applicants } = await networkHelpers.loadFixture(grantsApprovedFixture);
      await management.write.releaseStage([1n, 0n]);
      await viem.assertions.revertWith(
        management.write.submitReport([1n, "offchain://p", docHash("p")], { account: applicants[0].account }),
        "Only the grantee can submit reports",
      );
      await management.write.submitReport([1n, "offchain://p", docHash("p")], { account: applicants[1].account });
      await viem.assertions.emit(
        management.write.rejectReport([1n, 1n, "Missing financial annex"]),
        management,
        "ReportRejected",
      );
      await viem.assertions.revertWith(management.write.releaseStage([1n, 1n]), "Stage not approved");
      const s = (await management.read.getStages([1n]))[1];
      assert.equal(s.status, Stage.AwaitingReport);
      assert.equal(s.rejectionReason, "Missing financial annex");
    });

    it("separation of duties: a grant manager without the treasurer role cannot pay", async () => {
      const { management, admin, outsider } = await networkHelpers.loadFixture(grantsApprovedFixture);
      const MANAGER = await management.read.GRANT_MANAGER_ROLE();
      await management.write.grantRole([MANAGER, outsider.account.address], { account: admin.account });
      await viem.assertions.revertWithCustomError(
        management.write.releaseStage([1n, 0n], { account: outsider.account }),
        management,
        "AccessControlUnauthorizedAccount",
      );
    });
  });
});
