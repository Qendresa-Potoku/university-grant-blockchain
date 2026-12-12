import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getAddress, parseEther } from "viem";
import {
  DAY,
  deployedFixture,
  docHash,
  evaluatedFixture,
  finalizedFixture,
  networkHelpers,
  submittedFixture,
  viem,
  weights,
} from "./fixtures.js";
import {
  DEMO_APPLICATIONS,
  EXPECTED_FINAL_SCORES,
  EXPECTED_RANKING,
  EXPECTED_WINNERS,
} from "../scripts/demo-data.js";

const Status = { Submitted: 0, UnderReview: 1, Evaluated: 2, Selected: 3, NotSelected: 4, Ineligible: 5 };
const Conflict = { Undeclared: 0, NoConflict: 1, Conflict: 2 };
const Phase = { Open: 0, Evaluation: 1, Finalized: 2 };

const GOOD_SCORES: [number, number, number, number] = [8, 8, 8, 8];

describe("GrantApplicationRegistry", () => {
  // ----------------------------------------------------------------------------
  describe("Grant calls & roles", () => {
    it("grants admin and manager roles to the deployer-designated admin", async () => {
      const { registry, admin } = await networkHelpers.loadFixture(deployedFixture);
      assert.ok(await registry.read.hasRole([await registry.read.DEFAULT_ADMIN_ROLE(), admin.account.address]));
      assert.ok(await registry.read.hasRole([await registry.read.GRANT_MANAGER_ROLE(), admin.account.address]));
    });

    it("stores the grant call configuration", async () => {
      const { registry, deadline } = await networkHelpers.loadFixture(deployedFixture);
      const call = await registry.read.getGrantCall([1n]);
      assert.equal(call.deadline, deadline);
      assert.equal(call.maxWinners, 2);
      assert.equal(call.minEvaluations, 2);
      assert.deepEqual([...call.weights], weights);
      assert.equal(call.phase, Phase.Open);
    });

    it("rejects grant calls from non-managers", async () => {
      const { registry, outsider, deadline } = await networkHelpers.loadFixture(deployedFixture);
      await viem.assertions.revertWithCustomError(
        registry.write.createGrantCall(["X", "u", docHash("x"), deadline, 1n, 1, 1, weights], {
          account: outsider.account,
        }),
        registry,
        "AccessControlUnauthorizedAccount",
      );
    });

    it("rejects invalid call parameters", async () => {
      const { registry, deadline } = await networkHelpers.loadFixture(deployedFixture);
      const now = BigInt(await networkHelpers.time.latest());
      await viem.assertions.revertWith(
        registry.write.createGrantCall(["X", "u", docHash("x"), now - 1n, 1n, 1, 1, weights]),
        "Deadline must be in the future",
      );
      await viem.assertions.revertWith(
        registry.write.createGrantCall(["X", "u", docHash("x"), deadline, 1n, 1, 1, [30, 30, 30, 30]]),
        "Weights must sum to 100",
      );
      await viem.assertions.revertWith(
        registry.write.createGrantCall(["X", "u", docHash("x"), deadline, 1n, 0, 1, weights]),
        "At least one winner",
      );
      await viem.assertions.revertWith(
        registry.write.createGrantCall(["", "u", docHash("x"), deadline, 1n, 1, 1, weights]),
        "Invalid title",
      );
    });

    it("cannot close submissions before the deadline", async () => {
      const { registry } = await networkHelpers.loadFixture(deployedFixture);
      await viem.assertions.revertWith(registry.write.closeSubmissions([1n]), "Deadline not reached");
    });

    it("lists registered evaluators", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(deployedFixture);
      const [list, active] = await registry.read.getEvaluators();
      assert.deepEqual(list, evaluators.map((e) => getAddress(e.account.address)));
      assert.deepEqual([...active], [true, true, true]);
    });
  });

  // ----------------------------------------------------------------------------
  describe("Application submission", () => {
    it("(1) an applicant successfully submits an application", async () => {
      const { registry, applicants } = await networkHelpers.loadFixture(deployedFixture);
      const app = DEMO_APPLICATIONS[0];
      await viem.assertions.emitWithArgs(
        registry.write.submitApplication(
          [1n, app.title, "offchain://a", docHash(app.document), parseEther(app.requestedEth)],
          { account: applicants[0].account },
        ),
        registry,
        "ApplicationSubmitted",
        [1n, 1n, getAddress(applicants[0].account.address), app.title, parseEther(app.requestedEth), docHash(app.document)],
      );
      const stored = await registry.read.getApplication([1n]);
      assert.equal(stored.applicant, getAddress(applicants[0].account.address));
      assert.equal(stored.status, Status.Submitted);
      assert.equal(stored.documentHash, docHash(app.document));
      assert.ok(await registry.read.hasApplied([1n, applicants[0].account.address]));
    });

    it("rejects duplicate applications, late applications and over-budget requests", async () => {
      const { registry, applicants, deadline } = await networkHelpers.loadFixture(deployedFixture);
      const acc = { account: applicants[0].account };
      await viem.assertions.revertWith(
        registry.write.submitApplication([1n, "T", "u", docHash("a"), parseEther("11")], acc),
        "Requested amount exceeds call limit",
      );
      await registry.write.submitApplication([1n, "T", "u", docHash("a"), parseEther("5")], acc);
      await viem.assertions.revertWith(
        registry.write.submitApplication([1n, "T", "u", docHash("a"), parseEther("5")], acc),
        "Already applied to this call",
      );
      await networkHelpers.time.increaseTo(deadline);
      await viem.assertions.revertWith(
        registry.write.submitApplication([1n, "T", "u", docHash("a"), parseEther("5")], {
          account: applicants[1].account,
        }),
        "Application deadline has passed",
      );
    });

    it("rejects applications from evaluators and missing document references", async () => {
      const { registry, evaluators, applicants } = await networkHelpers.loadFixture(deployedFixture);
      await viem.assertions.revertWith(
        registry.write.submitApplication([1n, "T", "u", docHash("a"), 1n], { account: evaluators[0].account }),
        "Evaluators cannot apply",
      );
      await viem.assertions.revertWith(
        registry.write.submitApplication([1n, "T", "", docHash("a"), 1n], { account: applicants[0].account }),
        "Document reference required",
      );
    });
  });

  // ----------------------------------------------------------------------------
  describe("Assignment & evaluation", () => {
    it("(2) an unauthorized user (no evaluator role) cannot submit an evaluation", async () => {
      const { registry, outsider } = await networkHelpers.loadFixture(submittedFixture);
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account: outsider.account }),
        "Caller is not an evaluator",
      );
    });

    it("(3) an assigned evaluator can evaluate an application", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[0].account;
      await registry.write.declareNoConflict([1n], { account });
      await viem.assertions.emitWithArgs(
        registry.write.submitEvaluation([1n, [7, 8, 7, 7], "Solid proposal"], { account }),
        registry,
        "EvaluationSubmitted",
        [1n, getAddress(account.address), [7, 8, 7, 7], 725n],
      );
      const ev = await registry.read.getEvaluation([1n, account.address]);
      assert.equal(ev.submitted, true);
      assert.equal(ev.weightedScore, 725n);
      assert.equal(ev.feedback, "Solid proposal");
      assert.equal((await registry.read.getApplication([1n])).evaluationCount, 1);
    });

    it("(4) an unassigned evaluator cannot evaluate an application", async () => {
      const { registry, admin, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      // register a 4th evaluator who is not assigned to application 1
      const [, , , , , , , , , , fourth] = await viem.getWalletClients();
      await registry.write.registerEvaluator([fourth.account.address], { account: admin.account });
      await viem.assertions.revertWith(
        registry.write.declareNoConflict([1n], { account: fourth.account }),
        "Not assigned to this application",
      );
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account: fourth.account }),
        "Not assigned to this application",
      );
      // sanity: evaluators[0] is assigned
      assert.ok(await registry.read.isAssigned([1n, evaluators[0].account.address]));
    });

    it("requires an explicit no-conflict attestation before scoring", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account: evaluators[0].account }),
        "Declare no conflict first",
      );
    });

    it("rejects scores outside 1..10 and empty feedback", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[0].account;
      await registry.write.declareNoConflict([1n], { account });
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, [11, 8, 8, 8], "fb"], { account }),
        "Score out of range",
      );
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, [0, 8, 8, 8], "fb"], { account }),
        "Score out of range",
      );
      await viem.assertions.revertWith(registry.write.submitEvaluation([1n, GOOD_SCORES, ""], { account }), "Invalid feedback");
    });

    it("does not allow evaluation while the call is still open", async () => {
      const { registry, evaluators, applicants } = await networkHelpers.loadFixture(deployedFixture);
      await registry.write.submitApplication([1n, "T", "u", docHash("a"), 1n], { account: applicants[0].account });
      await registry.write.assignEvaluator([1n, evaluators[0].account.address]);
      await registry.write.declareNoConflict([1n], { account: evaluators[0].account });
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account: evaluators[0].account }),
        "Call is not in evaluation phase",
      );
    });

    it("an evaluator can never evaluate their own application", async () => {
      const { registry, applicants, deadline } = await networkHelpers.loadFixture(deployedFixture);
      const [both, other] = applicants;
      for (const applicant of [both, other]) {
        await registry.write.submitApplication([1n, "T", "u", docHash("a"), 1n], { account: applicant.account });
      }
      // The applicant joins the committee after applying, so this is not stopped at submission.
      await registry.write.registerEvaluator([both.account.address]);

      await viem.assertions.revertWith(
        registry.write.assignEvaluator([1n, both.account.address]),
        "Applicant cannot evaluate own application",
      );
      await registry.write.assignEvaluator([2n, both.account.address]);

      await networkHelpers.time.increaseTo(deadline);
      await registry.write.closeSubmissions([1n]);
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, GOOD_SCORES, "My own project"], { account: both.account }),
        "Not assigned to this application",
      );
      assert.equal((await registry.read.getApplication([1n])).evaluationCount, 0);
    });

    it("only registered evaluators can be assigned", async () => {
      const { registry, applicants, outsider } = await networkHelpers.loadFixture(deployedFixture);
      await registry.write.submitApplication([1n, "T", "u", docHash("a"), 1n], { account: applicants[0].account });
      await viem.assertions.revertWith(
        registry.write.assignEvaluator([1n, outsider.account.address]),
        "Not a registered evaluator",
      );
    });

    it("(7) duplicate evaluations are prevented and evaluations are immutable", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[0].account;
      await registry.write.declareNoConflict([1n], { account });
      await registry.write.submitEvaluation([1n, GOOD_SCORES, "first"], { account });
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([1n, [10, 10, 10, 10], "second"], { account }),
        "Evaluation already submitted",
      );
      const ev = await registry.read.getEvaluation([1n, account.address]);
      assert.equal(ev.feedback, "first");
    });
  });

  // ----------------------------------------------------------------------------
  describe("Conflict of interest", () => {
    it("(5) an evaluator declares a conflict of interest", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[1].account;
      await viem.assertions.emitWithArgs(
        registry.write.declareConflict([3n, 1, "Member of the research team"], { account }),
        registry,
        "ConflictDeclared",
        [3n, getAddress(account.address), 1, "Member of the research team"],
      );
      const c = await registry.read.getConflict([3n, account.address]);
      assert.equal(c.status, Conflict.Conflict);
      assert.equal(c.reason, 1);
      assert.equal((await registry.read.getApplication([3n])).conflictCount, 1);
    });

    it("(6) an evaluator with a conflict cannot submit a score (no bypass)", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[1].account;
      await registry.write.declareConflict([3n, 4, "Financial interest"], { account });
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([3n, GOOD_SCORES, "fb"], { account }),
        "Conflict of interest declared",
      );
      // the declaration is irreversible: cannot switch back to "no conflict"
      await viem.assertions.revertWith(registry.write.declareNoConflict([3n], { account }), "Already declared");
      // the admin cannot remove the conflicted evaluator to erase the record
      await viem.assertions.revertWith(
        registry.write.unassignEvaluator([3n, account.address, "x"]),
        "Conflict record must stay",
      );
    });

    it("cannot declare a conflict after having scored", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      const account = evaluators[0].account;
      await registry.write.declareNoConflict([1n], { account });
      await registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account });
      await viem.assertions.revertWith(
        registry.write.declareConflict([1n, 2, "late"], { account }),
        "Evaluation already submitted",
      );
    });

    it("excludes conflicted evaluators from the score and still lets others evaluate", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(evaluatedFixture);
      const app3 = await registry.read.getApplication([3n]);
      assert.equal(app3.assignedCount, 3);
      assert.equal(app3.conflictCount, 1);
      assert.equal(app3.evaluationCount, 2);
      assert.equal(app3.status, Status.Evaluated);
      const ev = await registry.read.getEvaluation([3n, evaluators[1].account.address]);
      assert.equal(ev.submitted, false);
      assert.equal(await registry.read.finalScore([3n]), 75500n);
    });

    it("an application lacking enough eligible evaluations is not ready until a replacement is assigned", async () => {
      const { registry, admin, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      // two of three evaluators conflicted on application 1 -> only 1 eligible, minimum is 2
      await registry.write.declareConflict([1n, 2, "relation"], { account: evaluators[0].account });
      await registry.write.declareConflict([1n, 3, "relation"], { account: evaluators[1].account });
      await registry.write.declareNoConflict([1n], { account: evaluators[2].account });
      await registry.write.submitEvaluation([1n, GOOD_SCORES, "fb"], { account: evaluators[2].account });
      assert.equal(await registry.read.isReadyForSelection([1n]), false);
      assert.equal((await registry.read.getApplication([1n])).status, Status.UnderReview);

      const [, , , , , , , , , , replacement] = await viem.getWalletClients();
      await registry.write.registerEvaluator([replacement.account.address], { account: admin.account });
      await registry.write.assignEvaluator([1n, replacement.account.address]);
      await registry.write.declareNoConflict([1n], { account: replacement.account });
      await registry.write.submitEvaluation([1n, [6, 6, 6, 6], "fb"], { account: replacement.account });
      assert.equal(await registry.read.isReadyForSelection([1n]), true);
    });
  });

  // ----------------------------------------------------------------------------
  describe("Scoring, ranking and winners", () => {
    it("(8) final scores are calculated correctly from weighted criteria", async () => {
      const { registry } = await networkHelpers.loadFixture(evaluatedFixture);
      for (const [id, expected] of Object.entries(EXPECTED_FINAL_SCORES)) {
        assert.equal(await registry.read.finalScore([BigInt(id)]), expected, `application ${id}`);
      }
    });

    it("cannot finalize while evaluations are pending", async () => {
      const { registry } = await networkHelpers.loadFixture(submittedFixture);
      await viem.assertions.revertWith(registry.write.finalizeSelection([1n]), "Not all applications are ready");
    });

    it("ranks all five applications and selects exactly the top two", async () => {
      const { registry } = await networkHelpers.loadFixture(finalizedFixture);
      assert.deepEqual([...(await registry.read.getRanking([1n]))], EXPECTED_RANKING);
      for (const id of EXPECTED_RANKING) {
        const a = await registry.read.getApplication([id]);
        const winner = EXPECTED_WINNERS.includes(id);
        assert.equal(a.status, winner ? Status.Selected : Status.NotSelected);
        assert.equal(await registry.read.isWinner([id]), winner);
      }
      assert.equal((await registry.read.getGrantCall([1n])).phase, Phase.Finalized);
    });

    it("(9) only eligible applications can become winners", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(submittedFixture);
      // application 2 (would be the best) is marked ineligible during screening
      await registry.write.markIneligible([2n, "Budget documents incomplete"]);
      // evaluations on an ineligible application are rejected
      await registry.write.declareNoConflict([2n], { account: evaluators[0].account });
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([2n, GOOD_SCORES, "fb"], { account: evaluators[0].account }),
        "Application not under review",
      );
      // evaluate everything else with descending scores
      const scoreFor: Record<string, [number, number, number, number]> = {
        "1": [9, 9, 9, 9],
        "3": [8, 8, 8, 8],
        "4": [7, 7, 7, 7],
        "5": [6, 6, 6, 6],
      };
      for (const id of [1n, 3n, 4n, 5n]) {
        for (const e of evaluators) {
          await registry.write.declareNoConflict([id], { account: e.account });
          await registry.write.submitEvaluation([id, scoreFor[id.toString()], "fb"], { account: e.account });
        }
      }
      await registry.write.finalizeSelection([1n]);
      assert.equal(await registry.read.isWinner([2n]), false);
      assert.equal((await registry.read.getApplication([2n])).status, Status.Ineligible);
      assert.deepEqual([...(await registry.read.getRanking([1n]))], [1n, 3n, 4n, 5n]);
      assert.ok(await registry.read.isWinner([1n]));
      assert.ok(await registry.read.isWinner([3n]));
    });

    it("cannot mark an application ineligible after evaluation started", async () => {
      const { registry } = await networkHelpers.loadFixture(evaluatedFixture);
      await viem.assertions.revertWith(registry.write.markIneligible([1n, "late"]), "Evaluation already started");
    });

    it("voiding an evaluation is admin-only, recorded, and removes the score", async () => {
      const { registry, admin, evaluators, outsider } = await networkHelpers.loadFixture(evaluatedFixture);
      const ev0 = evaluators[0].account.address;
      await viem.assertions.revertWithCustomError(
        registry.write.voidEvaluation([5n, ev0, "x"], { account: outsider.account }),
        registry,
        "AccessControlUnauthorizedAccount",
      );
      await viem.assertions.emit(
        registry.write.voidEvaluation([5n, ev0, "Undisclosed conflict discovered"], { account: admin.account }),
        registry,
        "EvaluationVoided",
      );
      // average of remaining evaluations: (625 + 550) / 2 = 587.5 -> 58750
      assert.equal(await registry.read.finalScore([5n]), 58750n);
      // the voided evaluator cannot re-score
      await viem.assertions.revertWith(
        registry.write.submitEvaluation([5n, [10, 10, 10, 10], "again"], { account: evaluators[0].account }),
        "Evaluation already submitted",
      );
    });

    it("finalization cannot be repeated and the ranking is immutable afterwards", async () => {
      const { registry, evaluators } = await networkHelpers.loadFixture(finalizedFixture);
      await viem.assertions.revertWith(registry.write.finalizeSelection([1n]), "Call is not in evaluation phase");
      await viem.assertions.revertWith(
        registry.write.assignEvaluator([1n, evaluators[0].account.address]),
        "Call finalized",
      );
    });

    it("requires the published deadline before evaluations can start (time-travel check)", async () => {
      const { registry, deadline } = await networkHelpers.loadFixture(deployedFixture);
      await networkHelpers.time.increaseTo(deadline - DAY);
      await viem.assertions.revertWith(registry.write.closeSubmissions([1n]), "Deadline not reached");
      await networkHelpers.time.increaseTo(deadline);
      await registry.write.closeSubmissions([1n]);
      assert.equal((await registry.read.getGrantCall([1n])).phase, Phase.Evaluation);
    });
  });
});
