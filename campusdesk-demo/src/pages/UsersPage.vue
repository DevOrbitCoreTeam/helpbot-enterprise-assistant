<template>
  <div>
    <div v-if="error" class="notice-box danger" role="alert">{{ error }}</div>
    <div v-if="successMsg" class="notice-box success" role="status">{{ successMsg }}</div>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>User Accounts Directory</h3>
          <p class="card-subtitle">Manage student, professor, and administrative accounts.</p>
        </div>
        <div class="toolbar">
          <input
            v-model="search"
            type="search"
            class="erp-input erp-input-search"
            aria-label="Search users by name, email, or username"
            placeholder="Search name, email, username..."
            @input="debouncedLoadUsers"
          />
          <select
            v-model="roleFilter"
            class="erp-select erp-select-filter"
            aria-label="Filter users by role"
            @change="loadUsers"
          >
            <option value="">All Roles</option>
            <option value="student">Students</option>
            <option value="professor">Professors</option>
            <option value="hod">HOD</option>
          </select>
          <router-link class="btn btn-primary" to="/users/new">Add User</router-link>
        </div>
      </div>

      <div v-if="loading" class="loading-state" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>Loading user accounts...</span>
      </div>
      <div v-else-if="!users.length" class="empty-state">No user accounts match your filter.</div>
      <div v-else class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Full Name</th>
              <th>Username / Email</th>
              <th>Role</th>
              <th>Department</th>
              <th>Profile</th>
              <th>Account</th>
              <th class="col-action">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in users" :key="u.id">
              <td><span v-if="u.member_code" class="erp-code-pill">{{ u.member_code }}</span><span v-else>—</span></td>
              <td class="cell-primary">{{ u.full_name }}</td>
              <td>
                <div><code>{{ u.username }}</code></div>
                <div class="muted text-xs">{{ u.email }}</div>
              </td>
              <td class="capitalize">{{ u.role }}</td>
              <td>{{ u.department_name || "—" }}</td>
              <td><span class="erp-badge" :class="profileBadge(u.profile_status)">{{ u.profile_status }}</span></td>
              <td>
                <span class="erp-badge" :class="u.is_active ? 'erp-badge-success' : 'erp-badge-danger'">
                  {{ u.is_active ? "Active" : "Inactive" }}
                </span>
              </td>
              <td class="col-action">
                <div class="toolbar toolbar-end">
                  <router-link class="btn btn-sm" :to="`/users/${u.id}/edit`">Edit</router-link>
                  <button
                    v-if="u.id !== authStore.user?.id"
                    type="button"
                    class="btn btn-sm"
                    @click="toggleActive(u)"
                  >
                    {{ u.is_active ? "Deactivate" : "Activate" }}
                  </button>
                  <button
                    v-if="u.id !== authStore.user?.id"
                    type="button"
                    class="btn btn-sm btn-subtle-danger"
                    @click="openDeleteDialog(u)"
                  >
                    Delete
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <ConfirmDialog
      :open="Boolean(selectedUser)"
      title="Delete user account?"
      :description="selectedUser ? `Delete ${selectedUser.full_name} (${selectedUser.username})? This action is destructive.` : ''"
      confirm-label="Delete"
      :busy="dialogBusy"
      :error-message="dialogError"
      danger
      @confirm="deleteUser"
      @cancel="closeDeleteDialog"
    />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import { apiRequest } from "../services/api.js";
import { authStore } from "../services/authStore.js";

const users = ref([]);
const search = ref("");
const roleFilter = ref("");
const loading = ref(true);
const error = ref("");
const successMsg = ref("");
const selectedUser = ref(null);
const dialogBusy = ref(false);
const dialogError = ref("");
let searchTimer = null;

function profileBadge(st) {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

function debouncedLoadUsers() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    loadUsers();
  }, 220);
}

async function loadUsers() {
  loading.value = true;
  error.value = "";
  try {
    const params = new URLSearchParams();
    if (roleFilter.value) params.set("role", roleFilter.value);
    if (search.value.trim()) params.set("search", search.value.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";
    users.value = await apiRequest(`/api/users${qs}`);
  } catch (err) {
    error.value = err.message || "Could not load users.";
  } finally {
    loading.value = false;
  }
}

async function toggleActive(user) {
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/users/${user.id}`, {
      method: "PUT",
      body: JSON.stringify({ is_active: !user.is_active }),
    });
    successMsg.value = `Account "${user.username}" is now ${!user.is_active ? "Active" : "Inactive"}.`;
    await loadUsers();
  } catch (err) {
    error.value = err.message || "Could not update account status.";
  }
}

function openDeleteDialog(user) {
  if (dialogBusy.value) return;
  selectedUser.value = user;
  dialogError.value = "";
}

function closeDeleteDialog() {
  if (dialogBusy.value) return;
  selectedUser.value = null;
  dialogError.value = "";
}

async function deleteUser() {
  const user = selectedUser.value;
  if (!user || dialogBusy.value) return;
  dialogBusy.value = true;
  dialogError.value = "";
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/users/${user.id}`, { method: "DELETE" });
    successMsg.value = `Deleted account "${user.username}".`;
    selectedUser.value = null;
    await loadUsers();
  } catch (err) {
    const message = err.message || "Could not delete account.";
    error.value = message;
    dialogError.value = message;
  } finally {
    dialogBusy.value = false;
  }
}

onMounted(loadUsers);
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
});
</script>
