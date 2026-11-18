import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import { parseEther } from "viem";

describe("GrantApplicationRegistry", function () {
  // Deploy a fresh contract for every test
  async function deployRegistry() {
    const { viem, provider } = await network.create();

    const [administrator, student] = await viem.getWalletClients();

    const registry = await viem.deployContract("GrantApplicationRegistry");

    const publicClient = await viem.getPublicClient();
    const block = await publicClient.getBlock();

    const futureDeadline = block.timestamp + 86400n;

    return {
      registry,
      administrator,
      student,
      publicClient,
      provider,
      futureDeadline,
      currentTimestamp: block.timestamp,
    };
  }

  // ========================================
  // PART 1: ADMINISTRATOR AND GRANT ROUNDS
  // ========================================

  // TEST 1
  it("should set the deployer as administrator", async function () {
    const { registry, administrator } = await deployRegistry();

    const owner = await registry.read.owner();

    assert.equal(
      owner.toLowerCase(),
      administrator.account.address.toLowerCase(),
    );
  });

  // TEST 2
  it("should allow the administrator to create a grant round", async function () {
    const { registry, futureDeadline } = await deployRegistry();

    await registry.write.createGrantRound([
      "University Research Grants 2027",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    const grant = await registry.read.getGrantRound([1n]);

    assert.equal(grant.title, "University Research Grants 2027");
    assert.equal(grant.deadline, futureDeadline);
    assert.equal(grant.budget, parseEther("10"));
    assert.equal(grant.maxWinners, 2n);
    assert.equal(grant.isOpen, true);
  });

  // TEST 3
  it("should reject grant creation by an unauthorized student", async function () {
    const { registry, student, futureDeadline } = await deployRegistry();

    await assert.rejects(
      registry.write.createGrantRound(
        ["Unauthorized Grant", futureDeadline, parseEther("10"), 2n],
        { account: student.account },
      ),
    );
  });

  // TEST 4
  it("should reject a grant with a past deadline", async function () {
    const { registry, currentTimestamp } = await deployRegistry();

    await assert.rejects(
      registry.write.createGrantRound([
        "Expired Grant",
        currentTimestamp - 86400n,
        parseEther("10"),
        2n,
      ]),
    );
  });

  // TEST 5
  it("should reject a grant with zero budget", async function () {
    const { registry, futureDeadline } = await deployRegistry();

    await assert.rejects(
      registry.write.createGrantRound([
        "Invalid Budget Grant",
        futureDeadline,
        0n,
        2n,
      ]),
    );
  });

  // TEST 6
  it("should reject a grant with zero winners", async function () {
    const { registry, futureDeadline } = await deployRegistry();

    await assert.rejects(
      registry.write.createGrantRound([
        "Invalid Winners Grant",
        futureDeadline,
        parseEther("10"),
        0n,
      ]),
    );
  });

  // TEST 7
  it("should reject a grant with an empty title", async function () {
    const { registry, futureDeadline } = await deployRegistry();

    await assert.rejects(
      registry.write.createGrantRound([
        "",
        futureDeadline,
        parseEther("10"),
        2n,
      ]),
    );
  });

  // TEST 8
  it("should reject a nonexistent grant ID", async function () {
    const { registry } = await deployRegistry();

    await assert.rejects(registry.read.getGrantRound([999n]));
  });

  // TEST 9
  it("should assign sequential IDs to multiple grant rounds", async function () {
    const { registry, futureDeadline } = await deployRegistry();

    for (let i = 1; i <= 3; i++) {
      await registry.write.createGrantRound([
        `University Grant ${i}`,
        futureDeadline,
        parseEther("10"),
        2n,
      ]);
    }

    const count = await registry.read.grantRoundCount();

    assert.equal(count, 3n);

    for (let i = 1; i <= 3; i++) {
      const grant = await registry.read.getGrantRound([BigInt(i)]);

      assert.equal(grant.title, `University Grant ${i}`);
    }
  });

  // TEST 10
  it("should emit a GrantRoundCreated event", async function () {
    const { registry, publicClient, futureDeadline } = await deployRegistry();

    const transactionHash = await registry.write.createGrantRound([
      "Event Test Grant",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    const receipt = await publicClient.waitForTransactionReceipt({
      hash: transactionHash,
    });

    assert.equal(receipt.status, "success");

    const events = await publicClient.getContractEvents({
      address: registry.address,
      abi: registry.abi,
      eventName: "GrantRoundCreated",
      fromBlock: receipt.blockNumber,
      toBlock: receipt.blockNumber,
    });

    assert.equal(events.length, 1);
    assert.equal(events[0].args.grantId, 1n);
    assert.equal(events[0].args.title, "Event Test Grant");
    assert.equal(events[0].args.deadline, futureDeadline);
    assert.equal(events[0].args.budget, parseEther("10"));
    assert.equal(events[0].args.maxWinners, 2n);
  });

  // ========================================
  // PART 2: STUDENT GRANT APPLICATIONS
  // ========================================

  // TEST 11
  it("should allow a student to apply for an open grant", async function () {
    const { registry, student, futureDeadline } = await deployRegistry();

    await registry.write.createGrantRound([
      "Research Grant 2027",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    await registry.write.submitApplication(
      [1n, "ipfs://student-document-123"],
      { account: student.account },
    );

    const application = await registry.read.getApplication([1n]);

    assert.equal(application.grantId, 1n);

    assert.equal(
      application.applicant.toLowerCase(),
      student.account.address.toLowerCase(),
    );

    assert.equal(application.documentCID, "ipfs://student-document-123");

    // 0 represents Submitted status
    assert.equal(application.status, 0);
  });

  // TEST 12
  it("should reject applications after the deadline", async function () {
    const { registry, student, provider, futureDeadline } =
      await deployRegistry();

    await registry.write.createGrantRound([
      "Research Grant",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    // Move the local blockchain time beyond the deadline
    await provider.request({
      method: "evm_setNextBlockTimestamp",
      params: [Number(futureDeadline + 1n)],
    });

    await provider.request({
      method: "evm_mine",
    });

    await assert.rejects(
      registry.write.submitApplication([1n, "ipfs://late-application"], {
        account: student.account,
      }),
    );
  });

  // TEST 13
  it("should reject duplicate applications to the same grant", async function () {
    const { registry, student, futureDeadline } = await deployRegistry();

    await registry.write.createGrantRound([
      "Research Grant",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    await registry.write.submitApplication([1n, "ipfs://first-application"], {
      account: student.account,
    });

    await assert.rejects(
      registry.write.submitApplication([1n, "ipfs://second-application"], {
        account: student.account,
      }),
    );
  });

  // TEST 14
  it("should reject applications to nonexistent grants", async function () {
    const { registry, student } = await deployRegistry();

    await assert.rejects(
      registry.write.submitApplication([999n, "ipfs://student-document"], {
        account: student.account,
      }),
    );
  });

  // TEST 15
  it("should reject applications with empty document references", async function () {
    const { registry, student, futureDeadline } = await deployRegistry();

    await registry.write.createGrantRound([
      "Research Grant",
      futureDeadline,
      parseEther("10"),
      2n,
    ]);

    await assert.rejects(
      registry.write.submitApplication([1n, ""], { account: student.account }),
    );
  });
});
