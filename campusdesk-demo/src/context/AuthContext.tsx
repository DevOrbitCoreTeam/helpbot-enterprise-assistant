import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApolloError } from "@apollo/client";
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
import {
  isSuperAdminSubject,
  userHasAnyPermission,
  userHasPermission,
  type ErpUserRole,
} from "../utils/permissions";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: ErpUserRole;
  baseRole?: ErpUserRole;
  userTypeId?: number | null;
  userTypeCode?: string;
  userTypeName?: string;
  isSuperAdmin?: boolean;
  permissions?: string[];
  fullName: string;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  isActive: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  helpbotStatus: "idle" | "mounted" | "offline";
  helpbotMessage: string | null;
  isSuperAdmin: boolean;
  hasPermission: (permissionKey: string) => boolean;
  hasAnyPermission: (permissionKeys: readonly string[]) => boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatLoginError(err: unknown): Error {
  if (err instanceof ApolloError) {
    const gqlErr = err.graphQLErrors?.[0];
    if (gqlErr) {
      const code = String(gqlErr.extensions?.code ?? "");
      if (code === "SERVICE_UNAVAILABLE") {
        return new Error("Service is temporarily unavailable. Please try again in a moment.");
      }
      return new Error(gqlErr.message || "Unable to sign in. Please try again.");
    }
    if (err.networkError) {
      return new Error("Unable to reach the server. Please try again in a moment.");
    }
  }
  if (err instanceof Error) {
    if (/Failed to fetch|NetworkError|Load failed|ECONNREFUSED/i.test(err.message)) {
      return new Error("Unable to reach the server. Please try again in a moment.");
    }
    return err;
  }
  return new Error("Unable to sign in. Please try again.");
}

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
    try {
      const { data } = await apolloClient.mutate({
        mutation: LOGIN_MUTATION,
        variables: { identifier, password },
      });
      const payload = data?.login;
      if (!payload?.user) {
        throw new Error("Unable to sign in. Please try again.");
      }
      setStoredToken(payload.accessToken);
      setUser(payload.user);
      return payload.user;
    } catch (err) {
      throw formatLoginError(err);
    }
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

  const isSuperAdmin = isSuperAdminSubject(user);

  const hasPermission = useCallback(
    (permissionKey: string) => userHasPermission(user, permissionKey),
    [user]
  );

  const hasAnyPermission = useCallback(
    (permissionKeys: readonly string[]) => userHasAnyPermission(user, permissionKeys),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        helpbotStatus,
        helpbotMessage,
        isSuperAdmin,
        hasPermission,
        hasAnyPermission,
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
