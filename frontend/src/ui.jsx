// Small shared UI pieces: icons, toasts, confirm dialog, modal, form field, page states.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useT } from "./i18n.jsx";

const PATHS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  pill: "M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zM7 10l7 7",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  check: "M5 12.5 10 17 19 7",
  alert: "M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  x: "M6 6l12 12M18 6 6 18",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  send: "M4 12 20 4l-6 16-3-7z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3",
  phone: "M7 2h10v20H7zM11 18h2",
  chat: "M4 5h16v11H9l-5 4z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  print: "M6 9V3h12v6M6 18H4V9h16v9h-2M7 14h10v7H7z",
  menu: "M4 7h16M4 12h16M4 17h16",
};

export function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------- data loading ----------

// Runs `load` when deps change. Keeps old data while reloading so the page doesn't flicker.
export function useLoad(load, deps) {
  const [state, setState] = useState({ loading: true });
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await load(), loading: false });
    } catch (error) {
      setState({ error, loading: false });
    }
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...state, reload };
}

export function Loading() {
  const t = useT();
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      {t("loading")}
    </div>
  );
}

export function Empty({ icon = "doc", title, children }) {
  return (
    <div className="state">
      <span className="state-icon">
        <Icon name={icon} size={28} />
      </span>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const t = useT();
  return (
    <div className="state" role="alert">
      <span className="state-icon danger">
        <Icon name="alert" size={28} />
      </span>
      <strong>{t("loadFailed")}</strong>
      <span className="muted">{error?.message}</span>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          {t("retry")}
        </button>
      )}
    </div>
  );
}

// Renders loading / error / children(data).
export function Loaded({ result, children }) {
  if (result.error && !result.data) return <ErrorState error={result.error} onRetry={result.reload} />;
  if (!result.data) return <Loading />;
  return children(result.data);
}

// ---------- toasts ----------

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const region = useRef(null);
  useEffect(() => {
    const el = region.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover(); // re-show to stay above a newer dialog
    if (toasts.length) el.showPopover();
  }, [toasts]);
  const toast = useCallback((text, kind = "ok") => {
    const id = Math.random();
    setToasts((all) => [...all, { id, text, kind }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div ref={region} popover="manual" className="toasts" role="status" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.kind}`}>
            <Icon name={x.kind === "error" ? "alert" : "check"} />
            {x.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ---------- modal and confirm ----------

// A native <dialog>: traps focus, closes on Esc.
export function Modal({ title, onClose, children, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // Start in the first field; in a confirm dialog, on Cancel (the safe choice).
    dialog.querySelector(".form input:not([type=file]), .form select, .form textarea, .modal-actions .btn")?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="modal-title"
    >
      <header className="modal-head">
        <h2 id="modal-title">{title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="x" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

const ConfirmContext = createContext(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }) {
  const t = useT();
  const [ask, setAsk] = useState(null);
  const confirm = useCallback(
    (options) => new Promise((resolve) => setAsk({ ...options, resolve })),
    [],
  );
  function answer(value) {
    ask.resolve(value);
    setAsk(null);
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {ask && (
        <Modal title={ask.title} onClose={() => answer(false)}>
          {ask.body && <p className="muted">{ask.body}</p>}
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => answer(false)}>
              {t("cancel")}
            </button>
            <button className="btn danger" onClick={() => answer(true)}>
              {ask.action ?? t("delete")}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

// ---------- forms ----------

export function Field({ label, hint, error, children }) {
  return (
    <label className={`field ${error ? "invalid" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="hint">{hint}</span>}
    </label>
  );
}

// Radio buttons that look like a segmented control.
export function Segmented({ name, value, options, onChange, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <label key={v} className={value === v ? "on" : ""}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
          {text}
        </label>
      ))}
    </div>
  );
}

// Submit handler helper: shows a toast on error, returns true on success.
export function useSubmit() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (work) => {
      setBusy(true);
      try {
        await work();
        return true;
      } catch (e) {
        toast(e.message, "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return [run, busy];
}

// After a failed check, move to the first field with an error.
export function focusFirstError() {
  requestAnimationFrame(() => {
    const field = document.querySelector(".field.invalid input, .field.invalid select, .field.invalid textarea");
    field?.focus();
    field?.scrollIntoView({ block: "center" });
  });
}
