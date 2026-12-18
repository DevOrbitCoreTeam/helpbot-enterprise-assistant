
<template>
  <router-view v-if="isPublicRoute" />

  <div v-else class="portal-shell">
    <div
      v-if="mobileNavOpen"
      class="sidebar-backdrop"
      aria-hidden="true"
      @click="mobileNavOpen = false"
    ></div>

    <aside
      class="portal-sidebar"
      :class="{ 'mobile-open': mobileNavOpen }"
      aria-label="CampusDesk Academic ERP navigation"
    >
      <div class="brand-block">
        <span class="brand-mark" aria-hidden="true">CD</span>
        <div class="brand-text">
          <h1>CampusDesk</h1>
          <p>Academic Management ERP</p>
        </div>
        <button
          type="button"
          class="sidebar-close-btn"
          aria-label="Close navigation menu"
          @click="mobileNavOpen = false"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <nav aria-label="Portal modules">
        <div class="nav-section-label">Workspace Modules</div>
        <ul class="nav-list">
          <li v-for="item in visibleNavItems" :key="item.path">
            <router-link class="nav-link" :to="item.path" @click="mobileNavOpen = false">
              <!-- Dashboard -->
              <svg
                v-if="item.meta.module_id === 'dashboard'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="9" rx="1" />
                <rect x="14" y="3" width="7" height="5" rx="1" />
                <rect x="14" y="12" width="7" height="9" rx="1" />
                <rect x="3" y="16" width="7" height="5" rx="1" />
              </svg>

              <!-- My Profile -->
              <svg
                v-else-if="item.meta.module_id === 'profile'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>

              <!-- User Management -->
              <svg
                v-else-if="item.meta.module_id === 'user-management'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>

              <!-- Profile Approvals -->
              <svg
                v-else-if="item.meta.module_id === 'profile-approvals'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>

              <!-- Courses -->
              <svg
                v-else-if="item.meta.module_id === 'courses'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>

              <!-- Academic Library -->
              <svg
                v-else-if="item.meta.module_id === 'library'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>

              <!-- Fee Information -->
              <svg
                v-else-if="item.meta.module_id === 'fees'"
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <path d="M2 10h20" />
              </svg>

              <!-- Online Exams -->
              <svg
                v-else
                class="nav-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>

              <span class="nav-link-text">
                <span class="nav-link-title">{{ item.meta.page_title }}</span>
                <small>{{ item.meta.nav_subtitle }}</small>
              </span>
            </router-link>
          </li>
        </ul>
      </nav>

      <div class="sidebar-footer">
        <span class="sidebar-footer-role">{{ roleLabel }} Portal</span>
        <strong>{{ authStore.user?.full_name || "Authenticated User" }}</strong>
        <span>{{ authStore.user?.department_name || "CampusDesk Institution" }}</span>
      </div>
    </aside>

    <div class="portal-main">
      <header class="portal-header">
        <div class="header-left">
          <button
            type="button"
            class="mobile-menu-btn"
            aria-label="Open navigation menu"
            @click="mobileNavOpen = true"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          <div class="header-meta">
            <span class="header-breadcrumb">CampusDesk ERP / {{ currentContext.page_title }}</span>
            <h2>{{ currentContext.page_title }}</h2>
          </div>
        </div>

        <div ref="headerControlsRef" class="header-controls">

          <!-- Notifications Menu -->
          <div class="header-menu-anchor">
            <button
              type="button"
              class="header-icon-btn"
              aria-label="Toggle notifications"
              :aria-expanded="showNotifications ? 'true' : 'false'"
              @click="toggleNotifications"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>

              <span v-if="unreadNotifications.length" class="notif-count">
                {{ unreadNotifications.length }}
              </span>
            </button>

            <div v-if="showNotifications" class="header-popover" role="region" aria-label="Notifications">
              <div class="popover-header">
                <span>Notifications</span>
                <span class="erp-badge erp-badge-neutral">{{ unreadNotifications.length }}</span>
              </div>

              <div v-if="notificationError" class="popover-empty" role="alert">
                {{ notificationError }}
              </div>

              <div v-if="!unreadNotifications.length" class="popover-empty">
                You're all caught up. No pending alerts.
              </div>

              <ul v-else class="popover-list">
                <li v-for="n in unreadNotifications" :key="n.id">
                  <button type="button" class="notif-item-btn" @click="goToNotification(n)">
                    <span class="notif-item-top">
                      <span class="notif-dot" :class="n.severity"></span>
                      <span>{{ n.title }}</span>
                    </span>
                    <span v-if="n.detail" class="notif-item-detail">{{ n.detail }}</span>
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <!-- User Profile & Sign Out Menu -->
          <div class="header-menu-anchor">
            <button
              type="button"
              class="user-menu-btn"
              aria-label="Account menu"
              :aria-expanded="showProfileMenu ? 'true' : 'false'"
              @click="toggleProfileMenu"
            >
              <span class="user-avatar" aria-hidden="true">{{ userInitials }}</span>

              <span class="user-menu-meta">
                <span class="user-menu-name">{{ authStore.user?.full_name || "Account" }}</span>
                <span class="user-menu-role">{{ roleLabel }}</span>
              </span>

              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <div v-if="showProfileMenu" class="header-popover compact" role="menu" aria-label="Account actions">
              <div class="popover-header">
                <span>{{ authStore.user?.username || "Account" }}</span>
                <span class="erp-badge erp-badge-info">{{ roleLabel }}</span>
              </div>

              <div class="popover-list">
                <router-link class="popover-action-btn" to="/profile" role="menuitem" @click="showProfileMenu = false">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <span>My Profile</span>
                </router-link>

                <button type="button" class="popover-action-btn danger" role="menuitem" @click="handleLogout">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main class="portal-content">
        <router-view v-slot="{ Component }">
          <Transition name="erp-page" mode="out-in">
            <component :is="Component" />
          </Transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { PORTAL_ROUTES } from "./router/index.js";
import { authStore } from "./services/authStore.js";
import {
  getUnreadNotifications,
  loadReadNotificationKeys,
  markNotificationRead,
  reconcileReadNotificationKeys,
} from "./services/notificationState.js";

import {
  buildSafeHostContext,
  destroyHelpBotWidget,
  initHelpBotWidget,
  notifyHelpBotContextChanged,
} from "./integrations/helpbot-loader.js";

const route = useRoute();
const router = useRouter();

const showNotifications = ref(false);
const readNotificationKeys = ref(new Set());
const notificationError = ref("");
const unreadNotifications = computed(() =>
  getUnreadNotifications(authStore.user?.id, readNotificationKeys.value, authStore.notifications)
);

watch(
  () => [
    authStore.user?.id,
    authStore.initialized,
    authStore.loading,
    authStore.notifications,
  ],
  ([userId, initialized, loading, notifications]) => {
    if (userId == null) {
      readNotificationKeys.value = new Set();
      return;
    }
    if (!initialized || loading) return;
    try {
      const storedKeys = loadReadNotificationKeys(localStorage, userId);
      readNotificationKeys.value = reconcileReadNotificationKeys(
        localStorage,
        userId,
        storedKeys,
        notifications
      );
      notificationError.value = "";
    } catch (error) {
      notificationError.value = error.message || "Unable to load notification read status.";
    }
  },
  { immediate: true }
);
const showProfileMenu = ref(false);
const mobileNavOpen = ref(false);
const headerControlsRef = ref(null);
const helpbotInitialized = ref(false);

const tenantId = import.meta.env.VITE_TENANT_ID || "campusdesk-erp";
const applicationId = import.meta.env.VITE_APPLICATION_ID || "campusdesk";
const helpbotApiUrl =
  import.meta.env.VITE_HELPBOT_API_URL || "http://127.0.0.1:8200";

const isPublicRoute = computed(() => Boolean(route.meta?.public));
const canUseHelpBot = computed(
  () => authStore.isAuthenticated && !isPublicRoute.value
);

const roleLabel = computed(() => {
  const r = authStore.user?.role;

  if (r === "hod") return "HOD";
  if (r === "professor") return "Professor";
  if (r === "student") return "Student";

  return "Guest";
});

const userInitials = computed(() => {
  const name = (
    authStore.user?.full_name ||
    authStore.user?.username ||
    "U"
  ).trim();

  const parts = name.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  return name.slice(0, 2).toUpperCase();
});

const visibleNavItems = computed(() => {
  const role = authStore.user?.role;

  if (!role) return [];

  return PORTAL_ROUTES.filter(
    (r) =>
      r.meta?.nav &&
      Array.isArray(r.meta.roles) &&
      r.meta.roles.includes(role)
  );
});

const currentContext = computed(() =>
  buildSafeHostContext({
    tenant_id: tenantId,
    application_id: applicationId,
    user_id: authStore.user
      ? `${authStore.user.role}-${authStore.user.id}`
      : "anonymous",
    role: authStore.user?.role || "guest",
    module_id: route.meta?.module_id || "general",
    screen_id: route.meta?.screen_id || "home",
    route: route.fullPath || "/",
    page_title: route.meta?.page_title || "CampusDesk ERP",
    locale: "en-US",
  })
);

const helpbotState = ref({
  connected: false,
  reason: "HelpBot is disabled until sign-in.",
});

function teardownHelpBot(reason = "HelpBot is disabled until sign-in.") {
  destroyHelpBotWidget();

  helpbotInitialized.value = false;
  helpbotState.value.connected = false;
  helpbotState.value.reason = reason;
}

async function syncHelpBotLifecycle() {
  if (!canUseHelpBot.value) {
    teardownHelpBot();
    return;
  }

  if (helpbotInitialized.value) {
    notifyHelpBotContextChanged();
    return;
  }

  helpbotState.value.reason = "Checking HelpBot service availability...";

  const result = await initHelpBotWidget({
    apiBaseUrl: helpbotApiUrl,
    getContext: () => currentContext.value,
    isAuthenticated: true,
  });

  // Guard in case the user logged out while the API request was in progress.
  if (!canUseHelpBot.value) {
    teardownHelpBot();
    return;
  }

  helpbotInitialized.value = result.connected;
  helpbotState.value.connected = result.connected;
  helpbotState.value.reason = result.reason;

  if (result.connected) {
    notifyHelpBotContextChanged();
  }
}

function toggleNotifications() {
  showNotifications.value = !showNotifications.value;
  showProfileMenu.value = false;

  if (showNotifications.value) {
    authStore.refreshNotifications();
  }
}

function toggleProfileMenu() {
  showProfileMenu.value = !showProfileMenu.value;
  showNotifications.value = false;
}

function goToNotification(notification) {
  try {
    readNotificationKeys.value = markNotificationRead(
      localStorage,
      authStore.user?.id,
      readNotificationKeys.value,
      notification
    );
    notificationError.value = "";
  } catch (error) {
    notificationError.value = error.message || "Unable to mark the notification as read.";
    return;
  }

  showNotifications.value = false;
  if (notification.route) {
    router.push(notification.route);
  }
}

async function handleLogout() {
  showProfileMenu.value = false;
  showNotifications.value = false;
  mobileNavOpen.value = false;

  teardownHelpBot("Signed out — HelpBot disabled.");

  await authStore.logout();
  router.push("/login");
}

function handleOutsideClick(event) {
  if (!headerControlsRef.value) return;

  if (!headerControlsRef.value.contains(event.target)) {
    showNotifications.value = false;
    showProfileMenu.value = false;
  }
}

function handleGlobalKeydown(event) {
  if (event.key === "Escape") {
    showNotifications.value = false;
    showProfileMenu.value = false;
    mobileNavOpen.value = false;
  }
}

// Initialize or teardown HelpBot based on authentication and route access.
watch(
  canUseHelpBot,
  () => {
    syncHelpBotLifecycle();
  },
  { immediate: true }
);

// Update HelpBot context when the current route or authenticated user changes.
watch(
  () => [route.fullPath, authStore.user?.id, authStore.user?.role],
  () => {
    showNotifications.value = false;
    showProfileMenu.value = false;
    mobileNavOpen.value = false;

    if (canUseHelpBot.value && helpbotInitialized.value) {
      notifyHelpBotContextChanged();
    }
  }
);

// Register global event listeners after the component mounts.
onMounted(() => {
  document.addEventListener("click", handleOutsideClick);
  document.addEventListener("keydown", handleGlobalKeydown);
});

// Clean up event listeners and HelpBot when the component is destroyed.
onBeforeUnmount(() => {
  document.removeEventListener("click", handleOutsideClick);
  document.removeEventListener("keydown", handleGlobalKeydown);

  teardownHelpBot();
});
</script>
