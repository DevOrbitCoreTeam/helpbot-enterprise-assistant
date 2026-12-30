import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type NavigateOptions,
  type To,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import {
  buildFullPath,
  isSameRoute,
  normalizeInternalRoute,
  resolveBackDestination,
  shouldShowBackButton,
  type ResolvedBackTarget,
} from "../utils/navigation";

const NAV_HISTORY_STORAGE_KEY = "campusdesk:nav-history:v1";
const MAX_HISTORY_LENGTH = 50;

function loadStoredHistory(initialRoute: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY);
    if (!raw) return initialRoute ? [initialRoute] : [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return initialRoute ? [initialRoute] : [];
    const valid = parsed
      .map((item) => normalizeInternalRoute(item))
      .filter((item): item is string => Boolean(item));
    if (valid.length === 0) return initialRoute ? [initialRoute] : [];
    // Keep stored history only if it matches the current page (e.g., browser refresh)
    if (initialRoute && valid[valid.length - 1] === initialRoute) {
      return valid.slice(-MAX_HISTORY_LENGTH);
    }
    return initialRoute ? [initialRoute] : [];
  } catch {
    return initialRoute ? [initialRoute] : [];
  }
}

function persistHistory(stack: string[]): void {
  try {
    window.sessionStorage.setItem(
      NAV_HISTORY_STORAGE_KEY,
      JSON.stringify(stack.slice(-MAX_HISTORY_LENGTH))
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

interface NavigationContextValue {
  historyStack: string[];
  showBackButton: boolean;
  backTarget: ResolvedBackTarget;
  currentFullPath: string;
  goBack: () => void;
  navigateSafely: (to: To, options?: NavigateOptions) => void;
  registerUnsavedGuard: (isDirty: () => boolean) => () => void;
  pendingBackConfirm: boolean;
  confirmDiscardAndGoBack: () => void;
  cancelDiscardAndStay: () => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const currentFullPath = buildFullPath(location);
  const initialRoute = normalizeInternalRoute(currentFullPath) || "";

  const [historyStack, setHistoryStack] = useState<string[]>(() =>
    loadStoredHistory(initialRoute)
  );
  const [pendingBackConfirm, setPendingBackConfirm] = useState(false);

  const dirtyGuardsRef = useRef<Set<() => boolean>>(new Set());
  const skipNextPushRef = useRef(false);
  const sessionDepthRef = useRef(0);

  useEffect(() => {
    const normalized = normalizeInternalRoute(currentFullPath);
    if (!normalized) return;

    setHistoryStack((prev) => {
      if (skipNextPushRef.current) {
        skipNextPushRef.current = false;
        const next = prev.length > 0 && prev[prev.length - 1] === normalized ? prev : [...prev, normalized];
        persistHistory(next);
        return next;
      }

      if (prev.length > 0 && prev[prev.length - 1] === normalized) {
        return prev;
      }

      let next: string[];
      if (navigationType === "REPLACE") {
        next = prev.length > 0 ? [...prev.slice(0, -1), normalized] : [normalized];
      } else if (navigationType === "POP") {
        sessionDepthRef.current = Math.max(0, sessionDepthRef.current - 1);
        const existingIdx = prev.lastIndexOf(normalized);
        if (existingIdx !== -1) {
          next = prev.slice(0, existingIdx + 1);
        } else {
          next = [...prev, normalized];
        }
      } else {
        sessionDepthRef.current += 1;
        next = [...prev, normalized];
      }

      const trimmed = next.slice(-MAX_HISTORY_LENGTH);
      persistHistory(trimmed);
      return trimmed;
    });
  }, [currentFullPath, navigationType]);

  const backTarget = useMemo(
    () =>
      resolveBackDestination({
        currentLocation: location,
        state: location.state,
        historyStack,
      }),
    [location, historyStack]
  );

  const showBackButton =
    shouldShowBackButton(location.pathname) && backTarget.destination !== null;

  const executeBackNavigation = useCallback(() => {
    if (!backTarget.destination) return;

    if (backTarget.useBrowserBack && sessionDepthRef.current > 0) {
      sessionDepthRef.current = Math.max(0, sessionDepthRef.current - 1);
      setHistoryStack((prev) => {
        const popped = prev.length > 1 ? prev.slice(0, -1) : prev;
        persistHistory(popped);
        return popped;
      });
      skipNextPushRef.current = true;
      navigate(-1);
      return;
    }

    // Direct navigation to returnTo or parent fallback without ping-ponging
    setHistoryStack((prev) => {
      const idx = prev.lastIndexOf(backTarget.destination!);
      const next =
        idx !== -1
          ? prev.slice(0, idx + 1)
          : [...prev.slice(0, Math.max(0, prev.length - 1)), backTarget.destination!];
      persistHistory(next);
      return next;
    });
    skipNextPushRef.current = true;
    navigate(backTarget.destination);
  }, [backTarget, navigate]);

  const goBack = useCallback(() => {
    if (!backTarget.destination) return;
    for (const guard of dirtyGuardsRef.current) {
      if (guard()) {
        setPendingBackConfirm(true);
        return;
      }
    }
    executeBackNavigation();
  }, [backTarget.destination, executeBackNavigation]);

  const confirmDiscardAndGoBack = useCallback(() => {
    setPendingBackConfirm(false);
    executeBackNavigation();
  }, [executeBackNavigation]);

  const cancelDiscardAndStay = useCallback(() => {
    setPendingBackConfirm(false);
  }, []);

  const navigateSafely = useCallback(
    (to: To, options?: NavigateOptions) => {
      if (typeof to === "string" && isSameRoute(location, to)) {
        return;
      }
      navigate(to, options);
    },
    [location, navigate]
  );

  const registerUnsavedGuard = useCallback((isDirty: () => boolean) => {
    dirtyGuardsRef.current.add(isDirty);
    return () => {
      dirtyGuardsRef.current.delete(isDirty);
    };
  }, []);

  const value = useMemo<NavigationContextValue>(
    () => ({
      historyStack,
      showBackButton,
      backTarget,
      currentFullPath,
      goBack,
      navigateSafely,
      registerUnsavedGuard,
      pendingBackConfirm,
      confirmDiscardAndGoBack,
      cancelDiscardAndStay,
    }),
    [
      historyStack,
      showBackButton,
      backTarget,
      currentFullPath,
      goBack,
      navigateSafely,
      registerUnsavedGuard,
      pendingBackConfirm,
      confirmDiscardAndGoBack,
      cancelDiscardAndStay,
    ]
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
};

export function useAppNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext);
  const location = useLocation();
  const navigate = useNavigate();

  const fallbackTarget = useMemo(
    () =>
      resolveBackDestination({
        currentLocation: location,
        state: location.state,
        historyStack: [buildFullPath(location)],
      }),
    [location]
  );

  if (ctx) return ctx;

  return {
    historyStack: [buildFullPath(location)],
    showBackButton:
      shouldShowBackButton(location.pathname) && fallbackTarget.destination !== null,
    backTarget: fallbackTarget,
    currentFullPath: buildFullPath(location),
    goBack: () => {
      if (fallbackTarget.destination) {
        navigate(fallbackTarget.destination);
      }
    },
    navigateSafely: (to, options) => {
      if (typeof to === "string" && isSameRoute(location, to)) return;
      navigate(to, options);
    },
    registerUnsavedGuard: () => () => {},
    pendingBackConfirm: false,
    confirmDiscardAndGoBack: () => {},
    cancelDiscardAndStay: () => {},
  };
}
