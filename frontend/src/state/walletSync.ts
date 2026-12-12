import type { Roles } from "../lib/types";

export interface WalletState<Signer extends { address: string }> {
  address: string | null;
  chainId: number | null;
  signer: Signer | null;
}

export const NO_ROLES: Roles = { isAdmin: false, isManager: false, isEvaluator: false, isTreasurer: false };

interface WalletSyncDependencies<Signer extends { address: string }> {
  getAccounts: () => Promise<string[]>;
  getChainId: () => Promise<number>;
  getSigner: (address: string) => Promise<Signer>;
  loadRoles: (address: string) => Promise<Roles>;
  setWallet: (wallet: WalletState<Signer>) => void;
  setRoles: (roles: Roles) => void;
}

export function createWalletSynchronizer<Signer extends { address: string }>({
  getAccounts,
  getChainId,
  getSigner,
  loadRoles,
  setWallet,
  setRoles,
}: WalletSyncDependencies<Signer>) {
  let latestRequest = 0;

  return async (eventAccounts?: string[]) => {
    const requestId = ++latestRequest;
    if (eventAccounts && eventAccounts.length === 0) {
      setWallet({ address: null, chainId: null, signer: null });
      setRoles(NO_ROLES);
      return;
    }

    const [accounts, chainId] = await Promise.all([
      eventAccounts ? Promise.resolve(eventAccounts) : getAccounts(),
      getChainId(),
    ]);
    if (requestId !== latestRequest) return;

    if (!accounts.length) {
      setWallet({ address: null, chainId, signer: null });
      setRoles(NO_ROLES);
      return;
    }

    const signer = await getSigner(accounts[0]);
    if (requestId !== latestRequest) return;

    setWallet({ address: signer.address, chainId, signer });
    setRoles(NO_ROLES);
    try {
      const roles = await loadRoles(signer.address);
      if (requestId === latestRequest) setRoles(roles);
    } catch {
      if (requestId === latestRequest) setRoles(NO_ROLES);
    }
  };
}
