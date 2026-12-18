<template>
  <Teleport to="body">
    <div v-if="open" class="confirm-dialog-backdrop" @click.self="requestCancel">
      <section
        ref="dialogElement"
        class="confirm-dialog"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        :aria-labelledby="titleId"
        :aria-describedby="descriptionId"
        :aria-busy="busy"
      >
        <header class="confirm-dialog-header">
          <h2 :id="titleId" class="confirm-dialog-title">{{ title }}</h2>
        </header>

        <form novalidate @submit.prevent="requestConfirm">
          <div class="confirm-dialog-content">
            <p :id="descriptionId" class="confirm-dialog-description">{{ description }}</p>
            <slot />
            <p v-if="errorMessage" class="confirm-dialog-error" role="alert">{{ errorMessage }}</p>
            <div v-if="busy" class="confirm-dialog-loading" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true"></span>
              <span>{{ loadingText }}</span>
            </div>
          </div>

          <footer class="confirm-dialog-actions">
            <button
              type="button"
              class="btn"
              :data-dialog-initial-focus="initialFocus === 'cancel' ? '' : null"
              :disabled="busy"
              @click="requestCancel"
            >
              {{ cancelLabel }}
            </button>
            <button
              type="submit"
              class="btn"
              :class="danger ? 'btn-danger' : 'btn-primary'"
              :data-dialog-initial-focus="initialFocus === 'confirm' ? '' : null"
              :disabled="busy"
            >
              {{ busy ? loadingText : confirmLabel }}
            </button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { getCurrentInstance, nextTick, onBeforeUnmount, ref, watch } from "vue";

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  description: { type: String, required: true },
  confirmLabel: { type: String, default: "Confirm" },
  cancelLabel: { type: String, default: "Cancel" },
  loadingText: { type: String, default: "Working..." },
  initialFocus: { type: String, default: "cancel" },
  danger: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  errorMessage: { type: String, default: "" },
});

const emit = defineEmits(["confirm", "cancel"]);
const dialogElement = ref(null);
const instanceId = getCurrentInstance()?.uid ?? "dialog";
const titleId = `confirm-dialog-title-${instanceId}`;
const descriptionId = `confirm-dialog-description-${instanceId}`;
let returnFocusElement = null;
let appRoot = null;
let appRootWasInert = false;

function getFocusableElements() {
  if (!dialogElement.value) return [];
  return [...dialogElement.value.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((element) => element.getClientRects().length > 0);
}

function focusInitialElement() {
  const preferred = dialogElement.value?.querySelector("[data-dialog-initial-focus]");
  const fallback = dialogElement.value?.querySelector("button:not([disabled])");
  (preferred || fallback || dialogElement.value)?.focus();
}

function handleKeydown(event) {
  if (!props.open) return;

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    requestCancel();
    return;
  }

  if (event.key !== "Tab") return;
  const focusable = getFocusableElements();
  if (!focusable.length) {
    event.preventDefault();
    dialogElement.value?.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !dialogElement.value?.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !dialogElement.value?.contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
}

function handleFocusIn(event) {
  if (props.open && dialogElement.value && !dialogElement.value.contains(event.target)) {
    focusInitialElement();
  }
}

function requestConfirm() {
  if (!props.busy) emit("confirm");
}

function requestCancel() {
  if (!props.busy) emit("cancel");
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      returnFocusElement = document.activeElement;
      appRoot = document.getElementById("app");
      if (appRoot) {
        appRootWasInert = appRoot.inert;
        appRoot.inert = true;
      }
      await nextTick();
      if (!props.open) return;
      focusInitialElement();
      document.addEventListener("keydown", handleKeydown);
      document.addEventListener("focusin", handleFocusIn);
      return;
    }

    document.removeEventListener("keydown", handleKeydown);
    document.removeEventListener("focusin", handleFocusIn);
    if (appRoot) appRoot.inert = appRootWasInert;
    appRoot = null;
    await nextTick();
    if (returnFocusElement?.isConnected) returnFocusElement.focus();
    returnFocusElement = null;
  },
  { flush: "post" }
);

onBeforeUnmount(() => {
  document.removeEventListener("keydown", handleKeydown);
  document.removeEventListener("focusin", handleFocusIn);
  if (appRoot) appRoot.inert = appRootWasInert;
  if (returnFocusElement?.isConnected) returnFocusElement.focus();
});
</script>
