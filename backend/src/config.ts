import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const HOST = process.env.HOST ?? "127.0.0.1";
export const PORT = Number(process.env.PORT ?? 4000);
export const STORAGE_DIR = path.resolve(root, process.env.STORAGE_DIR ?? "../offchain-storage");
export const DEPLOYMENT_FILE = path.resolve(root, process.env.DEPLOYMENT_FILE ?? "../frontend/src/config/deployment.json");
/** Overrides the RPC URL from the deployment file. */
export const RPC_URL = process.env.RPC_URL;
