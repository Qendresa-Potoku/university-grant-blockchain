import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, beforeEach, describe, it } from "node:test";
import { createApp } from "../src/app.js";
import { EventIndexer, type ChainSource, type EventValue, type IndexedEvent } from "../src/indexer.js";

const noDocuments = { save: async () => "", read: async () => null };

function event(blockNumber: number, name: string, args: Record<string, EventValue>, logIndex = 0): IndexedEvent {
  const contract = /Grant(?!Call)|Stage|Report|Treasury/.test(name) ? "Management" : "Registry";
  return { contract, name, args, blockNumber, logIndex, txHash: `0x${blockNumber}`, timestamp: 1_000 + blockNumber };
}

/** A chain whose blocks, identity and availability the tests can change. */
class FakeChain {
  id = "deployment-1";
  fork = "a";
  latest = 12;
  offline = false;
  queries: [number, number][] = [];
  events = [
    event(5, "GrantCallCreated", { callId: "1" }),
    event(6, "ApplicationSubmitted", { applicationId: "1" }),
    event(6, "ApplicationSubmitted", { applicationId: "2" }, 1),
    event(7, "ConflictDeclared", { applicationId: "2" }),
    event(8, "EvaluationSubmitted", { applicationId: "1" }),
    event(8, "EvaluationSubmitted", { applicationId: "2" }, 1),
    event(9, "EvaluationVoided", { applicationId: "2" }),
    event(10, "ApplicationRanked", { applicationId: "1", selected: true }),
    event(10, "ApplicationRanked", { applicationId: "2", selected: false }, 1),
    event(11, "GrantApproved", { grantId: "1", applicationId: "1", amount: "10000000000000000000" }),
    event(12, "StageReleased", { grantId: "1", amount: "4000000000000000000" }),
  ];

  source = async (): Promise<ChainSource> => {
    if (this.offline) throw new Error("connect ECONNREFUSED https://rpc.example/secret-key");
    return {
      id: this.id,
      startBlock: 5,
      latestBlock: async () => this.latest,
      block: async (number) => ({ number, hash: `${this.fork}${number}` }),
      events: async (from, to) => {
        this.queries.push([from, to]);
        return this.events.filter((item) => item.blockNumber >= from && item.blockNumber <= to).reverse();
      },
    };
  };
}

describe("event indexer", () => {
  let chain: FakeChain;
  let indexer: EventIndexer;

  beforeEach(() => {
    chain = new FakeChain();
    indexer = new EventIndexer(chain.source, 3);
  });

  it("reads the chain in ranges without gaps and returns the newest event first", async () => {
    await indexer.sync();
    assert.deepEqual(chain.queries, [[5, 7], [8, 10], [11, 12]]);
    assert.deepEqual(indexer.find(), [...chain.events].reverse());
  });

  it("only reads new blocks on later syncs", async () => {
    await indexer.sync();
    chain.queries = [];
    await indexer.sync();
    assert.deepEqual(chain.queries, []);

    chain.latest = 13;
    chain.events.push(event(13, "GrantCompleted", { grantId: "1" }));
    await indexer.sync();
    assert.deepEqual(chain.queries, [[13, 13]]);
    assert.equal(indexer.status.events, 12);
  });

  it("starts over when blocks are replaced, the chain is shorter, or the contracts are redeployed", async () => {
    const changes: (() => void)[] = [
      () => (chain.fork = "b"),
      () => (chain.latest = 8),
      () => (chain.id = "deployment-2"),
    ];
    for (const change of changes) {
      await indexer.sync();
      change();
      chain.events = chain.events.filter((item) => item.blockNumber <= chain.latest);
      await indexer.sync();
      assert.equal(indexer.status.events, chain.events.length);
      assert.equal(indexer.status.lastBlock, chain.latest);
    }
  });

  it("does not duplicate events when a sync fails halfway", async () => {
    const working = chain.source;
    const failing = new EventIndexer(async () => {
      const source = await working();
      return { ...source, events: async (from, to) => (from === 8 && chain.queries.length === 1 ? Promise.reject(new Error()) : source.events(from, to)) };
    }, 3);
    await assert.rejects(failing.sync());
    chain.queries.push([0, 0]);
    await failing.sync();
    assert.equal(failing.status.events, 11);
  });

  describe("API", () => {
    const servers: Server[] = [];

    const get = async (path: string) => {
      const server = createApp(noDocuments, indexer).listen(0, "127.0.0.1");
      servers.push(server);
      await new Promise((resolve) => server.once("listening", resolve));
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`);
      return { status: response.status, body: await response.json() };
    };

    after(() => {
      for (const server of servers) {
        server.closeAllConnections();
        server.close();
      }
    });

    it("answers 503 until the first sync", async () => {
      assert.equal((await get("/events")).status, 503);
      assert.equal((await get("/dashboard")).status, 503);
    });

    it("filters and pages events", async () => {
      await indexer.sync();
      const names = async (query: string) => (await get(`/events?${query}`)).body.events.map((item: IndexedEvent) => item.name);
      assert.deepEqual(await names("grantId=1"), ["StageReleased", "GrantApproved"]);
      assert.deepEqual(await names("applicationId=2&name=ConflictDeclared"), ["ConflictDeclared"]);
      assert.deepEqual(await names("contract=Management&limit=1&offset=1"), ["GrantApproved"]);
      assert.equal((await get("/events?limit=2")).body.total, 11);
    });

    it("rejects invalid queries", async () => {
      await indexer.sync();
      for (const query of ["contract=Other", "applicationId=0", "grantId=x", "limit=0", "limit=501", "offset=-1", "name=a&name=b"]) {
        assert.equal((await get(`/events?${query}`)).status, 400, query);
      }
    });

    it("summarises the programme", async () => {
      await indexer.sync();
      assert.deepEqual((await get("/dashboard")).body, {
        grantCalls: 1,
        applications: 2,
        evaluations: 1,
        conflictsOfInterest: 1,
        winners: 1,
        grantsApproved: 1,
        grantsCompleted: 0,
        amountAwarded: "10000000000000000000",
        amountReleased: "4000000000000000000",
        index: { lastBlock: 12, events: 11, error: null },
      });
    });

    it("keeps serving known data when the node is unreachable, without leaking its URL", async (context) => {
      const log = context.mock.method(console, "error", () => {});
      await indexer.sync();
      chain.offline = true;
      indexer.start(5);
      await new Promise((resolve) => setTimeout(resolve, 40));
      indexer.stop();

      const { status, body } = await get("/events");
      assert.equal(status, 200);
      assert.equal(body.total, 11);
      assert.equal(body.index.error, "the blockchain could not be read");
      assert.equal(log.mock.callCount(), 1);
      assert.doesNotMatch(String(log.mock.calls[0].arguments[0]), /secret-key/);
    });
  });
});
