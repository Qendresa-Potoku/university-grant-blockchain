import express, { type ErrorRequestHandler } from "express";
import type { DocumentStore } from "./documents.js";

export const MAX_DOCUMENT_BYTES = 200_000;

const DOCUMENT_ID = /^(?:0x)?([0-9a-f]{64})$/;

function isJson(content: Buffer) {
  try {
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content));
    return true;
  } catch {
    return false;
  }
}

export function createApp(documents: DocumentStore) {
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
