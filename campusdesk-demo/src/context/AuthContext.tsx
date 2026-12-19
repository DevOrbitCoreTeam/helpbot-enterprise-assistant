import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  apolloClient,
  registerUnauthorizedHandler,
  setStoredToken,
} from "../graphql/client";
import { LOGIN_MUTATION, LOGOUT_MUTATION, ME_QUERY } from "../graphql/operations";
import {
  mountHelpBotWidget,
  syncHelpBotRoute,
  unmountHelpBotWidget,
} from "../integrations/helpbot-loader";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: "hod" | "professor" | "student";
  fullName: string;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  isActive: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  helpbotStatus: "idle" | "mounted" | "offline";
  helpbotMessage: string | null;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [helpbotStatus, setHelpbotStatus] = useState<"idle" | "mounted" | "offline">("idle");
  const [helpbotMessage, setHelpbotMessage] = useState<string | null>(null);
  const location = useLocation();

  const clearLocalSession = useCallback(() => {
    setUser(null);
    setStoredToken(null);
    unmountHelpBotWidget();
    setHelpbotStatus("idle");
    setHelpbotMessage(null);
    apolloClient.clearStore().catch(() => {});
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearLocalSession();
    });
  }, [clearLocalSession]);

  const refreshSession = useCallback(async () => {
    try {
      const { data } = await apolloClient.query({
        query: ME_QUERY,
        fetchPolicy: "network-only",
      });
      if (data?.me) {
        setUser(data.me);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user) {
      unmountHelpBotWidget();
      setHelpbotStatus("idle");
      setHelpbotMessage(null);
      return;
    }

    let cancelled = false;
    mountHelpBotWidget(user, location.pathname).then((res) => {
      if (cancelled) return;
      if (res.status === "mounted") {
        setHelpbotStatus("mounted");
        setHelpbotMessage(null);
      } else if (res.status === "offline") {
        setHelpbotStatus("offline");
        setHelpbotMessage(res.message || "HelpBot is currently offline.");
      } else {
        setHelpbotStatus("idle");
        setHelpbotMessage(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (user && helpbotStatus === "mounted") {
      syncHelpBotRoute(user, location.pathname);
    }
  }, [user, helpbotStatus, location.pathname]);

  const login = useCallback(async (identifier: string, password: string): Promise<AuthUser> => {
    const { data } = await apolloClient.mutate({
      mutation: LOGIN_MUTATION,
      variables: { identifier, password },
    });
    const payload = data?.login;
    if (!payload?.user) {
      throw new Error("Login failed. Please check your credentials.");
    }
    setStoredToken(payload.accessToken);
    setUser(payload.user);
    return payload.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apolloClient.mutate({ mutation: LOGOUT_MUTATION });
    } catch {
      // ignore network error during logout
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        helpbotStatus,
        helpbotMessage,
        login,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
