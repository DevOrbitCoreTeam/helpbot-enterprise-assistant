import { getStoredToken, HELPBOT_BRIDGE_URL } from "../graphql/client";

export interface HelpBotHostUser {
  id: number;
  role: "super_admin" | "hod" | "professor" | "student" | "custom";
  fullName: string;
  username: string;
}

export interface HelpBotMountResult {
  status: "mounted" | "offline" | "unauthenticated";
  message?: string;
}

export interface HelpBotWidgetConfig {
  api_base_url: string;
  widget_script_url: string;
  widget_title?: string;
  accent_color?: string;
  identity_mode?: string;
  [key: string]: unknown;
}

interface HelpBotAssistantElement extends HTMLElement {
  configure?: (
    config: HelpBotWidgetConfig,
    contextProvider: () => Record<string, string>
  ) => Promise<void> | void;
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
const WIDGET_TAG = "helpbot-assistant";
const CUSTOM_ELEMENT_WAIT_TIMEOUT_MS = 8000;

let activeHostContext: Record<string, string> = {};
let mountInFlight: Promise<HelpBotMountResult> | null = null;

export function mapErpRoleToHelpBotRole(
  role: HelpBotHostUser["role"]
): "admin" | "staff" | "student" {
  if (role === "super_admin" || role === "hod") return "admin";
  if (role === "professor") return "staff";
  return "student";
}

function buildHostContext(
  user: HelpBotHostUser,
  routePath: string
): Record<string, string> {
  const cleanRoute = routePath || "/";
  const moduleId = cleanRoute.replace(/^\/+/, "").split("/")[0] || "dashboard";
  const pageTitle =
    typeof document !== "undefined" && document.title
      ? document.title
      : "CampusDesk ERP";

  return {
    tenant_id: "campusdesk",
    user_id: `${user.role}-${user.id}`,
    role: mapErpRoleToHelpBotRole(user.role),
    user_name: user.fullName,
    current_route: cleanRoute,
    page_title: pageTitle,
    module_id: moduleId,
  };
}

function isWidgetElementDefined(): boolean {
  return (
    typeof customElements !== "undefined" &&
    typeof customElements.get === "function" &&
    Boolean(customElements.get(WIDGET_TAG))
  );
}

function waitForWidgetDefinition(timeoutMs: number): Promise<void> {
  if (isWidgetElementDefined()) {
    return Promise.resolve();
  }
  if (
    typeof customElements === "undefined" ||
    typeof customElements.whenDefined !== "function"
  ) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(
        new Error(
          `Timed out waiting for <${WIDGET_TAG}> custom element registration`
        )
      );
    }, timeoutMs);

    customElements
      .whenDefined(WIDGET_TAG)
      .then(() => {
        window.clearTimeout(timer);
        resolve();
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

function loadWidgetModuleScript(scriptUrl: string): Promise<void> {
  if (isWidgetElementDefined()) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(
      SCRIPT_ID
    ) as HTMLScriptElement | null;
    if (existing) {
      if (existing.src === scriptUrl && existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.remove();
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.type = "module";
    script.src = scriptUrl;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load HelpBot widget module: ${scriptUrl}`));
    };
    document.body.appendChild(script);
  });
}

export function unmountHelpBotWidget(): void {
  try {
    window.HelpBotWidget?.destroy?.();
  } catch {
    // ignore legacy widget teardown errors
  }

  if (!isWidgetElementDefined()) {
    const existingScript = document.getElementById(SCRIPT_ID);
    if (existingScript) {
      existingScript.remove();
    }
  }

  document
    .querySelectorAll(
      `${WIDGET_TAG}, [data-helpbot-widget], #helpbot-widget-root, .helpbot-widget-container, helpbot-widget`
    )
    .forEach((el) => el.remove());

  activeHostContext = {};
  window.__CAMPUSDESK_HELPBOT_MOUNTED__ = false;
}

async function performMountHelpBotWidget(
  user: HelpBotHostUser,
  routePath: string,
  options?: {
    bridgeUrl?: string;
    fetchImpl?: typeof fetch;
    loadScriptImpl?: (scriptUrl: string) => Promise<void>;
  }
): Promise<HelpBotMountResult> {
  const bridgeBase = (options?.bridgeUrl || HELPBOT_BRIDGE_URL).replace(
    /\/+$/,
    ""
  );
  const fetchFn = options?.fetchImpl || window.fetch.bind(window);
  const loadScriptFn = options?.loadScriptImpl || loadWidgetModuleScript;

  activeHostContext = buildHostContext(user, routePath);

  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const configRes = await fetchFn(`${bridgeBase}/api/widget-config`, {
      method: "GET",
      credentials: "include",
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    });

    if (configRes.status === 401 || configRes.status === 403) {
      unmountHelpBotWidget();
      return { status: "unauthenticated" };
    }

    if (!configRes.ok) {
      console.warn(
        `[HelpBot] Widget config endpoint returned HTTP ${configRes.status} from ${bridgeBase}/api/widget-config`
      );
      unmountHelpBotWidget();
      return {
        status: "offline",
        message:
          "HelpBot Assistant is currently offline. CampusDesk ERP features remain fully operational.",
      };
    }

    const rawConfig = (await configRes.json()) as Partial<HelpBotWidgetConfig>;
    const apiBaseUrl = (rawConfig.api_base_url || bridgeBase).replace(
      /\/+$/,
      ""
    );
    const scriptUrl =
      rawConfig.widget_script_url ||
      `${bridgeBase}/widget/src/helpbot-widget.js`;

    const widgetConfig: HelpBotWidgetConfig = {
      ...rawConfig,
      api_base_url: apiBaseUrl,
      widget_script_url: scriptUrl,
      identity_mode: rawConfig.identity_mode || "verified-bridge",
    };

    const existingWidget = document.querySelector(
      WIDGET_TAG
    ) as HelpBotAssistantElement | null;
    if (existingWidget && window.__CAMPUSDESK_HELPBOT_MOUNTED__) {
      window.dispatchEvent(new CustomEvent("helpbot:context-changed"));
      return { status: "mounted" };
    }

    await loadScriptFn(scriptUrl);

    if (
      typeof customElements !== "undefined" &&
      !isWidgetElementDefined() &&
      !window.HelpBotWidget?.init
    ) {
      await waitForWidgetDefinition(CUSTOM_ELEMENT_WAIT_TIMEOUT_MS);
    }

    if (isWidgetElementDefined()) {
      let widgetEl = document.querySelector(
        WIDGET_TAG
      ) as HelpBotAssistantElement | null;
      if (!widgetEl) {
        widgetEl = document.createElement(
          WIDGET_TAG
        ) as HelpBotAssistantElement;
        document.body.appendChild(widgetEl);
      }

      if (typeof widgetEl.configure === "function") {
        await widgetEl.configure(widgetConfig, () => ({
          ...activeHostContext,
        }));
      }

      window.__CAMPUSDESK_HELPBOT_MOUNTED__ = true;
      return { status: "mounted" };
    }

    if (window.HelpBotWidget?.init) {
      window.HelpBotWidget.init({
        apiBaseUrl,
        tenantId: activeHostContext.tenant_id,
        userId: activeHostContext.user_id,
        userRole: activeHostContext.role,
        userName: activeHostContext.user_name,
        currentRoute: activeHostContext.current_route,
        credentials: "include",
      });
      window.__CAMPUSDESK_HELPBOT_MOUNTED__ = true;
      return { status: "mounted" };
    }

    throw new Error(
      `HelpBot script loaded (${scriptUrl}) but did not register <${WIDGET_TAG}>`
    );
  } catch (err) {
    console.error("[HelpBot] Failed to initialize HelpBot widget:", err);
    unmountHelpBotWidget();
    return {
      status: "offline",
      message:
        "HelpBot Assistant is currently unreachable. CampusDesk ERP continues normally.",
    };
  }
}

export async function mountHelpBotWidget(
  user: HelpBotHostUser | null,
  routePath: string,
  options?: {
    bridgeUrl?: string;
    fetchImpl?: typeof fetch;
    loadScriptImpl?: (scriptUrl: string) => Promise<void>;
  }
): Promise<HelpBotMountResult> {
  if (!user) {
    unmountHelpBotWidget();
    return { status: "unauthenticated" };
  }

  if (mountInFlight) {
    activeHostContext = buildHostContext(user, routePath);
    return mountInFlight;
  }

  mountInFlight = performMountHelpBotWidget(user, routePath, options).finally(
    () => {
      mountInFlight = null;
    }
  );
  return mountInFlight;
}

export function syncHelpBotRoute(
  user: HelpBotHostUser | null,
  routePath: string
): void {
  if (!user || !window.__CAMPUSDESK_HELPBOT_MOUNTED__) return;
  try {
    activeHostContext = buildHostContext(user, routePath);
    window.dispatchEvent(new CustomEvent("helpbot:context-changed"));
    window.HelpBotWidget?.setContext?.({
      tenantId: activeHostContext.tenant_id,
      userId: activeHostContext.user_id,
      userRole: activeHostContext.role,
      userName: activeHostContext.user_name,
      currentRoute: activeHostContext.current_route,
    });
  } catch (err) {
    console.warn("[HelpBot] Failed to sync route context:", err);
  }
}
