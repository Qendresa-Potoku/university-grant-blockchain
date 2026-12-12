/** Client for the event index in /backend. Use the contracts, not this copy, to make decisions. */

interface IndexStatus {
  lastBlock: number;
  error: string | null;
}

export interface ProgrammeTotals {
  evaluations: number;
  conflictsOfInterest: number;
  grantsCompleted: number;
  /** Wei, as decimal strings. */
  amountAwarded: string;
  amountReleased: string;
  index: IndexStatus;
}

export interface IndexedEvent {
  name: string;
  /** Integers are decimal strings. */
  args: Record<string, unknown>;
  logIndex: number;
  txHash: string;
  timestamp: number;
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { signal });
  if (!response.ok) throw new Error(`Backend returned ${response.status}`);
  return response.json();
}

export async function fetchProgramme(signal: AbortSignal) {
  const [totals, recent] = await Promise.all([
    get<ProgrammeTotals>("/dashboard", signal),
    get<{ events: IndexedEvent[] }>("/events?limit=100", signal),
  ]);
  return { totals, events: recent.events };
}
