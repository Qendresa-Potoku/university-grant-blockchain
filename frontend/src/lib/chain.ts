import { BrowserProvider, Contract, JsonRpcProvider, type Signer } from "ethers";
import localDeployment from "../config/deployment.json";
import sepoliaDeployment from "../config/deployment.sepolia.json";

const isSepolia = import.meta.env.MODE === "sepolia";
const deployment = isSepolia ? sepoliaDeployment : localDeployment;

export const CHAIN_ID = deployment.chainId as number;
export const RPC_URL = deployment.rpcUrl as string;
export const DEPLOYMENT_BLOCK = deployment.deploymentBlock as number;
export const REGISTRY_ADDRESS = deployment.registry.address as string;
export const MANAGEMENT_ADDRESS = deployment.management.address as string;
export const DEMO_ACCOUNTS = deployment.accounts as { role: string; label: string; address: string }[];
export const IS_LOCAL_NETWORK = !isSepolia;
export const NETWORK_NAME = isSepolia ? "Ethereum Sepolia" : "Hardhat local";

/** Read-only provider talking directly to the configured network (works without a wallet). */
export const readProvider = new JsonRpcProvider(RPC_URL, CHAIN_ID, { staticNetwork: true, pollingInterval: 1000 });

export const registryRead = new Contract(REGISTRY_ADDRESS, deployment.registry.abi, readProvider);
export const managementRead = new Contract(MANAGEMENT_ADDRESS, deployment.management.abi, readProvider);

export function registryWith(signer: Signer) {
  return new Contract(REGISTRY_ADDRESS, deployment.registry.abi, signer);
}
export function managementWith(signer: Signer) {
  return new Contract(MANAGEMENT_ADDRESS, deployment.management.abi, signer);
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on?: (event: string, cb: (...args: any[]) => void) => void;
      removeListener?: (event: string, cb: (...args: any[]) => void) => void;
    };
  }
}

export function hasWallet() {
  return typeof window !== "undefined" && !!window.ethereum;
}

export function browserProvider() {
  if (!window.ethereum) throw new Error("MetaMask is not installed");
  return new BrowserProvider(window.ethereum as any);
}

/** Asks MetaMask to switch to (or add) the configured network. */
export async function switchToConfiguredNetwork() {
  const hexId = "0x" + CHAIN_ID.toString(16);
  try {
    await window.ethereum!.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch (err: any) {
    if (err?.code === 4902 || /Unrecognized chain/i.test(err?.message ?? "")) {
      await window.ethereum!.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hexId,
            chainName: isSepolia ? "Ethereum Sepolia" : "Hardhat Local (University Grants)",
            nativeCurrency: isSepolia
              ? { name: "Sepolia Ether", symbol: "ETH", decimals: 18 }
              : { name: "Test Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: [RPC_URL],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

/** Extracts a human-readable reason from an ethers / MetaMask error. */
export function errorMessage(err: any): string {
  if (!err) return "Unknown error";
  if (err.code === "ACTION_REJECTED" || err.code === 4001) return "Transaction rejected in wallet";
  // ethers decodes revert data against the ABI (both Error(string) and custom errors)
  if (err.revert?.name) {
    const { name, args } = err.revert;
    if (name === "Error") return `Reverted: ${args[0]}`;
    if (name === "AccessControlUnauthorizedAccount") return `Access denied by smart contract: account lacks role ${String(args[1]).slice(0, 10)}…`;
    return `Reverted: ${name}(${[...args].join(", ")})`;
  }
  const candidates = [
    err.reason,
    err.revert?.args?.[0],
    err.info?.error?.data?.message,
    err.info?.error?.message,
    err.error?.message,
    err.shortMessage,
    err.message,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.length) {
      const m = c.match(/reverted with reason string '([^']+)'/) ?? c.match(/execution reverted:?\s*"?([^"]+)"?/);
      return m ? m[1] : c;
    }
  }
  return String(err);
}
