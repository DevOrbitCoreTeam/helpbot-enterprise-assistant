import { HELPBOT_BRIDGE_URL } from "../graphql/client";

export interface HelpBotHostUser {
  id: number;
  role: "hod" | "professor" | "student";
  fullName: string;
  username: string;
}

export interface HelpBotMountResult {
  status: "mounted" | "offline" | "unauthenticated";
  message?: string;
}

interface HelpBotGlobalWidget {
  init?: (opts: Record<string, unknown>) => void;
  setContext?: (ctx: Record<string, unknown>) => void;
  destroy?: () => void;
}

declare global {
  interface Window {
    HelpBotWidget?: HelpBotGlobalWidget;
    __CAMPUSDESK_HELPBOT_MOUNTED__?: boolean;
  }
}

const SCRIPT_ID = "campusdesk-helpbot-widget-script";

export function mapErpRoleToHelpBotRole(role: HelpBotHostUser["role"]): "admin" | "staff" | "student" {
  if (role === "hod") return "admin";
  if (role === "professor") return "staff";
  return "student";
}

export function unmountHelpBotWidget(): void {
  try {
    window.HelpBotWidget?.destroy?.();
  } catch {
    // ignore widget teardown errors
  }

  const existingScript = document.getElementById(SCRIPT_ID);
  if (existingScript) {
    existingScript.remove();
  }

  // Remove any widget DOM hosts injected by helpbot-widget.js
  document
    .querySelectorAll("[data-helpbot-widget], #helpbot-widget-root, .helpbot-widget-container, helpbot-widget")
    .forEach((el) => el.remove());

  window.__CAMPUSDESK_HELPBOT_MOUNTED__ = false;
}

export async function mountHelpBotWidget(
  user: HelpBotHostUser | null,
  routePath: string,
  options?: { bridgeUrl?: string; fetchImpl?: typeof fetch }
): Promise<HelpBotMountResult> {
  if (!user) {
    unmountHelpBotWidget();
    return { status: "unauthenticated" };
  }

  const bridgeBase = (options?.bridgeUrl || HELPBOT_BRIDGE_URL).replace(/\/+$/, "");
  const fetchFn = options?.fetchImpl || window.fetch.bind(window);

  try {
    const configRes = await fetchFn(`${bridgeBase}/api/widget-config`, {
      method: "GET",
      credentials: "include",
    });

    if (configRes.status === 401 || configRes.status === 403) {
      unmountHelpBotWidget();
      return { status: "unauthenticated" };
    }

    if (!configRes.ok) {
      unmountHelpBotWidget();
      return {
        status: "offline",
        message: "HelpBot Assistant is currently offline. CampusDesk ERP features remain fully operational.",
      };
    }

    const config = (await configRes.json()) as {
      api_base_url?: string;
      widget_script_url?: string;
    };

    const apiBaseUrl = (config.api_base_url || bridgeBase).replace(/\/+$/, "");
    const scriptUrl =
      config.widget_script_url || `${bridgeBase}/widget/src/helpbot-widget.js`;

    const contextPayload = {
      apiBaseUrl,
      tenantId: "campusdesk",
      userId: String(user.id),
      userRole: mapErpRoleToHelpBotRole(user.role),
      userName: user.fullName,
      currentRoute: routePath,
      credentials: "include",
    };

    if (window.HelpBotWidget && window.__CAMPUSDESK_HELPBOT_MOUNTED__) {
      window.HelpBotWidget.setContext?.(contextPayload);
      return { status: "mounted" };
    }

    // Load widget script through the authenticated bridge
    await new Promise<void>((resolve, reject) => {
      const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (existing) {
        resolve();
        return;
      }
      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = scriptUrl;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load HelpBot widget script"));
      document.body.appendChild(script);
    });

    if (window.HelpBotWidget?.init) {
      window.HelpBotWidget.init(contextPayload);
    }
    window.__CAMPUSDESK_HELPBOT_MOUNTED__ = true;
    return { status: "mounted" };
  } catch {
    unmountHelpBotWidget();
    return {
      status: "offline",
      message: "HelpBot Assistant is currently unreachable. CampusDesk ERP continues normally.",
    };
  }
}

export function syncHelpBotRoute(user: HelpBotHostUser | null, routePath: string): void {
  if (!user || !window.__CAMPUSDESK_HELPBOT_MOUNTED__) return;
  try {
    window.HelpBotWidget?.setContext?.({
      tenantId: "campusdesk",
      userId: String(user.id),
      userRole: mapErpRoleToHelpBotRole(user.role),
      userName: user.fullName,
      currentRoute: routePath,
    });
  } catch {
    // ignore widget context sync errors
  }
}
