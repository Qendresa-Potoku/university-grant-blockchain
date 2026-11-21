/**
 * Client for the local content-addressed document store (see vite.config.ts).
 * Every document fetched is re-hashed in the browser and compared with the
 * sha256 hash recorded on-chain.
 */

export interface VerifiedDocument<T = any> {
  data: T | null;
  verified: boolean;
  computedHash?: string;
  error?: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return "0x" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function serialize(doc: unknown) {
  return JSON.stringify(doc, null, 2);
}

const cache = new Map<string, VerifiedDocument>();

export async function fetchDocument<T = any>(uri: string, expectedHash: string): Promise<VerifiedDocument<T>> {
  const key = `${uri}|${expectedHash}`;
  if (cache.has(key)) return cache.get(key)!;
  const hex = uri.replace(/^offchain:\/\//, "");
  if (!/^[0-9a-f]{64}$/.test(hex)) return { data: null, verified: false, error: "Unsupported document URI" };
  try {
    const res = await fetch(`/api/documents/${hex}`);
    if (!res.ok) return { data: null, verified: false, error: `Off-chain store returned ${res.status}` };
    const text = await res.text();
    const computedHash = await sha256Hex(text);
    const result: VerifiedDocument<T> = {
      data: JSON.parse(text),
      verified: computedHash.toLowerCase() === expectedHash.toLowerCase(),
      computedHash,
    };
    cache.set(key, result);
    return result;
  } catch (e: any) {
    return { data: null, verified: false, error: e?.message ?? "Off-chain store unreachable" };
  }
}

export async function uploadDocument(doc: unknown): Promise<{ uri: string; hash: `0x${string}` }> {
  const body = serialize(doc);
  const res = await fetch("/api/documents", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  if (!res.ok) throw new Error(`Off-chain upload failed (${res.status})`);
  const out = await res.json();
  // Never trust the storage server blindly: recompute the hash locally.
  const local = await sha256Hex(body);
  if (local !== out.hash) throw new Error("Off-chain store returned a mismatching hash");
  return out;
}
