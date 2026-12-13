import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ContractTransactionResponse, Signer, TransactionReceipt } from "ethers";
import {
  CHAIN_ID,
  MANAGEMENT_ADDRESS,
  REGISTRY_ADDRESS,
  browserProvider,
  errorMessage,
  hasWallet,
  managementRead,
  readProvider,
  registryRead,
  switchToConfiguredNetwork,
  NETWORK_NAME,
} from "../lib/chain";
import { loadChainData, loadRoles } from "../lib/data";
import { sameAddr } from "../lib/format";
import type { ChainData, Roles } from "../lib/types";
import { pageAccess, type PageAccess } from "./access";
import { createWalletSynchronizer, NO_ROLES } from "./walletSync";

export interface Toast {
  id: number;
  kind: "pending" | "success" | "error" | "event";
  title: string;
  message?: string;
  txHash?: string;
}

interface Wallet {
  address: string | null;
  chainId: number | null;
  signer: Signer | null;
}

interface Ctx {
  data: ChainData | null;
  loadError: string | null;
  refresh: () => Promise<void>;
  wallet: Wallet;
  roles: Roles;
  /** True until the roles of the connected account are read from the contracts. */
  rolesLoading: boolean;
  access: PageAccess;
  wrongNetwork: boolean;
  connect: () => Promise<void>;
  switchNetwork: () => Promise<void>;
  runTx: (
    label: string,
    build: (signer: Signer) => Promise<ContractTransactionResponse>,
  ) => Promise<TransactionReceipt | null>;
  toasts: Toast[];
  dismiss: (id: number) => void;
}

const AppContext = createContext<Ctx | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside provider");
  return ctx;
}

let toastSeq = 1;

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<ChainData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<Wallet>({ address: null, chainId: null, signer: null });
  const [roles, setRoles] = useState<Roles>(NO_ROLES);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const refreshTimer = useRef<number | undefined>(undefined);
  const walletAddressRef = useRef<string | null>(null);

  const pushToast = useCallback((t: Omit<Toast, "id">, ttl = 6000) => {
    const id = toastSeq++;
    setToasts((ts) => [...ts.slice(-4), { ...t, id }]);
    if (ttl) window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), ttl);
    return id;
  }, []);
  const updateToast = useCallback((id: number, patch: Partial<Toast>, ttl = 8000) => {
    setToasts((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    if (ttl) window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), ttl);
  }, []);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  const refresh = useCallback(async () => {
    try {
      const d = await loadChainData();
      setData(d);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(errorMessage(e));
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(refresh, 400);
  }, [refresh]);

  // initial load + live blockchain event subscription
  useEffect(() => {
    refresh();
    const handler = (contract: "Registry" | "Management") => (log: any) => {
      const iface = contract === "Registry" ? registryRead.interface : managementRead.interface;
      const parsed = iface.parseLog(log);
      if (parsed) {
        pushToast({ kind: "event", title: `Event · ${parsed.name}`, message: `${contract} contract`, txHash: log.transactionHash }, 4500);
      }
      scheduleRefresh();
    };
    const onRegistry = handler("Registry");
    const onManagement = handler("Management");
    // Subscribe on the next tick: ethers loses the listener when on/off/on run back to back,
    // which is what React StrictMode does on mount.
    let subscribed = false;
    const timer = window.setTimeout(() => {
      subscribed = true;
      readProvider.on({ address: REGISTRY_ADDRESS }, onRegistry);
      readProvider.on({ address: MANAGEMENT_ADDRESS }, onManagement);
    });
    return () => {
      window.clearTimeout(timer);
      if (!subscribed) return;
      readProvider.off({ address: REGISTRY_ADDRESS }, onRegistry);
      readProvider.off({ address: MANAGEMENT_ADDRESS }, onManagement);
    };
  }, [refresh, scheduleRefresh, pushToast]);

  const syncWallet = useMemo(
    () =>
      createWalletSynchronizer({
        getAccounts: async () => (await window.ethereum!.request({ method: "eth_accounts" })) as string[],
        getChainId: async () => {
          const chainHex = (await window.ethereum!.request({ method: "eth_chainId" })) as string;
          return parseInt(chainHex, 16);
        },
        getSigner: async (address) => browserProvider().getSigner(address),
        loadRoles,
        setWallet: (next) => {
          walletAddressRef.current = next.address;
          setWallet(next);
        },
        setRoles,
      }),
    [],
  );

  useEffect(() => {
    if (!hasWallet()) return;
    syncWallet();
    const onAccountsChanged = (accounts: string[]) => syncWallet(accounts);
    const onChainChanged = () => syncWallet();
    window.ethereum!.on?.("accountsChanged", onAccountsChanged);
    window.ethereum!.on?.("chainChanged", onChainChanged);
    return () => {
      window.ethereum!.removeListener?.("accountsChanged", onAccountsChanged);
      window.ethereum!.removeListener?.("chainChanged", onChainChanged);
    };
  }, [syncWallet]);

  // roles can change through transactions (e.g. registering an evaluator)
  useEffect(() => {
    const address = wallet.address;
    if (!address) return;
    let active = true;
    loadRoles(address)
      .then((nextRoles) => {
        if (active && walletAddressRef.current === address) setRoles(nextRoles);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data?.blockNumber, wallet.address]);

  const connect = useCallback(async () => {
    if (!hasWallet()) {
      pushToast({ kind: "error", title: "MetaMask not found", message: "Install the MetaMask browser extension." });
      return;
    }
    try {
      const accounts = (await window.ethereum!.request({ method: "eth_requestAccounts" })) as string[];
      await syncWallet(accounts);
    } catch (e) {
      pushToast({ kind: "error", title: "Wallet connection failed", message: errorMessage(e) });
    }
  }, [pushToast, syncWallet]);

  const switchNetwork = useCallback(async () => {
    try {
      await switchToConfiguredNetwork();
      await syncWallet();
    } catch (e) {
      pushToast({ kind: "error", title: "Network switch failed", message: errorMessage(e) });
    }
  }, [pushToast, syncWallet]);

  // The synchronizer sets the NO_ROLES object itself until loadRoles returns a new one.
  const rolesLoading = !!wallet.address && roles === NO_ROLES;
  const access = pageAccess(roles, {
    connected: !!wallet.address && !rolesLoading,
    hasApplied: !!data?.applications.some((a) => sameAddr(a.applicant, wallet.address ?? "")),
  });

  const wrongNetwork = !!wallet.address && wallet.chainId !== CHAIN_ID;

  const runTx = useCallback<Ctx["runTx"]>(
    async (label, build) => {
      if (!wallet.signer) {
        pushToast({ kind: "error", title: label, message: "Connect your wallet first." });
        return null;
      }
      if (wrongNetwork) {
        pushToast({ kind: "error", title: label, message: `Switch MetaMask to ${NETWORK_NAME} (chain ${CHAIN_ID}).` });
        return null;
      }
      const id = pushToast({ kind: "pending", title: label, message: "Confirm the transaction in MetaMask…" }, 0);
      try {
        const tx = await build(wallet.signer);
        updateToast(id, { message: "Submitted, waiting for confirmation…", txHash: tx.hash }, 0);
        const receipt = await tx.wait();
        if (!receipt || receipt.status !== 1) throw new Error("Transaction failed");
        updateToast(id, { kind: "success", message: `Confirmed in block ${receipt.blockNumber}`, txHash: receipt.hash });
        await refresh();
        return receipt;
      } catch (e) {
        updateToast(id, { kind: "error", message: errorMessage(e) }, 10000);
        return null;
      }
    },
    [wallet.signer, wrongNetwork, pushToast, updateToast, refresh],
  );

  return (
    <AppContext.Provider
      value={{
        data,
        loadError,
        refresh,
        wallet,
        roles,
        rolesLoading,
        access,
        wrongNetwork,
        connect,
        switchNetwork,
        runTx,
        toasts,
        dismiss,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
