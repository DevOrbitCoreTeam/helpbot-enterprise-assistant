<template>
  <div>
    <div v-if="error" class="notice-box danger" role="alert">{{ error }}</div>
    <div v-if="successMsg" class="notice-box success" role="status">{{ successMsg }}</div>
    <div v-if="loading" class="loading-state" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>
      <span>Loading profile...</span>
    </div>

    <template v-else-if="profile">
      <div v-if="profile.status === 'Rejected'" class="notice-box danger" role="alert">
        <strong>Profile Returned for Revision:</strong>
        {{ profile.rejection_reason || "Please review your details and resubmit to the office." }}
      </div>
      <div v-else-if="profile.status === 'Submitted'" class="notice-box warning" role="status">
        Your profile has been submitted to the HOD Office and is currently locked while under review.
      </div>
      <div v-else-if="profile.status === 'Approved' && profile.profile_type !== 'hod'" class="notice-box success" role="status">
        Your profile is approved and locked. Contact the HOD office if reopening is required.
      </div>

      <section class="card">
        <div class="card-header">
          <div>
            <h3>{{ profile.full_name }}</h3>
            <p class="card-subtitle">{{ profile.email }} · {{ profile.department_name || "General Administration" }}</p>
          </div>
          <div class="toolbar">
            <span class="erp-badge" :class="statusClass(profile.status)">{{ profile.status }}</span>
            <router-link
              v-if="profile.is_editable"
              class="btn btn-sm"
              to="/profile/edit"
            >
              Edit Profile
            </router-link>
            <button
              v-if="profile.is_editable && profile.profile_type !== 'hod'"
              type="button"
              class="btn btn-sm btn-primary"
              :disabled="submitting"
              @click="submitDialogOpen = true"
            >
              {{ submitting ? "Submitting..." : "Submit to Office" }}
            </button>
          </div>
        </div>

        <dl class="erp-kv-list">
          <div class="erp-kv-row">
            <dt>Username</dt>
            <dd><code>{{ profile.username }}</code></dd>
          </div>
          <div class="erp-kv-row">
            <dt>Role</dt>
            <dd class="capitalize">{{ profile.role }}</dd>
          </div>
          <template v-if="profile.profile_type === 'student'">
            <div class="erp-kv-row"><dt>Student ID</dt><dd><span class="erp-code-pill">{{ profile.student_code }}</span></dd></div>
            <div class="erp-kv-row"><dt>Program</dt><dd>{{ profile.program || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Academic Year</dt><dd>{{ profile.academic_year || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Phone</dt><dd>{{ profile.phone || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Address</dt><dd>{{ profile.address || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Guardian Contact</dt><dd>{{ profile.guardian_contact || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Bio</dt><dd>{{ profile.bio || "—" }}</dd></div>
          </template>
          <template v-else-if="profile.profile_type === 'professor'">
            <div class="erp-kv-row"><dt>Professor ID</dt><dd><span class="erp-code-pill">{{ profile.professor_code }}</span></dd></div>
            <div class="erp-kv-row"><dt>Designation</dt><dd>{{ profile.designation || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Qualification</dt><dd>{{ profile.qualification || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Specialization</dt><dd>{{ profile.specialization || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Phone</dt><dd>{{ profile.phone || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Office Location</dt><dd>{{ profile.office_location || "Not specified" }}</dd></div>
            <div class="erp-kv-row"><dt>Bio</dt><dd>{{ profile.bio || "—" }}</dd></div>
          </template>
        </dl>
      </section>

      <section v-if="profile.assigned_courses?.length" class="card">
        <div class="card-header"><h3>Assigned Courses</h3></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>Course Name</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="c in profile.assigned_courses" :key="c.id">
                <td><span class="erp-code-pill">{{ c.code }}</span></td>
                <td class="cell-primary">{{ c.name }}</td>
                <td><span class="erp-badge erp-badge-info">{{ c.status }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="profile.history?.length" class="card">
        <div class="card-header"><h3>Verification History</h3></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Action</th><th>Actor</th><th>Notes</th><th>Timestamp</th></tr></thead>
            <tbody>
              <tr v-for="h in profile.history" :key="h.id">
                <td><span class="erp-badge" :class="statusClass(h.action)">{{ h.action }}</span></td>
                <td>{{ h.actor_name || "System" }}</td>
                <td>{{ h.reason || "—" }}</td>
                <td class="cell-nowrap">{{ h.created_at }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <ConfirmDialog
      :open="submitDialogOpen"
      title="Submit profile to the HOD office?"
      description="Your profile will be locked while it is under review."
      confirm-label="Submit"
      loading-text="Submitting..."
      :busy="submitting"
      :error-message="dialogError"
      @confirm="submitToOffice"
      @cancel="closeSubmitDialog"
    />
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import { apiRequest } from "../services/api.js";
import { authStore } from "../services/authStore.js";

const profile = ref(null);
const loading = ref(true);
const submitting = ref(false);
const error = ref("");
const successMsg = ref("");
const submitDialogOpen = ref(false);
const dialogError = ref("");

function statusClass(st) {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

async function loadProfile() {
  loading.value = true;
  error.value = "";
  try {
    profile.value = await apiRequest("/api/profiles/me");
  } catch (err) {
    error.value = err.message || "Could not load profile.";
  } finally {
    loading.value = false;
  }
}

async function submitToOffice() {
  if (submitting.value) return;
  submitting.value = true;
  dialogError.value = "";
  error.value = "";
  successMsg.value = "";
  try {
    profile.value = await apiRequest("/api/profiles/me/submit", { method: "POST" });
    successMsg.value = "Profile submitted to the HOD office and locked for verification.";
    submitDialogOpen.value = false;
    await authStore.refreshNotifications();
  } catch (err) {
    const message = err.message || "Unable to submit profile.";
    error.value = message;
    dialogError.value = message;
  } finally {
    submitting.value = false;
  }
}

function closeSubmitDialog() {
  if (submitting.value) return;
  submitDialogOpen.value = false;
  dialogError.value = "";
}

onMounted(loadProfile);
</script>
