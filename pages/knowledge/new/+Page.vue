<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center gap-3">
      <a href="/knowledge" class="text-muted-foreground hover:text-foreground">
        <ArrowLeft class="size-5" />
      </a>
      <h1 class="text-2xl font-bold tracking-tight">Nieuwe thread</h1>
    </div>

    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium">Titel</label>
        <Input v-model="title" placeholder="Bijv. 'Hoe de frituur op te starten'" />
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium">Tags <span class="font-normal text-muted-foreground">(komma-gescheiden)</span></label>
        <Input v-model="tagsInput" placeholder="bijv. frituur, opstarten, machines" />
      </div>

      <div class="flex flex-col gap-1.5">
        <div class="flex items-center justify-between">
          <label class="text-sm font-medium">Inhoud <span class="font-normal text-muted-foreground">(markdown)</span></label>
          <div class="flex gap-1 rounded-md border p-0.5 text-xs">
            <button
              type="button"
              class="rounded px-2 py-1"
              :class="mode === 'edit' ? 'bg-muted font-medium' : 'text-muted-foreground'"
              @click="mode = 'edit'"
            >
              Bewerken
            </button>
            <button
              type="button"
              class="rounded px-2 py-1"
              :class="mode === 'preview' ? 'bg-muted font-medium' : 'text-muted-foreground'"
              @click="mode = 'preview'"
            >
              Voorbeeld
            </button>
          </div>
        </div>
        <Textarea
          v-if="mode === 'edit'"
          v-model="content"
          placeholder="Schrijf hier je kennis op in markdown…"
          class="min-h-[360px] font-mono text-sm"
        />
        <div v-else class="markdown-body min-h-[360px] rounded-md border bg-card p-4" v-html="renderedContent" />
      </div>

      <p v-if="error" class="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        {{ error }}
      </p>

      <div class="flex justify-end gap-2">
        <Button variant="outline" as-child>
          <a href="/knowledge">Annuleren</a>
        </Button>
        <Button :disabled="!title.trim() || saving" @click="save">
          {{ saving ? "Opslaan…" : "Opslaan" }}
        </Button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowLeft } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/lib/useAuth";
import { renderMarkdown } from "@/lib/markdown";

const { currentUser } = useAuth();

const title = ref("");
const tagsInput = ref("");
const content = ref("");
const mode = ref<"edit" | "preview">("edit");
const saving = ref(false);
const error = ref("");

const renderedContent = computed(() => renderMarkdown(content.value));

async function save() {
  if (!title.value.trim() || saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const res = await apiFetch("/api/threads", {
      method: "POST",
      body: JSON.stringify({
        title: title.value,
        content: content.value,
        tags: tagsInput.value.split(",").map((t) => t.trim()),
        authorName: currentUser.value?.displayName ?? currentUser.value?.email ?? "",
      }),
    });
    if (!res.ok) {
      error.value = `Kon de thread niet opslaan (${res.status}).`;
      return;
    }
    const created = (await res.json()) as { id: string };
    window.location.href = `/knowledge/${created.id}`;
  } catch {
    error.value = "Kon de thread niet opslaan.";
  } finally {
    saving.value = false;
  }
}
</script>
