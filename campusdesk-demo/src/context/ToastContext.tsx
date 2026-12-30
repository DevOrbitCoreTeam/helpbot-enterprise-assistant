import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastInput {
  type: ToastVariant;
  message: string;
  title?: string;
  durationMs?: number;
}

interface ToastItem {
  id: string;
  type: ToastVariant;
  title?: string;
  message: string;
  durationMs: number;
  createdAt: number;
}

export interface ToastContextValue {
  showToast: (input: ToastInput) => string;
  success: (message: string, title?: string) => string;
  error: (message: string, title?: string) => string;
  warning: (message: string, title?: string) => string;
  info: (message: string, title?: string) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
  success: 4000,
  info: 4000,
  warning: 5000,
  error: 5500,
};

const MAX_VISIBLE_TOASTS = 4;
const DEDUPE_WINDOW_MS = 1500;

const NOOP_TOAST: ToastContextValue = {
  showToast: () => "",
  success: () => "",
  error: () => "",
  warning: () => "",
  info: () => "",
  dismissToast: () => {},
  clearToasts: () => {},
};

const ToastContext = createContext<ToastContextValue>(NOOP_TOAST);

const ToastCard: React.FC<{
  item: ToastItem;
  onDismiss: (id: string) => void;
}> = ({ item, onDismiss }) => {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || item.durationMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, item.durationMs);
    return () => window.clearTimeout(timer);
  }, [item.id, item.durationMs, item.createdAt, paused, onDismiss]);

  const Icon =
    item.type === "success"
      ? CheckCircle2
      : item.type === "error"
        ? AlertCircle
        : item.type === "warning"
          ? AlertTriangle
          : Info;

  return (
    <div
      className={`cd-toast cd-toast-${item.type}`}
      role={item.type === "error" || item.type === "warning" ? "alert" : "status"}
      aria-live={item.type === "error" ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span className="cd-toast-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={2} />
      </span>
      <div className="cd-toast-body">
        {item.title && <div className="cd-toast-title">{item.title}</div>}
        <div className="cd-toast-message">{item.message}</div>
      </div>
      <button
        type="button"
        className="cd-toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
      >
        <X size={15} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentMapRef = useRef<Map<string, { id: string; at: number }>>(new Map());
  const counterRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
    recentMapRef.current.clear();
  }, []);

  const showToast = useCallback((input: ToastInput): string => {
    const cleanMessage = (input.message || "").trim();
    if (!cleanMessage) return "";

    const type = input.type;
    const durationMs = input.durationMs ?? DEFAULT_DURATIONS[type];
    const dedupeKey = `${type}:${cleanMessage.toLowerCase()}`;
    const now = Date.now();
    const existing = recentMapRef.current.get(dedupeKey);

    if (existing && now - existing.at < DEDUPE_WINDOW_MS) {
      recentMapRef.current.set(dedupeKey, { id: existing.id, at: now });
      setToasts((prev) =>
        prev.map((t) =>
          t.id === existing.id ? { ...t, createdAt: now, durationMs } : t
        )
      );
      return existing.id;
    }

    counterRef.current += 1;
    const id = `cd-toast-${now}-${counterRef.current}`;
    recentMapRef.current.set(dedupeKey, { id, at: now });

    setToasts((prev) => {
      const filtered = prev.filter(
        (t) => `${t.type}:${t.message.toLowerCase()}` !== dedupeKey
      );
      const next: ToastItem[] = [
        ...filtered,
        {
          id,
          type,
          title: input.title,
          message: cleanMessage,
          durationMs,
          createdAt: now,
        },
      ];
      return next.slice(-MAX_VISIBLE_TOASTS);
    });

    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      success: (message, title) => showToast({ type: "success", message, title }),
      error: (message, title) => showToast({ type: "error", message, title }),
      warning: (message, title) => showToast({ type: "warning", message, title }),
      info: (message, title) => showToast({ type: "info", message, title }),
      dismissToast,
      clearToasts,
    }),
    [showToast, dismissToast, clearToasts]
  );

  const viewport =
    typeof document !== "undefined" && toasts.length > 0
      ? createPortal(
          <div className="cd-toast-viewport" aria-label="Notifications">
            {toasts.map((item) => (
              <ToastCard key={item.id} item={item} onDismiss={dismissToast} />
            ))}
          </div>,
          document.body
        )
      : null;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {viewport}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const VALIDATION_ERROR_PATTERN =
  /^(please |.* is required|.* must be|select at least|enter a valid|unable to copy)/i;

export function useFeedbackToast(feedback: {
  success?: string;
  error?: string;
  warning?: string;
}): void {
  const toast = useToast();
  const prevRef = useRef<{ success: string; error: string; warning: string }>({
    success: "",
    error: "",
    warning: "",
  });

  useEffect(() => {
    const nextSuccess = (feedback.success || "").trim();
    if (nextSuccess && nextSuccess !== prevRef.current.success) {
      toast.success(nextSuccess);
    }
    prevRef.current.success = nextSuccess;
  }, [feedback.success, toast]);

  useEffect(() => {
    const nextWarning = (feedback.warning || "").trim();
    if (nextWarning && nextWarning !== prevRef.current.warning) {
      toast.warning(nextWarning);
    }
    prevRef.current.warning = nextWarning;
  }, [feedback.warning, toast]);

  useEffect(() => {
    const nextError = (feedback.error || "").trim();
    if (nextError && nextError !== prevRef.current.error) {
      if (VALIDATION_ERROR_PATTERN.test(nextError)) {
        toast.warning(nextError);
      } else {
        toast.error(nextError);
      }
    }
    prevRef.current.error = nextError;
  }, [feedback.error, toast]);
}
