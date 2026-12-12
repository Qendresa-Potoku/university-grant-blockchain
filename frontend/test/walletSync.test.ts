import assert from "node:assert/strict";
import { it } from "node:test";
import { createWalletSynchronizer, NO_ROLES, type WalletState } from "../src/state/walletSync.ts";
import type { Roles } from "../src/lib/types";

const ACCOUNT_1 = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const ACCOUNT_2 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

it("uses the accountChanged payload instead of a stale eth_accounts result", async () => {
  let wallet: WalletState<{ address: string }> = { address: null, chainId: null, signer: null };
  let roles: Roles = NO_ROLES;
  const account1Roles = { ...NO_ROLES, isEvaluator: true };
  const synchronize = createWalletSynchronizer({
    getAccounts: async () => [ACCOUNT_2, ACCOUNT_1],
    getChainId: async () => 31337,
    getSigner: async (address) => ({ address }),
    loadRoles: async (address) => (address === ACCOUNT_1 ? account1Roles : NO_ROLES),
    setWallet: (next) => {
      wallet = next;
    },
    setRoles: (next) => {
      roles = next;
    },
  });

  await synchronize([ACCOUNT_1, ACCOUNT_2]);

  assert.equal(wallet.address, ACCOUNT_1);
  assert.equal(wallet.signer?.address, ACCOUNT_1);
  assert.deepEqual(roles, account1Roles);
});

it("ignores an older account request that completes after a newer account switch", async () => {
  let resolveAccounts!: (accounts: string[]) => void;
  const pendingAccounts = new Promise<string[]>((resolve) => {
    resolveAccounts = resolve;
  });
  let wallet: WalletState<{ address: string }> = { address: null, chainId: null, signer: null };
  let roles: Roles = NO_ROLES;
  const account1Roles = { ...NO_ROLES, isManager: true };
  const synchronize = createWalletSynchronizer({
    getAccounts: () => pendingAccounts,
    getChainId: async () => 31337,
    getSigner: async (address) => ({ address }),
    loadRoles: async (address) => (address === ACCOUNT_1 ? account1Roles : NO_ROLES),
    setWallet: (next) => {
      wallet = next;
    },
    setRoles: (next) => {
      roles = next;
    },
  });

  const staleSync = synchronize();
  await synchronize([ACCOUNT_1, ACCOUNT_2]);
  resolveAccounts([ACCOUNT_2, ACCOUNT_1]);
  await staleSync;

  assert.equal(wallet.address, ACCOUNT_1);
  assert.equal(wallet.signer?.address, ACCOUNT_1);
  assert.deepEqual(roles, account1Roles);
});

it("clears the wallet and roles on disconnect and does not restore them from an older request", async () => {
  let resolveAccounts!: (accounts: string[]) => void;
  const pendingAccounts = new Promise<string[]>((resolve) => {
    resolveAccounts = resolve;
  });
  let wallet: WalletState<{ address: string }> = { address: null, chainId: null, signer: null };
  let roles: Roles = NO_ROLES;
  const synchronize = createWalletSynchronizer({
    getAccounts: () => pendingAccounts,
    getChainId: async () => 31337,
    getSigner: async (address) => ({ address }),
    loadRoles: async () => ({ ...NO_ROLES, isEvaluator: true }),
    setWallet: (next) => {
      wallet = next;
    },
    setRoles: (next) => {
      roles = next;
    },
  });

  const staleSync = synchronize();
  await synchronize([]);
  resolveAccounts([ACCOUNT_2, ACCOUNT_1]);
  await staleSync;

  assert.deepEqual(wallet, { address: null, chainId: null, signer: null });
  assert.deepEqual(roles, NO_ROLES);
});
