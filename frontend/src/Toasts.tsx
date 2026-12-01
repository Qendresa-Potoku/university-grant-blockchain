import { useApp } from "./state/AppContext";

/** Transaction progress and live contract events. */
export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.kind}`}>
          <div>
            <strong>{toast.title}</strong>
            {toast.message && <p>{toast.message}</p>}
            {toast.txHash && <code title={toast.txHash}>{toast.txHash.slice(0, 10)}…{toast.txHash.slice(-6)}</code>}
          </div>
          <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
