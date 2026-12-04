import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface DocumentStore {
  save(content: Buffer): Promise<string>;
  read(id: string): Promise<Buffer | null>;
}

/**
 * Stores each document under the sha256 of its exact bytes. The same hash is recorded
 * on-chain, so anyone can check that a document was not changed after submission.
 */
export function createFileStore(directory: string): DocumentStore {
  const fileFor = (id: string) => path.join(directory, `${id}.json`);
  return {
    async save(content) {
      const id = createHash("sha256").update(content).digest("hex");
      await mkdir(directory, { recursive: true });
      await writeFile(fileFor(id), content);
      return id;
    },
    async read(id) {
      try {
        return await readFile(fileFor(id));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
  };
}
