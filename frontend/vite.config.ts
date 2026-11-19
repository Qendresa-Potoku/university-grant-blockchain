import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Local content-addressed off-chain document store (stand-in for IPFS).
 *   POST /api/documents        body = JSON text  -> { uri, hash }
 *   GET  /api/documents/<hex>  -> the stored JSON text
 * The sha256 of the exact bytes is the document id; the same hash is stored
 * on-chain, so anyone can verify that the off-chain document was not altered.
 */
const STORE_DIR = path.resolve(__dirname, "../offchain-storage");
const MAX_BYTES = 200_000;

function offchainStore(): Plugin {
  return {
    name: "offchain-document-store",
    configureServer(server) {
      mkdirSync(STORE_DIR, { recursive: true });
      server.middlewares.use("/api/documents", (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(typeof body === "string" ? body : JSON.stringify(body));
        };

        if (req.method === "GET") {
          const hex = (req.url ?? "").replace(/^\//, "").replace(/^0x/, "");
          if (!/^[0-9a-f]{64}$/.test(hex)) return send(400, { error: "invalid document id" });
          const file = path.join(STORE_DIR, `${hex}.json`);
          if (!existsSync(file)) return send(404, { error: "document not found" });
          return send(200, readFileSync(file, "utf8"));
        }

        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          let size = 0;
          req.on("data", (c: Buffer) => {
            size += c.length;
            if (size <= MAX_BYTES) chunks.push(c);
          });
          req.on("end", () => {
            if (size > MAX_BYTES) return send(413, { error: "document too large" });
            const body = Buffer.concat(chunks).toString("utf8");
            try {
              JSON.parse(body);
            } catch {
              return send(400, { error: "document must be JSON" });
            }
            const hex = createHash("sha256").update(body, "utf8").digest("hex");
            writeFileSync(path.join(STORE_DIR, `${hex}.json`), body, "utf8");
            send(201, { uri: `offchain://${hex}`, hash: `0x${hex}` });
          });
          return;
        }
        send(405, { error: "method not allowed" });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), offchainStore()],
  server: { port: 5173 },
});
