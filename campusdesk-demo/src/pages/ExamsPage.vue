<template>
  <div>
    <div v-if="error" class="notice-box danger" role="alert">{{ error }}</div>
    <div v-if="successMsg" class="notice-box success" role="status">{{ successMsg }}</div>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>{{ role === "student" ? "My Online Examinations" : "Online Examination Management" }}</h3>
          <p class="card-subtitle">
            {{ role === "student"
              ? "Start eligible exams, submit answers, and view released results."
              : "Create, publish, evaluate short-answer responses, and release student results." }}
          </p>
        </div>
        <router-link v-if="canManage" class="btn btn-primary" to="/exams/new">Create Examination</router-link>
      </div>

      <div v-if="loading" class="loading-state" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>Loading examinations...</span>
      </div>
      <div v-else-if="!exams.length" class="empty-state">No examinations found.</div>
      <div v-else class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Examination</th>
              <th>Course</th>
              <th>Duration</th>
              <th>Availability Window</th>
              <th v-if="role === 'student'">Status / Score</th>
              <th v-else>Published / Attempts</th>
              <th class="col-action">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in exams" :key="e.id">
              <td>
                <div class="cell-primary">{{ e.title }}</div>
                <div class="muted text-xs">{{ e.question_count }} questions · {{ e.professor_name }}</div>
              </td>
              <td><span class="erp-code-pill">{{ e.course_code }}</span></td>
              <td class="cell-nowrap">{{ e.duration_minutes }} min</td>
              <td class="cell-nowrap text-xs">
                <div>{{ (e.start_at || "").slice(0, 16).replace("T", " ") }}</div>
                <div class="muted text-xs">to {{ (e.end_at || "").slice(0, 16).replace("T", " ") }}</div>
              </td>
              <td v-if="role === 'student'">
                <span v-if="!e.attempt_status" class="erp-badge erp-badge-info">Not Started</span>
                <span v-else-if="e.attempt_status === 'InProgress'" class="erp-badge erp-badge-warning">In Progress</span>
                <span v-else-if="e.results_published" class="erp-badge erp-badge-success">
                  Score: {{ e.total_score }} / {{ e.max_score }}
                </span>
                <span v-else class="erp-badge erp-badge-neutral">Submitted (Pending Release)</span>
              </td>
              <td v-else>
                <span class="erp-badge" :class="e.is_published ? 'erp-badge-success' : 'erp-badge-neutral'">
                  {{ e.is_published ? "Published" : "Draft" }}
                </span>
                <span class="muted text-xs erp-inline-meta">{{ e.attempt_count }} attempts</span>
              </td>
              <td class="col-action">
                <div class="toolbar toolbar-end">
                  <router-link
                    v-if="role === 'student'"
                    class="btn btn-sm"
                    :class="!e.attempt_status || e.attempt_status === 'InProgress' ? 'btn-primary' : ''"
                    :to="`/exams/${e.id}/attempt`"
                  >
                    {{ !e.attempt_status ? "Start Exam" : (e.attempt_status === "InProgress" ? "Resume" : "View") }}
                  </router-link>
                  <template v-else>
                    <router-link class="btn btn-sm btn-primary" :to="`/exams/${e.id}/evaluate`">Evaluate</router-link>
                    <router-link class="btn btn-sm" :to="`/exams/${e.id}/edit`">Edit</router-link>
                    <button type="button" class="btn btn-sm btn-subtle-danger" @click="openDeleteDialog(e)">Delete</button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <ConfirmDialog
      :open="Boolean(selectedExam)"
      title="Delete examination?"
      :description="selectedExam ? `Delete examination ${selectedExam.title}?` : ''"
      confirm-label="Delete"
      :busy="dialogBusy"
      :error-message="dialogError"
      danger
      @confirm="deleteExam"
      @cancel="closeDeleteDialog"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import { apiRequest } from "../services/api.js";
import { authStore } from "../services/authStore.js";

const role = computed(() => authStore.user?.role || "student");
const canManage = computed(() => role.value === "hod" || role.value === "professor");

const exams = ref([]);
const loading = ref(true);
const error = ref("");
const successMsg = ref("");
const selectedExam = ref(null);
const dialogBusy = ref(false);
const dialogError = ref("");

async function loadExams() {
  loading.value = true;
  error.value = "";
  try {
    exams.value = await apiRequest("/api/exams");
  } catch (err) {
    error.value = err.message || "Could not load examinations.";
  } finally {
    loading.value = false;
  }
}

function openDeleteDialog(exam) {
  if (dialogBusy.value) return;
  selectedExam.value = exam;
  dialogError.value = "";
}

function closeDeleteDialog() {
  if (dialogBusy.value) return;
  selectedExam.value = null;
  dialogError.value = "";
}

async function deleteExam() {
  const exam = selectedExam.value;
  if (!exam || dialogBusy.value) return;
  dialogBusy.value = true;
  dialogError.value = "";
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/exams/${exam.id}`, { method: "DELETE" });
    successMsg.value = `Deleted "${exam.title}".`;
    selectedExam.value = null;
    await loadExams();
  } catch (err) {
    const message = err.message || "Could not delete examination.";
    error.value = message;
    dialogError.value = message;
  } finally {
    dialogBusy.value = false;
  }
}

onMounted(loadExams);
</script>
