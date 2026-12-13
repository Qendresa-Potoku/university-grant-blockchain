import { useState, type ReactNode } from "react";
import {
  CHAIN_ID,
  DEMO_ACCOUNTS,
  IS_LOCAL_NETWORK,
  MANAGEMENT_ADDRESS,
  NETWORK_NAME,
  REGISTRY_ADDRESS,
  hasWallet,
} from "../lib/chain";
import { accountLabel, date, shortAddr } from "../lib/format";
import type { RolePage } from "../state/access";
import { useApp } from "../state/AppContext";
import { go } from "../state/router";
import { Badge, Modal, Toasts } from "./ui";

const NAV: { path: string; label: string; icon: string; page?: RolePage }[] = [
  { path: "/", label: "Public dashboard", icon: "◎" },
  { path: "/admin", label: "Administrator", icon: "⚙", page: "admin" },
  { path: "/applicant", label: "Applicant", icon: "✎", page: "applicant" },
  { path: "/evaluator", label: "Evaluator", icon: "☑", page: "evaluator" },
  { path: "/audit", label: "Audit log", icon: "⛓" },
];

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const { wallet, roles, rolesLoading, access, connect, wrongNetwork, switchNetwork, data } = useApp();
  const [showAccounts, setShowAccounts] = useState(false);
  const base = "/" + (route.split("/")[1] ?? "");

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand" onClick={() => go("/")}>
          <div className="brand-mark">UG</div>
          <div>
            <div className="brand-title">University Grants</div>
            <div className="brand-sub">Research funding on Ethereum</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.filter((n) => !n.page || access[n.page]).map((n) => (
            <a key={n.path} href={`#${n.path}`} className={`nav-item ${base === n.path ? "active" : ""}`}>
              <span className="nav-icon">{n.icon}</span>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot small">
          <div className="muted">Smart contracts</div>
          <div title={REGISTRY_ADDRESS}>
            Registry <code>{shortAddr(REGISTRY_ADDRESS)}</code>
          </div>
          <div title={MANAGEMENT_ADDRESS}>
            Management <code>{shortAddr(MANAGEMENT_ADDRESS)}</code>
          </div>
          {IS_LOCAL_NETWORK && (
            <button className="link-btn" onClick={() => setShowAccounts(true)}>
              Demo accounts & roles →
            </button>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="chain-status small">
            <span className="dot dot-live" /> {NETWORK_NAME} · chain {CHAIN_ID}
            {data && (
              <>
                <span className="sep">|</span> block #{data.blockNumber}
                <span className="sep">|</span> chain time {date(data.chainTime)}
              </>
            )}
          </div>
          <div className="wallet">
            {wallet.address && (
              <div className="roles">
                {roles.isAdmin && <Badge tone="gold">Admin</Badge>}
                {roles.isManager && <Badge tone="info">Grant manager</Badge>}
                {roles.isTreasurer && <Badge tone="purple">Treasurer</Badge>}
                {roles.isEvaluator && <Badge tone="success">Evaluator</Badge>}
                {access.applicant && !rolesLoading && <Badge tone="neutral">Applicant</Badge>}
              </div>
            )}
            {!hasWallet() ? (
              <a className="btn btn-outline" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
                Install MetaMask
              </a>
            ) : !wallet.address ? (
              <button className="btn btn-primary" onClick={connect}>
                Connect wallet
              </button>
            ) : wrongNetwork ? (
              <button className="btn btn-danger" onClick={switchNetwork}>
                Wrong network – switch to {CHAIN_ID}
              </button>
            ) : (
              <div className="wallet-chip" title={wallet.address}>
                <span className="dot dot-live" />
                <div>
                  <code>{shortAddr(wallet.address)}</code>
                  <div className="small muted">{accountLabel(wallet.address) ?? "Connected"}</div>
                </div>
              </div>
            )}
          </div>
        </header>
        <main className="content">{children}</main>
      </div>

      <Modal open={IS_LOCAL_NETWORK && showAccounts} title="Local demo accounts" onClose={() => setShowAccounts(false)}>
        <p className="muted small">
          These are Hardhat development accounts with test ETH. Use them only on the local network; never use their keys
          on a live network.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Account</th>
              <th>Address</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_ACCOUNTS.map((a) => (
              <tr key={a.address}>
                <td>
                  <Badge tone={a.role === "admin" ? "gold" : a.role === "evaluator" ? "success" : "neutral"}>{a.role}</Badge>
                </td>
                <td>{a.label}</td>
                <td>
                  <code className="small">{a.address}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>
      <Toasts />
    </div>
  );
}
