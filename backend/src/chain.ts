import { readFile } from "node:fs/promises";
import { Interface, JsonRpcProvider, type InterfaceAbi } from "ethers";
import type { ChainSource, ContractName, EventValue } from "./indexer.js";

interface Deployment {
  chainId: number;
  rpcUrl: string;
  deploymentBlock: number;
  registry: { address: string; abi: InterfaceAbi };
  management: { address: string; abi: InterfaceAbi };
}

function toJson(value: unknown): EventValue {
  if (Array.isArray(value)) return value.map(toJson);
  return typeof value === "boolean" ? value : String(value);
}

function createSource(deployment: Deployment, rpcUrl: string): ChainSource {
  const provider = new JsonRpcProvider(rpcUrl, deployment.chainId, { staticNetwork: true, cacheTimeout: -1 });
  const contracts = new Map<string, { name: ContractName; abi: Interface }>([
    [deployment.registry.address.toLowerCase(), { name: "Registry", abi: new Interface(deployment.registry.abi) }],
    [deployment.management.address.toLowerCase(), { name: "Management", abi: new Interface(deployment.management.abi) }],
  ]);

  return {
    id: [deployment.chainId, deployment.deploymentBlock, ...contracts.keys()].join(":"),
    startBlock: deployment.deploymentBlock,
    async latestBlock() {
      const chainId = Number(await provider.send("eth_chainId", []));
      if (chainId !== deployment.chainId) {
        throw Object.assign(new Error(), { shortMessage: `expected chain ${deployment.chainId}, got ${chainId}` });
      }
      return provider.getBlockNumber();
    },
    async block(number) {
      const block = await provider.getBlock(number);
      return block?.hash ? { number, hash: block.hash } : null;
    },
    async events(fromBlock, toBlock) {
      const logs = await provider.getLogs({ address: [...contracts.keys()], fromBlock, toBlock });
      const timestamps = new Map<number, number>();
      for (const number of new Set(logs.map((log) => log.blockNumber))) {
        const block = await provider.getBlock(number);
        if (!block) throw new Error(`Block ${number} is not available`);
        timestamps.set(number, block.timestamp);
      }
      return logs.flatMap((log) => {
        const contract = contracts.get(log.address.toLowerCase());
        const event = contract?.abi.parseLog(log);
        if (!contract || !event) return [];
        return [
          {
            contract: contract.name,
            name: event.name,
            args: Object.fromEntries(event.fragment.inputs.map((input, index) => [input.name, toJson(event.args[index])])),
            blockNumber: log.blockNumber,
            logIndex: log.index,
            txHash: log.transactionHash,
            timestamp: timestamps.get(log.blockNumber)!,
          },
        ];
      });
    },
  };
}

/** Re-reads the deployment file, so redeploying the contracts does not require a restart. */
export function deploymentLoader(file: string, rpcUrl?: string) {
  let content: string | null = null;
  let source: ChainSource | null = null;
  return async () => {
    const current = await readFile(file, "utf8");
    if (!source || current !== content) {
      const deployment = JSON.parse(current) as Deployment;
      source = createSource(deployment, rpcUrl || deployment.rpcUrl);
      content = current;
    }
    return source;
  };
}
