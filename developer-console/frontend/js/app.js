/* HelpBot Local Developer Console — Interactive Dashboard Controller */

(function () {
  const state = {
    activeSection: "overview",
    logs: [],
    logLevelFilter: "ALL",
    logServiceFilter: "all",
    logSearch: "",
    mandatoryPassed: false,
    errorsCount: 0,
    confirmCallback: null,
  };

  const SECTION_META = {
    overview: ["Overview", "Local development environment readiness, diagnostics, and service orchestration"],
    requirements: ["Requirements Check", "Actual validation of runtimes, versions, dependencies, scripts, ports, and database"],
    docker: ["Docker Diagnostics", "Read-only inspection of Docker CLI, Desktop, Engine, Compose, WSL 2, and containers"],
    services: ["Application Services", "Real-time service monitoring with HTTP health, readiness, and safe process controls"],
    logs: ["Live Logs", "Real-time secret-masked WebSocket log stream retained across dashboard sections"],
    errors: ["Error Diagnostics", "Deterministic root-cause analysis preserving complete original diagnostic output"],
    environment: ["Environment Information", "Host system, Git branch, and secret-masked service environment variables"],
    configuration: ["Configuration", "Repository service registry and controller security enforcement posture"],
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showBanner(msg, type = "ok") {
    const el = document.getElementById("banner-area");
    el.className = `banner ${type}`;
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function statusPill(statusText) {
    const s = String(statusText || "").toLowerCase();
    if (["pass", "healthy", "connected", "running", "ready"].includes(s)) return `<span class="pill pill-pass">${esc(statusText)}</span>`;
    if (["warning", "starting", "checking", "waiting for dependency", "degraded"].includes(s)) return `<span class="pill pill-warn">${esc(statusText)}</span>`;
    if (["fail", "failed", "unhealthy", "unreachable", "cli unavailable", "engine unavailable"].includes(s)) return `<span class="pill pill-fail">${esc(statusText)}</span>`;
    return `<span class="pill pill-neutral">${esc(statusText)}</span>`;
  }

  function openConfirm(title, message, onConfirm) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-message").textContent = message;
    state.confirmCallback = onConfirm;
    document.getElementById("confirm-modal").classList.remove("hidden");
  }

  function closeConfirm() {
    state.confirmCallback = null;
    document.getElementById("confirm-modal").classList.add("hidden");
  }

  function switchSection(sectionId) {
    state.activeSection = sectionId;
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === sectionId);
    });
    document.querySelectorAll(".section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `sec-${sectionId}`);
    });
    const meta = SECTION_META[sectionId] || [sectionId, ""];
    document.getElementById("page-title").textContent = meta[0];
    document.getElementById("page-subtitle").textContent = meta[1];

    if (sectionId === "overview") loadOverview();
    if (sectionId === "requirements") loadRequirements();
    if (sectionId === "docker") loadDocker();
    if (sectionId === "services") loadServices();
    if (sectionId === "errors") loadErrors();
    if (sectionId === "environment") loadEnvironment();
    if (sectionId === "configuration") loadConfiguration();
    if (sectionId === "logs") renderLogs();
  }

  async function loadOverview(force = false) {
    try {
      const [ov, services] = await Promise.all([
        ConsoleAPI.get(force ? "/api/overview?force=true" : "/api/overview"),
        ConsoleAPI.get("/api/services"),
      ]);
      state.mandatoryPassed = Boolean(ov.environment_ready);
      const runBtn = document.getElementById("btn-run-all");
      runBtn.disabled = !state.mandatoryPassed;
      runBtn.title = state.mandatoryPassed
        ? "Launch project using start-dev.ps1"
        : "Disabled until all mandatory requirements pass";

      document.getElementById("ov-ready").innerHTML = ov.environment_ready
        ? '<span style="color:var(--pass)">Ready</span>'
        : '<span style="color:var(--fail)">Blocked</span>';
      document.getElementById("ov-ready-meta").textContent =
        `Mandatory: ${ov.mandatory_passed}/${ov.mandatory_total} | Optional: ${ov.optional_passed}/${ov.optional_total}`;

      const c = ov.service_counts;
      document.getElementById("ov-healthy").textContent = `${c.healthy} / ${c.total}`;
      document.getElementById("ov-counts-meta").textContent =
        `Running: ${c.running} | Failed: ${c.failed} | Stopped: ${c.stopped}`;

      document.getElementById("ov-docker").innerHTML = statusPill(ov.docker_status);
      document.getElementById("ov-docker-meta").textContent =
        ov.docker_engine_reachable ? "Engine reachable" : "Engine unreachable or CLI missing";

      document.getElementById("ov-db").innerHTML = statusPill(ov.database_status);
      document.getElementById("ov-db-meta").textContent = ov.database_detail || "";

      const ls = ov.last_startup_result || {};
      document.getElementById("ov-last-startup").innerHTML = `
        <div><strong>Status:</strong> ${statusPill(ls.status || "Never Run")}
        ${ls.mode ? `<span class="pill pill-info">${esc(ls.mode)}</span>` : ""}</div>
        <div style="margin-top:6px">${esc(ls.message || "")}</div>
        ${ls.timestamp ? `<div class="card-meta" style="margin-top:4px">${esc(ls.timestamp)}</div>` : ""}
      `;

      updateErrorBadges(ov.active_errors_count || 0);

      const summaryHtml = services
        .map(
          (s) => `
          <div class="item-card" style="margin-bottom:8px">
            <div class="item-card-head">
              <div><span class="item-title">${esc(s.name)}</span> <span class="card-meta">(${esc(s.type)})</span></div>
              <div>${statusPill(s.status)}</div>
            </div>
            <div class="card-meta">
              Port: ${esc(s.port ?? "N/A")} |
              ${s.url && s.url.startsWith("http") ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a>` : esc(s.url || "")}
              | ${esc(s.health_detail || "")}
            </div>
          </div>`
        )
        .join("");
      document.getElementById("ov-services-summary").innerHTML = summaryHtml || '<div class="empty-state">No services configured.</div>';
    } catch (err) {
      showBanner(err.message, "err");
    }
  }

  async function loadRequirements(force = false) {
    const tbody = document.getElementById("req-table-body");
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Validating environment...</td></tr>';
    try {
      const report = await ConsoleAPI.get(force ? "/api/requirements?force=true" : "/api/requirements");
      state.mandatoryPassed = Boolean(report.all_mandatory_passed);
      document.getElementById("btn-run-all").disabled = !state.mandatoryPassed;
      const pill = document.getElementById("req-summary-pill");
      pill.className = `pill ${report.all_mandatory_passed ? "pill-pass" : "pill-fail"}`;
      pill.textContent = report.all_mandatory_passed
        ? `Mandatory Passed (${report.mandatory_passed}/${report.mandatory_total})`
        : `Mandatory Failed (${report.mandatory_passed}/${report.mandatory_total})`;

      tbody.innerHTML = report.items
        .map(
          (item) => `
          <tr>
            <td><strong>${esc(item.name)}</strong><div class="card-meta">${esc(item.category)}</div></td>
            <td>${item.mandatory ? '<span class="pill pill-info">Mandatory</span>' : '<span class="pill pill-neutral">Optional</span>'}</td>
            <td>${esc(item.expected)}</td>
            <td>${esc(item.detected)}</td>
            <td>${statusPill(item.status)}</td>
            <td>
              ${item.failure_reason ? `<div style="color:var(--fail);margin-bottom:4px">${esc(item.failure_reason)}</div>` : '<span class="card-meta">—</span>'}
              ${item.recommended_resolution ? `<div class="card-meta"><strong>Fix:</strong> ${esc(item.recommended_resolution)}</div>` : ""}
            </td>
          </tr>`
        )
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:var(--fail)">${esc(err.message)}</td></tr>`;
    }
  }

  async function loadDocker(force = false) {
    const checksEl = document.getElementById("docker-checks-list");
    checksEl.innerHTML = '<div class="empty-state">Inspecting Docker CLI, Desktop, Engine, Compose, and WSL...</div>';
    try {
      const report = await ConsoleAPI.get(force ? "/api/docker?force=true" : "/api/docker");
      const pill = document.getElementById("docker-status-pill");
      pill.outerHTML = `<span id="docker-status-pill">${statusPill(report.overall_status)}</span>`;

      checksEl.innerHTML = report.checks
        .map(
          (c) => `
          <div class="item-card">
            <div class="item-card-head">
              <div class="item-title">${esc(c.name)}</div>
              <div>${statusPill(c.status)}</div>
            </div>
            <div>${esc(c.summary)}</div>
            ${c.error_detail ? `<div style="color:var(--fail);margin-top:6px"><strong>Error:</strong> ${esc(c.error_detail)}</div>` : ""}
            ${c.recommended_resolution ? `<div class="card-meta" style="margin-top:4px"><strong>Resolution:</strong> ${esc(c.recommended_resolution)}</div>` : ""}
            ${c.raw_output ? `<div class="code-block">${esc(c.raw_output)}</div>` : ""}
          </div>`
        )
        .join("");

      const contEl = document.getElementById("docker-containers-list");
      if (!report.containers.length) {
        contEl.innerHTML = '<div class="empty-state">No project containers currently detected.</div>';
      } else {
        contEl.innerHTML = report.containers
          .map(
            (ct) => `
            <div class="item-card">
              <div class="item-card-head">
                <div class="item-title">${esc(ct.name)} <span class="card-meta">(${esc(ct.service || ct.image)})</span></div>
                <div>${statusPill(ct.health || ct.state || "unknown")}</div>
              </div>
              <div class="kv-grid">
                <div><div class="kv-label">State</div>${esc(ct.state)}</div>
                <div><div class="kv-label">Status</div>${esc(ct.status)}</div>
                <div><div class="kv-label">Exit Code</div>${esc(ct.exit_code ?? "N/A")}</div>
                <div><div class="kv-label">Ports</div>${esc(ct.ports || "Internal")}</div>
              </div>
              ${ct.recent_logs ? `<div class="code-block">${esc(ct.recent_logs)}</div>` : ""}
            </div>`
          )
          .join("");
      }

      const portsEl = document.getElementById("docker-ports-list");
      portsEl.innerHTML = report.port_conflicts.length
        ? report.port_conflicts
            .map(
              (p) =>
                `<div class="item-card" style="margin-bottom:8px"><strong>Port :${esc(p.port)}</strong> — Occupied by ${esc(p.process_name || "unknown")} (PID ${esc(p.pid ?? "N/A")})</div>`
            )
            .join("")
        : '<div class="empty-state">No occupied project ports detected (3306, 4000, 5173, 8080, 8200 are free).</div>';

      document.getElementById("docker-resources-list").innerHTML = `
        <div><strong>Images (${report.images_summary.length}):</strong> ${esc(report.images_summary.slice(0, 8).join(", ") || "None")}</div>
        <div style="margin-top:8px"><strong>Networks (${report.networks.length}):</strong> ${esc(report.networks.slice(0, 8).join(", ") || "None")}</div>
        <div style="margin-top:8px"><strong>Volumes (${report.volumes.length}):</strong> ${esc(report.volumes.slice(0, 8).join(", ") || "None")}</div>
      `;
    } catch (err) {
      checksEl.innerHTML = `<div style="color:var(--fail)">${esc(err.message)}</div>`;
    }
  }

  async function loadServices() {
    const container = document.getElementById("services-cards");
    try {
      const services = await ConsoleAPI.get("/api/services");
      container.innerHTML = services
        .map(
          (s) => `
          <div class="item-card">
            <div class="item-card-head">
              <div>
                <span class="item-title">${esc(s.name)}</span>
                <span class="pill pill-neutral">${esc(s.type)}</span>
                ${s.required ? '<span class="pill pill-info">Required</span>' : '<span class="pill pill-neutral">Optional</span>'}
              </div>
              <div class="panel-actions">
                ${statusPill(s.status)}
                ${s.available_controls.includes("start") ? `<button class="btn btn-xs btn-primary svc-act" data-id="${esc(s.id)}" data-act="start">Start</button>` : ""}
                ${s.available_controls.includes("restart") ? `<button class="btn btn-xs btn-secondary svc-act" data-id="${esc(s.id)}" data-act="restart">Restart</button>` : ""}
                ${s.available_controls.includes("stop") ? `<button class="btn btn-xs btn-danger svc-act" data-id="${esc(s.id)}" data-act="stop">Stop</button>` : ""}
              </div>
            </div>
            <div class="kv-grid">
              <div><div class="kv-label">Local URL</div>${s.url && s.url.startsWith("http") ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a>` : esc(s.url || "N/A")}</div>
              <div><div class="kv-label">Port</div>${esc(s.port ?? "N/A")}</div>
              <div><div class="kv-label">PID / Container</div>${esc(s.pid ? `PID ${s.pid}` : (s.container_name || "Not running"))}</div>
              <div><div class="kv-label">Uptime</div>${s.uptime_seconds != null ? `${s.uptime_seconds}s` : "—"}</div>
              <div><div class="kv-label">Health Check</div>${esc(s.health_detail || "—")}</div>
              <div><div class="kv-label">Last Checked</div>${esc(s.last_health_check || "—")}</div>
            </div>
            ${s.last_error ? `<div style="color:var(--fail);margin-top:8px"><strong>Last Error:</strong> ${esc(s.last_error)}</div>` : ""}
          </div>`
        )
        .join("");

      container.querySelectorAll(".svc-act").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.id;
          const act = btn.dataset.act;
          btn.disabled = true;
          try {
            const res = await ConsoleAPI.post(`/api/services/${encodeURIComponent(id)}/${act}`, {});
            showBanner(res.message, res.ok ? "ok" : "err");
            await loadServices();
            await loadOverview();
          } catch (err) {
            showBanner(err.message, "err");
          } finally {
            btn.disabled = false;
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div style="color:var(--fail)">${esc(err.message)}</div>`;
    }
  }

  async function loadErrors() {
    const el = document.getElementById("errors-list");
    try {
      const errors = await ConsoleAPI.get("/api/errors");
      updateErrorBadges(errors.length);
      if (!errors.length) {
        el.innerHTML = '<div class="empty-state">No failures recorded in this session.</div>';
        return;
      }
      el.innerHTML = errors
        .map(
          (e) => `
          <div class="item-card">
            <div class="item-card-head">
              <div><span class="item-title">${esc(e.component)}</span> <span class="card-meta">${esc(e.timestamp)}</span></div>
              <div class="panel-actions">
                ${e.exit_code != null ? `<span class="pill pill-fail">Exit ${esc(e.exit_code)}</span>` : ""}
                ${e.can_restart && e.service_id ? `<button class="btn btn-xs btn-secondary err-restart" data-svc="${esc(e.service_id)}">Restart ${esc(e.service_id)}</button>` : ""}
              </div>
            </div>
            <div style="color:var(--fail);font-weight:600;margin-bottom:6px">${esc(e.error_message)}</div>
            <div><strong>Root Cause:</strong> ${esc(e.root_cause)}</div>
            <div style="margin-top:4px"><strong>Recommended Resolution:</strong> ${esc(e.recommended_resolution)}</div>
            <div class="kv-grid">
              <div><div class="kv-label">Command</div><code>${esc(e.command || "N/A")}</code></div>
              <div><div class="kv-label">Working Directory</div><code>${esc(e.working_directory || "N/A")}</code></div>
            </div>
            <details style="margin-top:8px" open>
              <summary style="cursor:pointer;font-weight:600">Original Diagnostic Logs (Masked)</summary>
              <div class="code-block">${esc(e.original_logs)}</div>
            </details>
          </div>`
        )
        .join("");

      el.querySelectorAll(".err-restart").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const svcId = btn.dataset.svc;
          try {
            const res = await ConsoleAPI.post(`/api/services/${encodeURIComponent(svcId)}/restart`, {});
            showBanner(res.message, res.ok ? "ok" : "err");
          } catch (err) {
            showBanner(err.message, "err");
          }
        });
      });
    } catch (err) {
      el.innerHTML = `<div style="color:var(--fail)">${esc(err.message)}</div>`;
    }
  }

  async function loadEnvironment() {
    const el = document.getElementById("env-info-body");
    try {
      const env = await ConsoleAPI.get("/api/environment");
      const filesHtml = (env.env_files || [])
        .map((ef) => {
          const rows = Object.entries(ef.variables || {})
            .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td><code>${esc(v)}</code></td></tr>`)
            .join("");
          return `
            <div class="item-card">
              <div class="item-card-head">
                <div class="item-title">${esc(ef.path)} (${esc(ef.service_id)})</div>
                <div>${ef.exists ? statusPill("pass") : statusPill("warning")}</div>
              </div>
              ${rows ? `<table class="data-table"><thead><tr><th>Variable</th><th>Masked Value</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty-state">File not created yet (secrets are always masked).</div>'}
            </div>`;
        })
        .join("");

      el.innerHTML = `
        <div class="kv-grid">
          <div><div class="kv-label">Operating System</div>${esc(env.os)}</div>
          <div><div class="kv-label">Python</div>${esc(env.python_version)}</div>
          <div><div class="kv-label">Git Branch</div><code>${esc(env.git_branch)}</code></div>
          <div><div class="kv-label">Git Commit</div><code>${esc(env.git_commit)}</code></div>
          <div><div class="kv-label">Controller Bind</div><code>${esc(env.controller_bind)}</code></div>
          <div><div class="kv-label">Repository Root</div><code>${esc(env.repository_root)}</code></div>
        </div>
        <h3 style="margin:14px 0 6px">Service Environment Files (Secrets Automatically Masked)</h3>
        ${filesHtml}
      `;
    } catch (err) {
      el.innerHTML = `<div style="color:var(--fail)">${esc(err.message)}</div>`;
    }
  }

  async function loadConfiguration() {
    const el = document.getElementById("config-body");
    try {
      const cfg = await ConsoleAPI.get("/api/config");
      const secRows = Object.entries(cfg.security || {})
        .map(([k, v]) => `<div><div class="kv-label">${esc(k)}</div>${statusPill(String(v))}</div>`)
        .join("");
      el.innerHTML = `
        <div class="item-card">
          <div class="item-title" style="margin-bottom:8px">Active Security Controls</div>
          <div class="kv-grid">${secRows}</div>
        </div>
        <div class="item-card">
          <div class="item-title">Service Registry (developer-console/config/services.json)</div>
          <div class="code-block">${esc(JSON.stringify(cfg.services_config, null, 2))}</div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div style="color:var(--fail)">${esc(err.message)}</div>`;
    }
  }

  function updateErrorBadges(count) {
    state.errorsCount = count;
    const diagBadge = document.getElementById("nav-diag-badge");
    diagBadge.textContent = String(count);
    diagBadge.classList.toggle("hidden", count <= 0);
  }

  function appendLogEntry(entry) {
    state.logs.push(entry);
    if (state.logs.length > 5000) state.logs.shift();
    if (entry.level === "ERROR") {
      const badge = document.getElementById("nav-error-badge");
      const curr = parseInt(badge.textContent || "0", 10) + 1;
      badge.textContent = String(curr);
      badge.classList.remove("hidden");
    }
    if (state.activeSection === "logs") {
      renderLogs();
    }
  }

  function renderLogs() {
    const term = document.getElementById("log-terminal");
    const needle = state.logSearch.trim().toLowerCase();
    const filtered = state.logs.filter((e) => {
      if (state.logLevelFilter !== "ALL" && e.level !== state.logLevelFilter) return false;
      if (state.logServiceFilter !== "all" && e.service !== state.logServiceFilter) return false;
      if (needle && !e.message.toLowerCase().includes(needle) && !e.service.toLowerCase().includes(needle)) return false;
      return true;
    });

    if (!filtered.length) {
      term.innerHTML = '<div class="log-empty">No logs matching current filters.</div>';
      return;
    }

    term.innerHTML = filtered
      .map(
        (e) =>
          `<div class="log-line ${esc(e.level)}" data-log-id="${e.id}"><span class="log-ts">${esc(e.timestamp.slice(11, 19))}</span><span class="log-svc">[${esc(e.service)}]</span><span>${esc(e.message)}</span></div>`
      )
      .join("");
    term.scrollTop = term.scrollHeight;
  }

  async function hydrateInitialLogs() {
    try {
      const logs = await ConsoleAPI.get("/api/logs?limit=500");
      state.logs = Array.isArray(logs) ? logs : [];
      renderLogs();
    } catch (_) {}
  }

  function bindEvents() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });
    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.jump));
    });

    document.getElementById("modal-cancel").addEventListener("click", closeConfirm);
    document.getElementById("modal-confirm").addEventListener("click", async () => {
      const cb = state.confirmCallback;
      closeConfirm();
      if (cb) await cb();
    });

    document.getElementById("btn-run-all").addEventListener("click", async () => {
      try {
        showBanner("Launching HelpBot / CampusDesk via start-dev.ps1...", "warn");
        const res = await ConsoleAPI.post("/api/actions/run-all", { confirmed: true, mode: "local" });
        showBanner(res.message, res.ok ? "ok" : "err");
        await loadOverview();
      } catch (err) {
        showBanner(err.message, "err");
      }
    });

    document.getElementById("btn-run-docker-stack").addEventListener("click", () => {
      openConfirm(
        "Run Full Docker Stack",
        "This runs 'docker compose -f infrastructure/docker-compose.local.yml up -d --build'. Proceed?",
        async () => {
          try {
            showBanner("Starting Docker Compose stack...", "warn");
            const res = await ConsoleAPI.post("/api/actions/run-all", { confirmed: true, mode: "docker" });
            showBanner(res.message, res.ok ? "ok" : "err");
            await loadOverview();
          } catch (err) {
            showBanner(err.message, "err");
          }
        }
      );
    });

    document.getElementById("btn-start-mysql").addEventListener("click", async () => {
      try {
        showBanner("Starting MySQL 8.0 Docker container...", "warn");
        const res = await ConsoleAPI.post("/api/services/mysql/start", {});
        showBanner(res.message, res.ok ? "ok" : "err");
        await loadOverview();
      } catch (err) {
        showBanner(err.message, "err");
      }
    });

    document.getElementById("btn-stop-all").addEventListener("click", () => {
      openConfirm(
        "Stop All Services",
        "This will cleanly stop all tracked CampusDesk / HelpBot local services using scripts/stop-dev.ps1. Continue?",
        async () => {
          try {
            const res = await ConsoleAPI.post("/api/actions/stop-all", { confirmed: true, mode: "local" });
            showBanner(res.message, res.ok ? "ok" : "err");
            await loadOverview();
          } catch (err) {
            showBanner(err.message, "err");
          }
        }
      );
    });

    document.getElementById("btn-restart-all").addEventListener("click", () => {
      openConfirm(
        "Restart All Services",
        "This stops tracked services and relaunches the project via start-dev.ps1. Continue?",
        async () => {
          try {
            const res = await ConsoleAPI.post("/api/actions/restart-all", { confirmed: true, mode: "local" });
            showBanner(res.message, res.ok ? "ok" : "err");
            await loadOverview();
          } catch (err) {
            showBanner(err.message, "err");
          }
        }
      );
    });

    document.getElementById("btn-refresh-all").addEventListener("click", () => { if (state.activeSection === "overview") loadOverview(true); else if (state.activeSection === "requirements") loadRequirements(true); else if (state.activeSection === "docker") loadDocker(true); else switchSection(state.activeSection); });
    document.getElementById("btn-retry-requirements").addEventListener("click", () => loadRequirements(true));
    document.getElementById("btn-recheck-docker").addEventListener("click", () => loadDocker(true));
    document.getElementById("btn-refresh-services").addEventListener("click", loadServices);
    document.getElementById("btn-refresh-errors").addEventListener("click", loadErrors);
    document.getElementById("btn-refresh-env").addEventListener("click", loadEnvironment);

    document.getElementById("btn-recheck-db").addEventListener("click", async () => {
      try {
        const res = await ConsoleAPI.get("/api/database/check");
        showBanner(`Database Check: ${res.detail}${res.error ? " — " + res.error : ""}`, res.connected ? "ok" : "warn");
        await loadOverview();
      } catch (err) {
        showBanner(err.message, "err");
      }
    });

    document.getElementById("btn-recheck-ports").addEventListener("click", async () => {
      try {
        const res = await ConsoleAPI.get("/api/ports/check");
        const busy = (res.ports || []).filter((p) => p.in_use).map((p) => `:${p.port} (${p.process_name || "PID " + (p.pid ?? "?")})`);
        showBanner(busy.length ? `Occupied ports: ${busy.join(", ")}` : "All checked ports are free.", busy.length ? "warn" : "ok");
      } catch (err) {
        showBanner(err.message, "err");
      }
    });

    document.getElementById("btn-clear-errors").addEventListener("click", async () => {
      await ConsoleAPI.post("/api/errors/clear", {});
      await loadErrors();
    });

    // Log controls
    document.querySelectorAll(".filter-lvl").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".filter-lvl").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.logLevelFilter = btn.dataset.level;
        renderLogs();
      });
    });

    document.getElementById("log-service-filter").addEventListener("change", (e) => {
      state.logServiceFilter = e.target.value;
      renderLogs();
    });

    document.getElementById("log-search-input").addEventListener("input", (e) => {
      state.logSearch = e.target.value;
      renderLogs();
    });

    document.getElementById("btn-log-clear").addEventListener("click", async () => {
      state.logs = [];
      document.getElementById("nav-error-badge").classList.add("hidden");
      document.getElementById("nav-error-badge").textContent = "0";
      await ConsoleAPI.post("/api/logs/clear", {});
      renderLogs();
    });

    document.getElementById("btn-log-copy").addEventListener("click", async () => {
      const text = state.logs.map((e) => `[${e.timestamp}] [${e.level}] [${e.service}] ${e.message}`).join("\n");
      try {
        await navigator.clipboard.writeText(text);
        showBanner("Masked logs copied to clipboard.", "ok");
      } catch (_) {
        showBanner("Clipboard write unavailable in this browser context.", "warn");
      }
    });

    document.getElementById("btn-log-download").addEventListener("click", async () => {
      try {
        const text = await ConsoleAPI.get("/api/logs/download");
        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "helpbot-developer-console-logs.txt";
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        showBanner(err.message, "err");
      }
    });

    document.getElementById("btn-log-latest-err").addEventListener("click", () => {
      const latest = [...state.logs].reverse().find((e) => e.level === "ERROR");
      if (!latest) {
        showBanner("No ERROR entries found in current logs.", "ok");
        return;
      }
      state.logLevelFilter = "ALL";
      state.logServiceFilter = "all";
      state.logSearch = "";
      renderLogs();
      const node = document.querySelector(`[data-log-id="${latest.id}"]`);
      if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function initWebSocket() {
    const dot = document.getElementById("ws-dot");
    const label = document.getElementById("ws-label");
    ConsoleAPI.connectWebSocket(
      (evt) => {
        if (evt.type === "log" && evt.data) {
          appendLogEntry(evt.data);
        } else if (evt.type === "error_recorded") {
          updateErrorBadges(state.errorsCount + 1);
          if (state.activeSection === "errors") loadErrors();
        }
      },
      (wsState) => {
        if (wsState === "connected") {
          dot.className = "dot dot-ok";
          label.textContent = "Live stream connected";
        } else if (wsState === "connecting") {
          dot.className = "dot dot-warn";
          label.textContent = "Connecting live stream...";
        } else {
          dot.className = "dot dot-err";
          label.textContent = "Reconnecting live stream...";
        }
      }
    );
  }

  document.addEventListener("DOMContentLoaded", async () => {
    bindEvents();
    initWebSocket();
    await hydrateInitialLogs();
    await loadOverview();
  });
})();
