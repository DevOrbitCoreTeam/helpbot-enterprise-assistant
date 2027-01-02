/**
 * <helpbot-assistant> — Browser-native Shadow DOM Web Component.
 *
 * Framework-agnostic, strictly isolated from host styles/APIs.
 * Features:
 * - Dynamic current-page DOM structure analyzer (strictly sanitized: never reads
 *   passwords, tokens, payment fields, or private input values).
 * - Automatic context re-analysis on route navigation & DOM updates without reopening.
 * - Multi-page workflow continuity (preserves active conversation across route changes;
 *   resets only when user_id changes).
 * - Expandable/collapsible enterprise AI assistant UI.
 */

import { HelpBotApiClient } from "./api-client.js";

const STYLESHEET_PATH = "/widget/styles/helpbot-widget.css";
const SENSITIVE_FIELD_RE = /(password|passwd|secret|token|card|cvv|cvc|ssn|bank|pin)/i;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanText(el) {
  return String(el?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

function isVisible(el) {
  if (!el || el.hidden) return false;
  if (el.closest("[hidden]")) return false;
  if (el.closest("helpbot-assistant")) return false;
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

/**
 * Dynamically analyze the currently displayed host page DOM.
 * Extracts ONLY structural UI metadata (headings, form labels/types, visible actions,
 * table column headers, and status badges). Never reads input values or sensitive fields.
 */
export function analyzeVisiblePage(rootNode = null) {
  if (typeof document === "undefined") return null;
  const scope = rootNode || document.querySelector("main") || document.body;
  if (!scope) return null;

  const headings = [];
  scope.querySelectorAll("h1, h2, h3, h4").forEach((el) => {
    if (!isVisible(el)) return;
    const text = cleanText(el);
    if (text && !headings.includes(text) && headings.length < 20) {
      headings.push(text.slice(0, 140));
    }
  });

  const fields = [];
  const seenLabels = new Set();
  scope.querySelectorAll("input, select, textarea").forEach((el) => {
    if (!isVisible(el)) return;
    const type = (el.getAttribute("type") || el.tagName.toLowerCase()).toLowerCase();
    const nameAttr = `${el.getAttribute("name") || ""} ${el.getAttribute("id") || ""} ${el.getAttribute("aria-label") || ""}`;
    if (type === "hidden" || type === "password" || SENSITIVE_FIELD_RE.test(nameAttr)) {
      return;
    }

    let label = el.getAttribute("aria-label") || "";
    if (!label && el.id) {
      const explicitLabel = scope.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (explicitLabel) label = cleanText(explicitLabel);
    }
    if (!label) {
      const parentLabel = el.closest("label");
      if (parentLabel) {
        const clone = parentLabel.cloneNode(true);
        clone.querySelectorAll("input, select, textarea").forEach((n) => n.remove());
        label = cleanText(clone);
      }
    }
    if (!label) label = el.getAttribute("placeholder") || el.getAttribute("name") || "";
    label = label.trim().slice(0, 120);
    if (!label || SENSITIVE_FIELD_RE.test(label) || seenLabels.has(label)) return;
    seenLabels.add(label);

    if (fields.length < 30) {
      fields.push({
        label,
        field_type: type,
        required: Boolean(el.required),
        disabled: Boolean(el.disabled || el.readOnly),
      });
    }
  });

  const actions = [];
  scope.querySelectorAll("button, a.btn, [role='button']").forEach((el) => {
    if (!isVisible(el) || el.disabled) return;
    const text = cleanText(el) || el.getAttribute("aria-label") || "";
    if (text && !actions.includes(text) && actions.length < 25) {
      actions.push(text.slice(0, 80));
    }
  });

  const tables = [];
  scope.querySelectorAll("table").forEach((tbl) => {
    if (!isVisible(tbl) || tables.length >= 6) return;
    const cols = [];
    tbl.querySelectorAll("thead th").forEach((th) => {
      const t = cleanText(th);
      if (t) cols.push(t.slice(0, 60));
    });
    if (cols.length) tables.push(cols);
  });

  const status_badges = [];
  scope.querySelectorAll(".erp-badge, .status-badge, [data-status]").forEach((el) => {
    if (!isVisible(el) || status_badges.length >= 15) return;
    const t = cleanText(el);
    if (t && !status_badges.includes(t)) status_badges.push(t.slice(0, 60));
  });

  const workflow_state = status_badges.length ? status_badges.slice(0, 3).join(" · ") : "";

  return {
    headings,
    fields,
    actions,
    tables,
    status_badges,
    workflow_state,
  };
}

export class HelpBotAssistantElement extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });

    this._config = null;
    this._client = null;
    this._contextProvider = () => ({});
    this._isOpen = false;
    this._isExpanded = false;
    this._isLoading = false;
    this._showHistory = false;
    this._conversationId = null;
    this._lastUserId = null;
    this._messages = [];
    this._conversations = [];
    this._latestSnapshot = null;
    this._connectionState = "connecting";
    this._statusText = "Connecting...";
    this._errorMessage = "";
    this._observer = null;
    this._debounceTimer = null;
    this._closeTimer = null;
    this._focusTimer = null;
    this._revealTimer = null;

    this._outsideClickActive = false;

    this._handleContextChanged = this._handleContextChanged.bind(this);
    this._handleKeyDown = this._handleKeyDown.bind(this);
    this._handleOutsidePointerDown = this._handleOutsidePointerDown.bind(this);
  }

  connectedCallback() {
    this._renderShell();
    window.addEventListener("helpbot:context-changed", this._handleContextChanged);
    window.addEventListener("keydown", this._handleKeyDown);
    this._startDomObserver();
  }

  disconnectedCallback() {
    window.removeEventListener("helpbot:context-changed", this._handleContextChanged);
    window.removeEventListener("keydown", this._handleKeyDown);
    this._detachOutsideClickListener();
    if (this._observer) this._observer.disconnect();
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    if (this._closeTimer) clearTimeout(this._closeTimer);
    if (this._focusTimer) clearTimeout(this._focusTimer);
    if (this._revealTimer) clearTimeout(this._revealTimer);
    this._closeTimer = null;
    this._focusTimer = null;
    this._revealTimer = null;
  }

  async configure(config, contextProvider) {
    this._config = config || {};
    this._contextProvider =
      typeof contextProvider === "function" ? contextProvider : () => ({});

    const enrichedContextProvider = () => {
      const base = this._contextProvider ? this._contextProvider() : {};
      this._latestSnapshot = analyzeVisiblePage();
      return {
        ...base,
        page_snapshot: this._latestSnapshot,
      };
    };

    this._client = new HelpBotApiClient(
      this._config.api_base_url,
      enrichedContextProvider,
      {
        credentials:
          this._config.identity_mode === "verified-bridge"
            ? "include"
            : "same-origin",
      }
    );

    if (
      this._config.accent_color &&
      this._config.accent_color.toLowerCase() !== "#d95d24"
    ) {
      this.style.setProperty("--hb-brand-orange", this._config.accent_color);
    }

    const initialCtx = this._contextProvider ? this._contextProvider() : {};
    this._lastUserId = initialCtx.user_id || null;

    this._renderShell();
    this._updateContextBar();
    await this._refreshStatus();
  }

  _startDomObserver() {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    if (this._observer) this._observer.disconnect();
    this._observer = new MutationObserver(() => {
      if (this._debounceTimer) clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => {
        this._latestSnapshot = analyzeVisiblePage();
        this._updateContextBar();
      }, 220);
    });
    this._observer.observe(document.body, { childList: true, subtree: true });
  }

  _renderShell() {
    const apiBase = (this._config && this._config.api_base_url) || "";
    const cssUrl = apiBase
      ? `${apiBase.replace(/\/+$/, "")}${STYLESHEET_PATH}?v=3`
      : "";
    const title = "CampusDesk Assistant";

    this.shadowRoot.innerHTML = `
      ${cssUrl ? `<link rel="stylesheet" href="${escapeHtml(cssUrl)}" />` : ""}
      <section
        class="hb-panel ${this._isExpanded ? "expanded" : ""}"
        role="dialog"
        aria-modal="false"
        aria-label="${escapeHtml(title)}"
        ${this._isOpen ? "" : "hidden"}
      >
        <header class="hb-header">
          <div class="hb-header-brand">
            <span class="hb-brand-mark" aria-hidden="true">CD</span>
            <div class="hb-title-group">
              <h2 class="hb-title">${escapeHtml(title)}</h2>
              <span class="hb-status-indicator" title="${escapeHtml(this._statusText)}" aria-live="polite">
                <span class="hb-status-dot" data-role="status-dot"></span>
                <span class="hb-sr-only" data-role="status-text">${escapeHtml(this._statusText)}</span>
              </span>
            </div>
          </div>
          <div class="hb-header-actions">
            <button
              type="button"
              class="hb-icon-btn"
              data-action="toggle-expand"
              title="${this._isExpanded ? "Compact" : "Expand"}"
              aria-label="${this._isExpanded ? "Compact panel" : "Expand panel"}"
              aria-pressed="${this._isExpanded ? "true" : "false"}"
            >
              ${this._getExpandIconSvg(this._isExpanded)}
            </button>
            <button
              type="button"
              class="hb-icon-btn"
              data-action="toggle-history"
              title="History"
              aria-label="Toggle chat history"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M12 7v5l4 2" />
              </svg>
            </button>
            <button
              type="button"
              class="hb-icon-btn"
              data-action="new-chat"
              title="New chat"
              aria-label="Start new conversation"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
            </button>
            <button
              type="button"
              class="hb-icon-btn"
              data-action="close"
              title="Minimize"
              aria-label="Minimize CampusDesk Assistant"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </header>

        <div class="hb-context-bar">
          <span class="hb-context-label" data-role="context-summary">Analyzing current page...</span>
          <span class="hb-context-pill" data-role="context-pill">Live</span>
        </div>

        <div class="hb-history-drawer" data-role="history-drawer" hidden>
          <ul class="hb-history-list" data-role="history-list"></ul>
        </div>

        <div class="hb-messages" data-role="messages" role="log" aria-live="polite"></div>

        <div class="hb-error-banner" data-role="error-banner" role="alert" hidden></div>

        <form class="hb-composer" data-role="composer">
          <textarea
            class="hb-input"
            data-role="input"
            rows="1"
            placeholder="Ask about this page, fields, or your next step..."
            aria-label="Message HelpBot"
          ></textarea>
          <button type="submit" class="hb-btn" data-role="send-btn">Send</button>
        </form>
      </section>

      <button
        type="button"
        class="hb-launcher ${this._isOpen ? "is-hidden" : ""}"
        data-action="toggle-open"
        aria-expanded="${this._isOpen ? "true" : "false"}"
        aria-hidden="${this._isOpen ? "true" : "false"}"
        ${this._isOpen ? "inert" : ""}
        aria-label="Open HelpBot AI assistant"
      >
        <span class="hb-launcher-mark" aria-hidden="true">
          <svg class="hb-launcher-icon" viewBox="-1 -1 26 26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3.5" y="7" width="17" height="13" rx="5" />
            <path d="M12 4v3" />
            <circle cx="9" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
            <circle cx="15" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
            <path d="M9.5 16.5h5" />
          </svg>
        </span>
      </button>
    `;

    this._bindEvents();
    this._renderMessages();
    this._updateStatusIndicator();
    this._updateContextBar();
  }

  _getExpandIconSvg(isExpanded) {
    if (isExpanded) {
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6" /><path d="M20 10h-6V4" /><path d="M14 10 21 3" /><path d="M3 21l7-7" /></svg>`;
    }
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></svg>`;
  }

  _bindEvents() {
    const root = this.shadowRoot;
    root.querySelector('[data-action="toggle-open"]')?.addEventListener("click", () => {
      this._setOpen(!this._isOpen);
    });
    root.querySelector('[data-action="close"]')?.addEventListener("click", () => {
      this._setOpen(false);
    });
    root.querySelector('[data-action="toggle-expand"]')?.addEventListener("click", () => {
      this._isExpanded = !this._isExpanded;
      const panel = root.querySelector(".hb-panel");
      const btn = root.querySelector('[data-action="toggle-expand"]');
      if (panel) panel.classList.toggle("expanded", this._isExpanded);
      if (btn) {
        btn.innerHTML = this._getExpandIconSvg(this._isExpanded);
        btn.setAttribute("title", this._isExpanded ? "Compact" : "Expand");
        btn.setAttribute("aria-label", this._isExpanded ? "Compact panel" : "Expand panel");
        btn.setAttribute("aria-pressed", this._isExpanded ? "true" : "false");
      }
    });
    root.querySelector('[data-action="new-chat"]')?.addEventListener("click", () => {
      this._conversationId = null;
      this._messages = [];
      this._showHistory = false;
      this._setError("");
      this._renderHistoryDrawer();
      this._renderMessages();
    });
    root.querySelector('[data-action="toggle-history"]')?.addEventListener("click", async () => {
      this._showHistory = !this._showHistory;
      if (this._showHistory) {
        await this._loadConversationList();
      }
      this._renderHistoryDrawer();
    });

    const form = root.querySelector('[data-role="composer"]');
    const input = root.querySelector('[data-role="input"]');
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      await this._submitMessage();
    });
    input?.addEventListener("keydown", async (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        await this._submitMessage();
      }
    });
  }

  _handleKeyDown(event) {
    if (event.key === "Escape" && this._isOpen) {
      this._setOpen(false);
    }
  }

  _attachOutsideClickListener() {
    if (this._outsideClickActive || typeof document === "undefined") return;
    document.addEventListener("pointerdown", this._handleOutsidePointerDown, true);
    this._outsideClickActive = true;
  }

  _detachOutsideClickListener() {
    if (!this._outsideClickActive || typeof document === "undefined") return;
    document.removeEventListener("pointerdown", this._handleOutsidePointerDown, true);
    this._outsideClickActive = false;
  }

  _handleOutsidePointerDown(event) {
    if (!this._isOpen || this.isConnected === false) return;
    const panel = this.shadowRoot?.querySelector(".hb-panel");
    const launcher = this.shadowRoot?.querySelector('[data-action="toggle-open"]');
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];

    const clickedInsidePanel =
      Boolean(panel) &&
      (path.includes(panel) || (event.target instanceof Node && panel.contains(event.target)));
    const clickedInsideLauncher =
      Boolean(launcher) &&
      (path.includes(launcher) || (event.target instanceof Node && launcher.contains(event.target)));

    if (clickedInsidePanel || clickedInsideLauncher) {
      return;
    }

    this._setOpen(false);
  }

  _handleContextChanged() {
    const ctx = this._contextProvider ? this._contextProvider() : {};
    const nextUserId = ctx.user_id || null;

    // Reset conversation ONLY if the logged-in user changed (preserves multi-page workflow continuity!)
    if (nextUserId !== this._lastUserId) {
      this._lastUserId = nextUserId;
      this._conversationId = null;
      this._messages = [];
      this._showHistory = false;
      this._setError("");
      this._renderHistoryDrawer();
      this._renderMessages();
    }

    setTimeout(() => {
      this._latestSnapshot = analyzeVisiblePage();
      this._updateContextBar();
    }, 120);
  }

  _revealLauncher() {
    if (this.isConnected === false || this._isOpen) return;
    const launcher = this.shadowRoot.querySelector('[data-action="toggle-open"]');
    if (!launcher) return;

    launcher.classList.toggle("is-hidden", false);
    launcher.removeAttribute("inert");
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-hidden", "false");

    if (this._focusTimer) clearTimeout(this._focusTimer);
    this._focusTimer = setTimeout(() => {
      if (!this._isOpen && this.isConnected !== false) launcher.focus();
      this._focusTimer = null;
    }, 0);
  }

  _setOpen(open) {
    if (this._closeTimer) {
      clearTimeout(this._closeTimer);
      this._closeTimer = null;
    }
    if (this._focusTimer) {
      clearTimeout(this._focusTimer);
      this._focusTimer = null;
    }
    if (this._revealTimer) {
      clearTimeout(this._revealTimer);
      this._revealTimer = null;
    }

    this._isOpen = open;
    const panel = this.shadowRoot.querySelector(".hb-panel");
    const launcher = this.shadowRoot.querySelector('[data-action="toggle-open"]');

    if (open) {
      this._attachOutsideClickListener();
      if (launcher) {
        launcher.classList.toggle("is-hidden", true);
        launcher.setAttribute("aria-expanded", "true");
        launcher.setAttribute("aria-hidden", "true");
        launcher.setAttribute("inert", "");
      }
      if (panel) {
        if (panel._hbCloseAnimationHandler) {
          panel.removeEventListener("animationend", panel._hbCloseAnimationHandler);
          panel._hbCloseAnimationHandler = null;
        }
        panel.hidden = false;
        if (panel.classList) {
          panel.classList.remove("is-closing");
          panel.classList.remove("is-opening");
          void panel.offsetWidth;
          panel.classList.add("is-opening");
        }
      }
      this._latestSnapshot = analyzeVisiblePage();
      this._updateContextBar();
      const input = this.shadowRoot.querySelector('[data-role="input"]');
      if (input) {
        this._focusTimer = setTimeout(() => {
          if (this._isOpen && this.isConnected !== false) input.focus();
          this._focusTimer = null;
        }, 120);
      }
    } else {
      this._detachOutsideClickListener();
      if (launcher) {
        launcher.classList.toggle("is-hidden", true);
        launcher.setAttribute("aria-expanded", "false");
        launcher.setAttribute("aria-hidden", "true");
        launcher.setAttribute("inert", "");
      }
      if (panel) {
        if (panel.classList) {
          panel.classList.remove("is-opening");
          panel.classList.add("is-closing");

          if (panel._hbCloseAnimationHandler) {
            panel.removeEventListener("animationend", panel._hbCloseAnimationHandler);
          }
          panel._hbCloseAnimationHandler = (event) => {
            if (event.animationName !== "hb-panel-out" || this._isOpen || this.isConnected === false) return;

            if (this._closeTimer) clearTimeout(this._closeTimer);
            if (this._revealTimer) clearTimeout(this._revealTimer);
            this._closeTimer = null;
            this._revealTimer = null;

            panel.hidden = true;
            panel.classList.remove("is-closing");
            panel.removeEventListener("animationend", panel._hbCloseAnimationHandler);
            panel._hbCloseAnimationHandler = null;
            this._revealLauncher();
          };
          panel.addEventListener("animationend", panel._hbCloseAnimationHandler);

          this._revealTimer = setTimeout(() => {
            if (this._isOpen || this.isConnected === false) return;
            if (this._closeTimer) clearTimeout(this._closeTimer);
            this._closeTimer = null;
            panel.hidden = true;
            panel.classList.remove("is-closing");
            if (panel._hbCloseAnimationHandler) {
              panel.removeEventListener("animationend", panel._hbCloseAnimationHandler);
              panel._hbCloseAnimationHandler = null;
            }
            this._revealLauncher();
            this._revealTimer = null;
          }, 220);
        } else {
          panel.hidden = true;
          this._revealLauncher();
        }
      } else {
        this._revealLauncher();
      }
    }
  }

  async _refreshStatus() {
    if (!this._client) return;
    try {
      const status = await this._client.getAiStatus();
      if (status.ready) {
        this._connectionState = "ready";
        this._statusText = "Online";
      } else {
        this._connectionState = "degraded";
        this._statusText = "Limited availability";
      }
    } catch {
      this._connectionState = "offline";
      this._statusText = "Service unreachable";
    }
    this._updateStatusIndicator();
  }

  _updateStatusIndicator() {
    const dot = this.shadowRoot.querySelector('[data-role="status-dot"]');
    const text = this.shadowRoot.querySelector('[data-role="status-text"]');
    const indicator = this.shadowRoot.querySelector(".hb-status-indicator");
    if (text) text.textContent = this._statusText;
    if (indicator) indicator.setAttribute("title", this._statusText);
    if (dot) {
      dot.classList.remove("warn", "err");
      if (this._connectionState === "degraded") dot.classList.add("warn");
      if (this._connectionState === "offline") dot.classList.add("err");
    }
  }

  _updateContextBar() {
    const pill = this.shadowRoot.querySelector('[data-role="context-pill"]');
    const summary = this.shadowRoot.querySelector('[data-role="context-summary"]');
    if (!pill || !summary) return;
    const ctx = this._contextProvider ? this._contextProvider() : null;
    if (!ctx) {
      pill.textContent = "No context";
      summary.textContent = "Page context unavailable";
      return;
    }
    const snap = this._latestSnapshot;
    const actionCount = snap ? snap.actions.length : 0;
    const fieldCount = snap ? snap.fields.length : 0;
    summary.textContent = `${ctx.page_title || ctx.module_id} (${fieldCount} fields, ${actionCount} actions)`;
    pill.textContent = `${(ctx.role || "guest").toUpperCase()} · ${ctx.route || "/"}`;
    pill.title = `Module: ${ctx.module_id} | Screen: ${ctx.screen_id} | Role: ${ctx.role}`;
  }

  _setError(message) {
    this._errorMessage = message || "";
    const banner = this.shadowRoot.querySelector('[data-role="error-banner"]');
    if (!banner) return;
    banner.textContent = this._errorMessage;
    banner.hidden = !this._errorMessage;
  }

  async _loadConversationList() {
    if (!this._client) return;
    try {
      this._conversations = await this._client.listConversations();
      this._setError("");
    } catch (err) {
      this._setError(err.message || "Could not load conversation history.");
    }
  }

  _renderHistoryDrawer() {
    const drawer = this.shadowRoot.querySelector('[data-role="history-drawer"]');
    const list = this.shadowRoot.querySelector('[data-role="history-list"]');
    if (!drawer || !list) return;
    drawer.hidden = !this._showHistory;
    if (!this._showHistory) return;

    if (!this._conversations.length) {
      list.innerHTML = `<li class="hb-source-meta">No saved conversations for this user yet.</li>`;
      return;
    }

    list.innerHTML = this._conversations
      .map(
        (conv) => `
        <li>
          <button type="button" class="hb-history-item" data-conv-id="${escapeHtml(conv.id)}">
            <span>${escapeHtml(conv.title)}</span>
            <span class="hb-source-meta">${conv.message_count} msgs</span>
          </button>
        </li>`
      )
      .join("");

    list.querySelectorAll("[data-conv-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-conv-id");
        if (!id || !this._client) return;
        try {
          const detail = await this._client.getConversation(id);
          this._conversationId = detail.id;
          this._messages = detail.messages || [];
          this._showHistory = false;
          this._setError("");
          this._renderHistoryDrawer();
          this._renderMessages();
        } catch (err) {
          this._setError(err.message || "Could not open conversation.");
        }
      });
    });
  }

  _renderMessages() {
    const container = this.shadowRoot.querySelector('[data-role="messages"]');
    if (!container) return;

    if (!this._messages.length && !this._isLoading) {
      container.innerHTML = `
        <div class="hb-empty">
          <div class="hb-empty-mark" aria-hidden="true">CD</div>
          <strong>CampusDesk Assistant</strong>
          <p>Ask how to use this page, find academic info, or plan your next step.</p>
        </div>`;
      return;
    }

    container.innerHTML = this._messages
      .map((msg) => {
        const sourcesHtml =
          msg.sender === "assistant" && Array.isArray(msg.sources) && msg.sources.length
            ? `
              <div class="hb-sources" aria-label="Document sources">
                <div class="hb-sources-title">Sources (${msg.sources.length})</div>
                ${msg.sources
                  .map((src) => {
                    const loc = src.page_or_section || src.timestamp_range || src.module_id;
                    return `
                      <div class="hb-source-card">
                        <div class="hb-source-name">${escapeHtml(src.title)}</div>
                        <div class="hb-source-meta">${escapeHtml(src.file_name)} · ${escapeHtml(loc)}</div>
                      </div>`;
                  })
                  .join("")}
              </div>`
            : "";

        return `
          <div class="hb-bubble ${msg.sender === "user" ? "user" : "assistant"}">
            <div>${escapeHtml(msg.content)}</div>
            ${sourcesHtml}</div>`;
      })
      .join("");

    if (this._isLoading) {
      const loading = document.createElement("div");
      loading.className = "hb-bubble assistant hb-typing";
      loading.innerHTML = `<span class="hb-dot"></span><span class="hb-dot"></span><span class="hb-dot"></span>`;
      loading.setAttribute("aria-label", "HelpBot is analyzing page context");
      container.appendChild(loading);
    }

    container.scrollTop = container.scrollHeight;
  }

  async _submitMessage() {
    if (this._isLoading || !this._client) return;
    const input = this.shadowRoot.querySelector('[data-role="input"]');
    const sendBtn = this.shadowRoot.querySelector('[data-role="send-btn"]');
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    this._setError("");
    this._isLoading = true;
    if (sendBtn) sendBtn.disabled = true;
    input.value = "";

    this._messages.push({ sender: "user", content: text, sources: [] });
    this._renderMessages();

    try {
      const response = await this._client.sendMessage(text, this._conversationId);
      this._conversationId = response.conversation_id;
      this._messages.pop();
      this._messages.push(response.user_message, response.assistant_message);
    } catch (err) {
      this._setError(err.message || "Unable to send message to HelpBot.");
    } finally {
      this._isLoading = false;
      if (sendBtn) sendBtn.disabled = false;
      this._renderMessages();
      input.focus();
    }
  }
}

if (!customElements.get("helpbot-assistant")) {
  customElements.define("helpbot-assistant", HelpBotAssistantElement);
}