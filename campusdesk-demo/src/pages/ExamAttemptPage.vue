<template>
  <div>
    <div v-if="error" class="notice-box danger" role="alert">{{ error }}</div>
    <div v-if="successMsg" class="notice-box success" role="status">{{ successMsg }}</div>
    <div v-if="loading" class="loading-state" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>
      <span>Loading examination session...</span>
    </div>

    <template v-else-if="exam">
      <section class="card">
        <div class="card-header">
          <div>
            <h3><span class="erp-code-pill">{{ exam.course_code }}</span> {{ exam.title }}</h3>
            <p class="card-subtitle">Duration: {{ exam.duration_minutes }} min · {{ exam.questions.length }} Questions</p>
          </div>
          <router-link class="btn btn-sm" to="/exams">Back to Exams</router-link>
        </div>

        <p v-if="exam.instructions" class="notice-box">{{ exam.instructions }}</p>

        <!-- Not started yet -->
        <div v-if="!exam.my_attempt">
          <button type="button" class="btn btn-primary" :disabled="starting" @click="startAttempt">
            {{ starting ? "Starting..." : "Start Examination Attempt" }}
          </button>
        </div>

        <!-- Already submitted -->
        <div v-else-if="exam.my_attempt.status !== 'InProgress'">
          <div class="notice-box success" role="status">
            <strong>Attempt Submitted:</strong> Status is <strong>{{ exam.my_attempt.status }}</strong>.
            <template v-if="exam.results_published">
              Final Score: <strong>{{ exam.my_attempt.total_score }} / {{ exam.my_attempt.max_score }}</strong>.
            </template>
            <template v-else>
              Results will appear here once released by your professor.
            </template>
          </div>

          <div v-if="exam.results_published" class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Question</th><th>Your Answer</th><th class="col-numeric">Marks</th><th>Feedback</th></tr></thead>
              <tbody>
                <tr v-for="q in exam.questions" :key="q.id">
                  <td>{{ q.prompt }}</td>
                  <td>{{ findAnswer(q.id)?.answer_text || "—" }}</td>
                  <td class="col-numeric">{{ findAnswer(q.id)?.marks_awarded ?? 0 }} / {{ q.marks }}</td>
                  <td>{{ findAnswer(q.id)?.feedback || "—" }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Active Examination Interface -->
        <div v-else>
          <div class="toolbar erp-q-nav" role="navigation" aria-label="Question navigator">
            <button
              v-for="(q, idx) in exam.questions"
              :key="q.id"
              type="button"
              class="btn btn-sm"
              :class="idx === activeIndex ? 'btn-primary' : ''"
              @click="activeIndex = idx"
            >
              Q{{ idx + 1 }} {{ answers[q.id] ? "✓" : "" }}
            </button>
          </div>

          <div v-if="currentQuestion" class="card-subtle">
            <div class="card-header">
              <strong>Question {{ activeIndex + 1 }} of {{ exam.questions.length }}</strong>
              <span class="erp-badge erp-badge-info">{{ currentQuestion.marks }} Marks</span>
            </div>
            <p class="erp-question-prompt">{{ currentQuestion.prompt }}</p>

            <div v-if="currentQuestion.question_type === 'mcq' || currentQuestion.question_type === 'true_false'">
              <label
                v-for="opt in currentQuestion.options"
                :key="opt"
                class="exam-option-card"
                :class="{ 'is-selected': answers[currentQuestion.id] === opt }"
              >
                <input v-model="answers[currentQuestion.id]" type="radio" :name="`q-${currentQuestion.id}`" :value="opt" />
                <span>{{ opt }}</span>
              </label>
            </div>
            <div v-else>
              <textarea
                v-model="answers[currentQuestion.id]"
                class="erp-textarea"
                placeholder="Write your short answer here..."
              ></textarea>
            </div>
          </div>

          <div class="erp-form-actions erp-form-actions-between">
            <div class="toolbar">
              <button type="button" class="btn" :disabled="activeIndex === 0" @click="activeIndex--">Previous</button>
              <button
                type="button"
                class="btn"
                :disabled="activeIndex >= exam.questions.length - 1"
                @click="activeIndex++"
              >
                Next
              </button>
              <button type="button" class="btn" :disabled="saving" @click="saveProgress">
                {{ saving ? "Saving..." : "Save Progress" }}
              </button>
            </div>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="submitting"
              @click="submitDialogOpen = true"
            >
              Submit Final Examination
            </button>
          </div>
        </div>
      </section>
    </template>

    <ConfirmDialog
      :open="submitDialogOpen"
      title="Submit final examination?"
      description="Your answers will be submitted and cannot be modified afterward."
      confirm-label="Submit"
      loading-text="Submitting..."
      :busy="submitting"
      :error-message="dialogError"
      danger
      @confirm="submitExam"
      @cancel="closeSubmitDialog"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute } from "vue-router";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import { apiRequest } from "../services/api.js";
import { authStore } from "../services/authStore.js";

const route = useRoute();
const exam = ref(null);
const loading = ref(true);
const starting = ref(false);
const saving = ref(false);
const submitting = ref(false);
const error = ref("");
const successMsg = ref("");
const submitDialogOpen = ref(false);
const dialogError = ref("");
const activeIndex = ref(0);
const answers = reactive({});

const currentQuestion = computed(() => exam.value?.questions?.[activeIndex.value] || null);

function findAnswer(qid) {
  return (exam.value?.my_attempt?.answers || []).find((a) => a.question_id === qid);
}

async function loadExam() {
  loading.value = true;
  error.value = "";
  try {
    const data = await apiRequest(`/api/exams/${route.params.id}`);
    exam.value = data;
    for (const q of data.questions || []) {
      const saved = (data.my_attempt?.answers || []).find((a) => a.question_id === q.id);
      answers[q.id] = saved ? saved.answer_text : "";
    }
  } catch (err) {
    error.value = err.message || "Could not load examination.";
  } finally {
    loading.value = false;
  }
}

async function startAttempt() {
  starting.value = true;
  error.value = "";
  try {
    await apiRequest(`/api/exams/${route.params.id}/start`, { method: "POST" });
    await loadExam();
  } catch (err) {
    error.value = err.message || "Could not start examination.";
  } finally {
    starting.value = false;
  }
}

async function saveProgress() {
  saving.value = true;
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/exams/${route.params.id}/save-progress`, {
      method: "PUT",
      body: JSON.stringify({ answers }),
    });
    successMsg.value = "Examination progress saved.";
  } catch (err) {
    error.value = err.message || "Could not save progress.";
  } finally {
    saving.value = false;
  }
}

async function submitExam() {
  if (submitting.value) return;
  submitting.value = true;
  dialogError.value = "";
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/exams/${route.params.id}/submit`, {
      method: "POST",
      body: JSON.stringify({ answers }),
    });
    successMsg.value = "Examination submitted successfully.";
    submitDialogOpen.value = false;
    await loadExam();
    await authStore.refreshNotifications();
  } catch (err) {
    const message = err.message || "Submission failed.";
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

onMounted(loadExam);
</script>
