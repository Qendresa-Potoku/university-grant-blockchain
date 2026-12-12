import { useEffect, useState, type ReactNode } from "react";
import { accountLabel, shortAddr, shortHash, type Tone } from "../lib/format";
import { fetchDocument, type VerifiedDocument } from "../lib/offchain";
import { useApp } from "../state/AppContext";

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ""}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Address({ value, showLabel = true }: { value?: string; showLabel?: boolean }) {
  const label = showLabel ? accountLabel(value) : undefined;
  return (
    <span className="address" title={value}>
      <code>{shortAddr(value)}</code>
      {label && <span className="address-label">{label}</span>}
    </span>
  );
}

export function TxHash({ hash }: { hash?: string }) {
  const [copied, setCopied] = useState(false);
  if (!hash) return <span className="muted">—</span>;
  return (
    <button
      className="txhash"
      title={`${hash}\nClick to copy`}
      onClick={() => {
        navigator.clipboard?.writeText(hash);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
    >
      {copied ? "copied ✓" : shortHash(hash)}
    </button>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Progress({ value, max, tone = "info" }: { value: number; max: number; tone?: Tone }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="progress">
      <div className={`progress-bar progress-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <nav className="tabs">
      {tabs.map((t) => (
        <button key={t.id} className={`tab ${active === t.id ? "active" : ""}`} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </nav>
  );
}

/** Loads an off-chain document and shows whether its hash matches the on-chain hash. */
export function useDocument<T = any>(uri?: string, hash?: string) {
  const [doc, setDoc] = useState<VerifiedDocument<T> | null>(null);
  useEffect(() => {
    let alive = true;
    setDoc(null);
    if (uri && hash) fetchDocument<T>(uri, hash).then((d) => alive && setDoc(d));
    return () => {
      alive = false;
    };
  }, [uri, hash]);
  return doc;
}

export function IntegrityBadge({ doc, hash }: { doc: VerifiedDocument | null; hash?: string }) {
  if (!doc) return <Badge tone="muted">checking…</Badge>;
  if (doc.error) return <Badge tone="warning">off-chain document unavailable</Badge>;
  return doc.verified ? (
    <span title={`sha256 ${hash}`}>
      <Badge tone="success">✓ hash verified against blockchain</Badge>
    </span>
  ) : (
    <Badge tone="danger">✗ document altered – hash mismatch</Badge>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <div className="toast-icon">
            {t.kind === "pending" ? <span className="spinner" /> : t.kind === "success" ? "✓" : t.kind === "error" ? "!" : "⛓"}
          </div>
          <div className="toast-body">
            <strong>{t.title}</strong>
            {t.message && <div className="small">{t.message}</div>}
            {t.txHash && (
              <div className="small">
                tx <TxHash hash={t.txHash} />
              </div>
            )}
          </div>
          <button className="icon-btn" onClick={() => dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`notice notice-${tone}`}>{children}</div>;
}
