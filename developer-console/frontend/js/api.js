/* Token-authenticated API and WebSocket client for HelpBot Local Developer Console */

(function () {
  const TOKEN_KEY = "hb_dev_console_token";

  function resolveSessionToken() {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token");
    if (urlToken) {
      sessionStorage.setItem(TOKEN_KEY, urlToken);
      // Remove token from address bar immediately to keep history clean
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);
      return urlToken;
    }
    return sessionStorage.getItem(TOKEN_KEY) || "";
  }

  const sessionToken = resolveSessionToken();

  async function apiRequest(path, options = {}) {
    const headers = Object.assign(
      {
        "Content-Type": "application/json",
        "X-Console-Token": sessionToken,
      },
      options.headers || {}
    );
    const res = await fetch(path, Object.assign({}, options, { headers }));
    if (res.status === 401 || res.status === 403) {
      throw new Error("Unauthorized: launch the console via Start-Developer-Console.bat so a valid local session token is provided.");
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        detail = errBody.detail || errBody.message || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return res.json();
    }
    return res.text();
  }

  function connectWebSocket(onEvent, onStatusChange) {
    let ws = null;
    let reconnectTimer = null;

    function open() {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(sessionToken)}`;
      onStatusChange("connecting");
      ws = new WebSocket(url);

      ws.onopen = () => onStatusChange("connected");
      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          onEvent(parsed);
        } catch (_) {}
      };
      ws.onclose = () => {
        onStatusChange("disconnected");
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(open, 2500);
      };
      ws.onerror = () => {
        onStatusChange("error");
      };
    }

    open();
    return {
      close: () => {
        clearTimeout(reconnectTimer);
        if (ws) ws.close();
      },
    };
  }

  window.ConsoleAPI = {
    getToken: () => sessionToken,
    get: (path) => apiRequest(path, { method: "GET" }),
    post: (path, body) => apiRequest(path, { method: "POST", body: JSON.stringify(body || {}) }),
    connectWebSocket,
  };
})();
