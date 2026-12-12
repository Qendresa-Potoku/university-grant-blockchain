import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Content-addressed off-chain document store used for the local demo.
 * Documents are stored as `<sha256>.json` in /offchain-storage at the repo root;
 * the Express API in /backend serves the same folder at /api/documents.
 * In production this would be IPFS or a university document repository:
 * only the URI and the sha256 hash are stored on-chain.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
export const STORE_DIR = path.resolve(here, "../../offchain-storage");

export function serialize(doc: unknown) {
  return JSON.stringify(doc, null, 2);
}

export function saveDocument(doc: unknown) {
  mkdirSync(STORE_DIR, { recursive: true });
  const body = serialize(doc);
  const hex = createHash("sha256").update(body, "utf8").digest("hex");
  writeFileSync(path.join(STORE_DIR, `${hex}.json`), body, "utf8");
  return { uri: `offchain://${hex}`, hash: `0x${hex}` as `0x${string}` };
}
