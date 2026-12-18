<template>
  <div>
    <div v-if="error" class="notice-box danger" role="alert">{{ error }}</div>
    <div v-if="successMsg" class="notice-box success" role="status">{{ successMsg }}</div>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Academic Library &amp; Study Materials</h3>
          <p class="card-subtitle">
            {{ canManage ? "Upload, update, or remove PDF study materials." : "Read-only access to departmental PDF books and guides." }}
          </p>
        </div>
        <div class="toolbar">
          <input
            v-model="search"
            type="search"
            class="erp-input erp-input-search"
            aria-label="Search library materials by title or subject"
            placeholder="Search title or subject..."
            @input="debouncedLoadBooks"
          />
          <router-link v-if="canManage" class="btn btn-primary" to="/library/upload">Upload PDF</router-link>
        </div>
      </div>

      <div v-if="loading" class="loading-state" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>Loading library materials...</span>
      </div>
      <div v-else-if="!books.length" class="empty-state">No library materials found.</div>
      <div v-else class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Book / Document Title</th>
              <th>Subject</th>
              <th>Uploaded By</th>
              <th>Date</th>
              <th class="col-action">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in books" :key="b.id">
              <td>
                <div class="cell-primary">{{ b.title }}</div>
                <div class="muted text-xs">{{ b.description || b.file_name }}</div>
              </td>
              <td><span class="erp-badge erp-badge-info">{{ b.subject }}</span></td>
              <td>{{ b.uploaded_by_name }}</td>
              <td class="cell-nowrap">{{ (b.created_at || "").slice(0, 10) }}</td>
              <td class="col-action">
                <div class="toolbar toolbar-end">
                  <button type="button" class="btn btn-sm btn-primary" @click="openViewer(b)">View PDF</button>
                  <a class="btn btn-sm" :href="buildLibraryPdfUrl(b.id, true)">Download</a>
                  <router-link v-if="canManageBook(b)" class="btn btn-sm" :to="`/library/${b.id}/edit`">Edit</router-link>
                  <button
                    v-if="canManageBook(b)"
                    type="button"
                    class="btn btn-sm btn-subtle-danger"
                    @click="openDeleteDialog(b)"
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
      :open="Boolean(selectedBook)"
      title="Delete library material?"
      :description="selectedBook ? `Delete ${selectedBook.title} from the library?` : ''"
      confirm-label="Delete"
      :busy="dialogBusy"
      :error-message="dialogError"
      danger
      @confirm="deleteBook"
      @cancel="closeDeleteDialog"
    />

    <!-- Inline PDF Viewer Modal -->
    <div
      v-if="viewingBook"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="viewingBook.title"
      @click.self="viewingBook = null"
    >
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <strong>{{ viewingBook.title }}</strong>
            <span class="muted text-xs erp-inline-meta">{{ viewingBook.file_name }}</span>
          </div>
          <div class="toolbar">
            <a class="btn btn-sm" :href="buildLibraryPdfUrl(viewingBook.id, true)">Download PDF</a>
            <button type="button" class="btn btn-sm btn-primary" @click="viewingBook = null">Close</button>
          </div>
        </div>
        <div class="modal-body">
          <iframe
            class="pdf-frame"
            :src="buildLibraryPdfUrl(viewingBook.id, false)"
            :title="viewingBook.title"
          ></iframe>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import { apiRequest, buildLibraryPdfUrl } from "../services/api.js";
import { authStore } from "../services/authStore.js";

const role = computed(() => authStore.user?.role || "student");
const canManage = computed(() => role.value === "hod" || role.value === "professor");

const books = ref([]);
const search = ref("");
const loading = ref(true);
const error = ref("");
const successMsg = ref("");
const viewingBook = ref(null);
const selectedBook = ref(null);
const dialogBusy = ref(false);
const dialogError = ref("");
let searchTimer = null;

function canManageBook(book) {
  if (role.value === "hod") return true;
  if (role.value === "professor") return book.uploaded_by === authStore.user?.id;
  return false;
}

function debouncedLoadBooks() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    loadBooks();
  }, 220);
}

async function loadBooks() {
  loading.value = true;
  error.value = "";
  try {
    const qs = search.value.trim() ? `?search=${encodeURIComponent(search.value.trim())}` : "";
    books.value = await apiRequest(`/api/library${qs}`);
  } catch (err) {
    error.value = err.message || "Could not load library catalog.";
  } finally {
    loading.value = false;
  }
}

function openViewer(book) {
  viewingBook.value = book;
}

function handleKeydown(event) {
  if (event.key === "Escape" && viewingBook.value) {
    viewingBook.value = null;
  }
}

function openDeleteDialog(book) {
  if (dialogBusy.value) return;
  selectedBook.value = book;
  dialogError.value = "";
}

function closeDeleteDialog() {
  if (dialogBusy.value) return;
  selectedBook.value = null;
  dialogError.value = "";
}

async function deleteBook() {
  const book = selectedBook.value;
  if (!book || dialogBusy.value) return;
  dialogBusy.value = true;
  dialogError.value = "";
  error.value = "";
  successMsg.value = "";
  try {
    await apiRequest(`/api/library/${book.id}`, { method: "DELETE" });
    successMsg.value = `Removed "${book.title}".`;
    selectedBook.value = null;
    await loadBooks();
  } catch (err) {
    const message = err.message || "Delete failed.";
    error.value = message;
    dialogError.value = message;
  } finally {
    dialogBusy.value = false;
  }
}

onMounted(() => {
  loadBooks();
  document.addEventListener("keydown", handleKeydown);
});

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
  document.removeEventListener("keydown", handleKeydown);
});
</script>
