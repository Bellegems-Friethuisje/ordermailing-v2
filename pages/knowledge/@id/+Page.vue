<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center gap-3">
      <a href="/knowledge" class="text-muted-foreground hover:text-foreground">
        <ArrowLeft class="size-5" />
      </a>
      <h1 v-if="mode === 'view'" class="min-w-0 truncate text-2xl font-bold tracking-tight">
        {{ thread?.title }}
      </h1>
      <Input v-else v-model="editTitle" class="max-w-md text-xl font-bold" />
      <div class="ml-auto flex gap-2">
        <template v-if="mode === 'view'">
          <Button variant="outline" @click="startEdit">
            <Pencil class="size-4" />
            Bewerken
          </Button>
          <Button variant="outline" class="text-destructive hover:text-destructive" @click="deleteOpen = true">
            <Trash2 class="size-4" />
            Verwijderen
          </Button>
        </template>
        <template v-else>
          <Button variant="outline" @click="cancelEdit">Annuleren</Button>
          <Button :disabled="saving || !editTitle.trim()" @click="save">{{ saving ? "Opslaan…" : "Opslaan" }}</Button>
        </template>
      </div>
    </div>

    <p v-if="error" class="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      {{ error }}
    </p>

    <div v-if="loading" class="flex flex-col gap-2">
      <div class="h-6 w-1/3 animate-pulse rounded bg-muted" />
      <div v-for="i in 4" :key="i" class="h-4 animate-pulse rounded bg-muted" />
    </div>

    <template v-else-if="thread">
      <!-- ─── View mode ──────────────────────────────────────────────────────── -->
      <template v-if="mode === 'view'">
        <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span v-if="thread.authorName">door {{ thread.authorName }}</span>
          <span>· aangemaakt {{ formatDate(thread.createdAt) }}</span>
          <span v-if="thread.updatedAt !== thread.createdAt">· bewerkt {{ formatDate(thread.updatedAt) }}</span>
        </div>
        <div v-if="thread.tags.length" class="flex flex-wrap gap-1.5">
          <Badge v-for="tag in thread.tags" :key="tag" variant="secondary">{{ tag }}</Badge>
        </div>
        <div class="markdown-body" v-html="renderedContent" />
      </template>

      <!-- ─── Edit mode ──────────────────────────────────────────────────────── -->
      <template v-else>
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium"
            >Tags <span class="font-normal text-muted-foreground">(komma-gescheiden)</span></label
          >
          <Input v-model="editTagsInput" placeholder="bijv. frituur, opstarten, machines" />
        </div>

        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between">
            <label class="text-sm font-medium">Inhoud <span class="font-normal text-muted-foreground">(markdown)</span></label>
            <div class="flex gap-1 rounded-md border p-0.5 text-xs">
              <button
                type="button"
                class="rounded px-2 py-1"
                :class="editViewMode === 'edit' ? 'bg-muted font-medium' : 'text-muted-foreground'"
                @click="editViewMode = 'edit'"
              >
                Bewerken
              </button>
              <button
                type="button"
                class="rounded px-2 py-1"
                :class="editViewMode === 'preview' ? 'bg-muted font-medium' : 'text-muted-foreground'"
                @click="editViewMode = 'preview'"
              >
                Voorbeeld
              </button>
            </div>
          </div>
          <Textarea
            v-if="editViewMode === 'edit'"
            v-model="editContent"
            class="min-h-[360px] font-mono text-sm"
          />
          <div v-else class="markdown-body min-h-[360px] rounded-md border bg-card p-4" v-html="editRenderedContent" />
        </div>
      </template>
    </template>

    <!-- Delete confirm dialog -->
    <Dialog v-model:open="deleteOpen">
      <DialogContent class="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Thread verwijderen?</DialogTitle>
          <DialogDescription>
            <span class="font-medium text-foreground">{{ thread?.title }}</span> wordt definitief verwijderd. Dit kan
            niet ongedaan gemaakt worden.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" :disabled="deleting" @click="deleteOpen = false">Annuleren</Button>
          <Button variant="destructive" :disabled="deleting" @click="executeDelete">
            {{ deleting ? "Verwijderen…" : "Verwijderen" }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import { ArrowLeft, Pencil, Trash2 } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/lib/useAuth";
import { renderMarkdown } from "@/lib/markdown";

interface Thread {
  id: string;
  title: string;
  content: string;
  tags: string[];
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

const pageContext = usePageContext();
const threadId = computed(() => (pageContext.routeParams as any)?.id as string);

const { loading: authLoading } = useAuth();

const thread = ref<Thread | null>(null);
const loading = ref(true);
const saving = ref(false);
const error = ref("");
const mode = ref<"view" | "edit">("view");

const editTitle = ref("");
const editTagsInput = ref("");
const editContent = ref("");
const editViewMode = ref<"edit" | "preview">("edit");

const renderedContent = computed(() => renderMarkdown(thread.value?.content ?? ""));
const editRenderedContent = computed(() => renderMarkdown(editContent.value));

async function fetchThread() {
  loading.value = true;
  error.value = "";
  try {
    const res = await apiFetch(`/api/threads/${threadId.value}`);
    if (!res.ok) {
      error.value = res.status === 404 ? "Deze thread bestaat niet (meer)." : `Kon de thread niet laden (${res.status}).`;
      return;
    }
    thread.value = (await res.json()) as Thread;
  } catch {
    error.value = "Kon de thread niet laden.";
  } finally {
    loading.value = false;
  }
}

watch(
  authLoading,
  (isLoading) => {
    if (!isLoading) fetchThread();
  },
  { immediate: true },
);

function startEdit() {
  if (!thread.value) return;
  editTitle.value = thread.value.title;
  editTagsInput.value = thread.value.tags.join(", ");
  editContent.value = thread.value.content;
  editViewMode.value = "edit";
  mode.value = "edit";
}

function cancelEdit() {
  mode.value = "view";
}

async function save() {
  if (!thread.value || !editTitle.value.trim() || saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const res = await apiFetch(`/api/threads/${thread.value.id}`, {
      method: "PUT",
      body: JSON.stringify({
        title: editTitle.value,
        content: editContent.value,
        tags: editTagsInput.value.split(","),
      }),
    });
    if (!res.ok) {
      error.value = `Kon de thread niet opslaan (${res.status}).`;
      return;
    }
    thread.value = (await res.json()) as Thread;
    mode.value = "view";
  } catch {
    error.value = "Kon de thread niet opslaan.";
  } finally {
    saving.value = false;
  }
}

const deleteOpen = ref(false);
const deleting = ref(false);

async function executeDelete() {
  if (!thread.value || deleting.value) return;
  deleting.value = true;
  try {
    const res = await apiFetch(`/api/threads/${thread.value.id}`, { method: "DELETE" });
    if (!res.ok) {
      error.value = `Kon de thread niet verwijderen (${res.status}).`;
      return;
    }
    window.location.href = "/knowledge";
  } catch {
    error.value = "Kon de thread niet verwijderen.";
  } finally {
    deleting.value = false;
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}
</script>
