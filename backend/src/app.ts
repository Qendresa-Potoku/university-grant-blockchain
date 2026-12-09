import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { summarize } from "./dashboard.js";
import type { DocumentStore } from "./documents.js";
import type { EventIndexer } from "./indexer.js";

export const MAX_DOCUMENT_BYTES = 200_000;
export const MAX_EVENTS_PER_PAGE = 500;

const DOCUMENT_ID = /^(?:0x)?([0-9a-f]{64})$/;

function isJson(content: Buffer) {
  try {
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content));
    return true;
  } catch {
    return false;
  }
}

/** Reads an optional whole number from the query string; undefined means it is invalid. */
function wholeNumber(value: unknown, fallback: number, max: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number <= max ? number : undefined;
}

const isId = (value: unknown): value is string | undefined =>
  value === undefined || (typeof value === "string" && /^[1-9]\d{0,77}$/.test(value));

export function createApp(documents: DocumentStore, indexer: EventIndexer) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // The raw bytes are kept, because re-serialising the JSON would change its hash.
  app.post("/api/documents", express.raw({ type: "application/json", limit: MAX_DOCUMENT_BYTES }), async (req, res, next) => {
    try {
      if (!req.is("application/json")) {
        res.status(415).json({ error: "content type must be application/json" });
        return;
      }
      if (!Buffer.isBuffer(req.body) || !isJson(req.body)) {
        res.status(400).json({ error: "document must be JSON" });
        return;
      }
      const id = await documents.save(req.body);
      res.status(201).json({ uri: `offchain://${id}`, hash: `0x${id}` });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/documents/:id", async (req, res, next) => {
    try {
      const id = DOCUMENT_ID.exec(req.params.id)?.[1];
      if (!id) {
        res.status(400).json({ error: "invalid document id" });
        return;
      }
      const content = await documents.read(id);
      if (!content) {
        res.status(404).json({ error: "document not found" });
        return;
      }
      res.type("application/json").send(content);
    } catch (error) {
      next(error);
    }
  });

  // Without this, an empty index would look like a chain with no activity.
  const requireIndex: RequestHandler = (_req, res, next) => {
    if (indexer.status.lastBlock === null) {
      res.status(503).json({ error: "blockchain events are not indexed yet" });
      return;
    }
    next();
  };

  app.get("/api/events", requireIndex, (req, res) => {
    const { contract, name, applicationId, grantId } = req.query;
    const limit = wholeNumber(req.query.limit, 50, MAX_EVENTS_PER_PAGE);
    const offset = wholeNumber(req.query.offset, 0, Number.MAX_SAFE_INTEGER);
    if (
      (contract !== undefined && contract !== "Registry" && contract !== "Management") ||
      (name !== undefined && typeof name !== "string") ||
      !isId(applicationId) ||
      !isId(grantId) ||
      !limit ||
      offset === undefined
    ) {
      res.status(400).json({ error: "invalid query" });
      return;
    }
    const events = indexer.find({ contract, name, applicationId, grantId });
    res.json({ total: events.length, events: events.slice(offset, offset + limit), index: indexer.status });
  });

  app.get("/api/dashboard", requireIndex, (_req, res) => {
    res.json({ ...summarize(indexer), index: indexer.status });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not found" });
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.type === "entity.too.large") {
      res.status(413).json({ error: "document too large" });
      return;
    }
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? "internal server error" : "bad request" });
  };
  app.use(handleError);

  return app;
}
