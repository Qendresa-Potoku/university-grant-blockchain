export type ContractName = "Registry" | "Management";
export type EventValue = string | boolean | EventValue[];

export interface IndexedEvent {
  contract: ContractName;
  name: string;
  /** Integers are decimal strings, because amounts in wei do not fit in a JSON number. */
  args: Record<string, EventValue>;
  blockNumber: number;
  logIndex: number;
  txHash: string;
  timestamp: number;
}

export interface BlockRef {
  number: number;
  hash: string;
}

/** The deployed contracts on one chain. */
export interface ChainSource {
  /** Changes when the contracts are redeployed. */
  id: string;
  startBlock: number;
  latestBlock(): Promise<number>;
  block(number: number): Promise<BlockRef | null>;
  events(fromBlock: number, toBlock: number): Promise<IndexedEvent[]>;
}

export interface EventFilter {
  contract?: ContractName;
  name?: string;
  applicationId?: string;
  grantId?: string;
}

/** Keeps a queryable in-memory copy of the contract events, updated block by block. */
export class EventIndexer {
  private events: IndexedEvent[] = [];
  private sourceId: string | null = null;
  private last: BlockRef | null = null;
  private error: string | null = null;
  private running = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly loadSource: () => Promise<ChainSource>,
    private readonly blocksPerQuery = 2_000,
  ) {}

  get status() {
    return { lastBlock: this.last?.number ?? null, events: this.events.length, error: this.error };
  }

  /** Newest first. */
  find(filter: EventFilter = {}) {
    return this.events
      .filter(
        (event) =>
          (!filter.contract || event.contract === filter.contract) &&
          (!filter.name || event.name === filter.name) &&
          (!filter.applicationId || event.args.applicationId === filter.applicationId) &&
          (!filter.grantId || event.args.grantId === filter.grantId),
      )
      .reverse();
  }

  async sync() {
    const source = await this.loadSource();
    if (source.id !== this.sourceId) {
      this.reset();
      this.sourceId = source.id;
    }

    const latest = await source.latestBlock();
    if (this.last) {
      // A different block hash means the chain was reorganised, or the local node restarted.
      const known = latest < this.last.number ? null : await source.block(this.last.number);
      if (known?.hash !== this.last.hash) this.reset();
    }

    let from = this.last ? this.last.number + 1 : source.startBlock;
    while (from <= latest) {
      const to = Math.min(from + this.blocksPerQuery - 1, latest);
      const end = await source.block(to);
      if (!end) throw new Error(`Block ${to} is not available`);
      const events = await source.events(from, to);
      events.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
      this.events.push(...events);
      this.last = end;
      from = to + 1;
    }
  }

  start(intervalMs = 2_000) {
    if (this.running) return;
    this.running = true;
    const run = async () => {
      try {
        await this.sync();
        if (this.error) console.log("Event indexer recovered");
        this.error = null;
      } catch (cause) {
        // Only the short message: full RPC errors can contain the URL and its API key.
        const { shortMessage, code } = cause as { shortMessage?: string; code?: string };
        const detail = shortMessage ?? code ?? "unexpected error";
        if (!this.error) console.error(`Event indexer is waiting for the blockchain: ${detail}`);
        this.error = "the blockchain could not be read";
      }
      if (this.running) this.timer = setTimeout(run, intervalMs);
    };
    void run();
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  }

  private reset() {
    this.events = [];
    this.last = null;
  }
}
