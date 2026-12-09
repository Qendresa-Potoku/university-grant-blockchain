import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { createApp, MAX_DOCUMENT_BYTES } from "../src/app.js";
import { createFileStore } from "../src/documents.js";
import { EventIndexer } from "../src/indexer.js";

describe("documents API", () => {
  let directory: string;
  let server: Server;
  let url: string;

  before(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "grant-documents-"));
    const indexer = new EventIndexer(() => Promise.reject(new Error("not used")));
    server = createApp(createFileStore(directory), indexer).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true });
  });

  const post = (body: string | Uint8Array, type = "application/json") =>
    fetch(`${url}/documents`, { method: "POST", headers: { "Content-Type": type }, body });

  it("reports that it is running", async () => {
    const response = await fetch(`${url}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  });

  it("returns the sha256 of a document and serves it back byte for byte", async () => {
    const body = JSON.stringify({ title: "Arkivi i gjuhës shqipe", description: "çështje" }, null, 2);
    const id = createHash("sha256").update(body).digest("hex");

    const created = await post(body);
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { uri: `offchain://${id}`, hash: `0x${id}` });

    for (const reference of [id, `0x${id}`]) {
      const response = await fetch(`${url}/documents/${reference}`);
      assert.equal(response.status, 200);
      assert.equal(await response.text(), body);
    }
  });

  it("gives a changed document a different hash", async () => {
    const original = await (await post('{"budget":8}')).json();
    const changed = await (await post('{"budget":9}')).json();
    assert.notEqual(original.hash, changed.hash);
  });

  it("rejects content that is not valid JSON, and stores nothing", async () => {
    const before = (await readdir(directory)).length;
    assert.equal((await post("not json")).status, 400);
    assert.equal((await post("")).status, 400);
    assert.equal((await post(new Uint8Array([0x22, 0xff, 0x22]))).status, 400);
    assert.equal((await post("{}", "text/plain")).status, 415);
    assert.equal((await readdir(directory)).length, before);
  });

  it("accepts a document at the size limit and rejects a larger one", async () => {
    const ofSize = (bytes: number) => JSON.stringify("a".repeat(bytes - 2));
    assert.equal((await post(ofSize(MAX_DOCUMENT_BYTES))).status, 201);
    assert.equal((await post(ofSize(MAX_DOCUMENT_BYTES + 1))).status, 413);
  });

  it("rejects invalid ids, including paths outside the store", async () => {
    for (const id of ["abc", "..%2F..%2Fpackage", "Z".repeat(64)]) {
      assert.equal((await fetch(`${url}/documents/${id}`)).status, 400);
    }
  });

  it("returns 404 for unknown documents and routes", async () => {
    assert.equal((await fetch(`${url}/documents/${"0".repeat(64)}`)).status, 404);
    assert.equal((await fetch(`${url}/unknown`)).status, 404);
  });
});
