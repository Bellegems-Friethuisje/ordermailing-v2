<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Kennisbank</h1>
        <p class="text-sm text-muted-foreground">Zoek op woord of tag, of schrijf een nieuwe thread.</p>
      </div>
      <Button as-child>
        <a href="/knowledge/new">
          <Plus class="size-4" />
          Nieuwe thread
        </a>
      </Button>
    </div>

    <div class="relative mx-auto w-full max-w-md">
      <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="query" placeholder="Zoek op titel, tag of inhoud…" class="pl-9" />
    </div>

    <div v-if="allTags.length > 0" class="flex flex-wrap gap-1.5">
      <button
        v-for="tag in allTags"
        :key="tag"
        type="button"
        class="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
        :class="
          activeTag === tag
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-background hover:bg-muted'
        "
        @click="activeTag = activeTag === tag ? '' : tag"
      >
        {{ tag }}
      </button>
    </div>

    <p v-if="error" class="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      {{ error }}
    </p>

    <div v-if="loading" class="flex flex-col gap-2">
      <div v-for="i in 4" :key="i" class="h-20 animate-pulse rounded-lg bg-muted" />
    </div>

    <p v-else-if="filtered.length === 0" class="py-12 text-center text-sm text-muted-foreground">
      {{ threads.length === 0 ? "Nog geen threads — maak de eerste aan." : "Niets gevonden voor deze zoekopdracht." }}
    </p>

    <div v-else class="flex flex-col gap-3">
      <a
        v-for="t in filtered"
        :key="t.id"
        :href="`/knowledge/${t.id}`"
        class="rounded-lg border bg-card p-4 transition-colors hover:bg-muted/40"
      >
        <div class="flex items-start justify-between gap-3">
          <p class="font-semibold">{{ t.title }}</p>
          <span class="shrink-0 text-xs text-muted-foreground">{{ formatDate(t.updatedAt) }}</span>
        </div>
        <p v-if="t.excerpt" class="mt-1 line-clamp-2 text-sm text-muted-foreground">{{ t.excerpt }}</p>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge v-for="tag in t.tags" :key="tag" variant="secondary" class="text-xs">{{ tag }}</Badge>
          <span v-if="t.authorName" class="ml-auto text-xs text-muted-foreground">door {{ t.authorName }}</span>
        </div>
      </a>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Plus, Search } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/lib/useAuth";

interface ThreadListItem {
  id: string;
  title: string;
  tags: string[];
  excerpt: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

const { loading: authLoading } = useAuth();

const threads = ref<ThreadListItem[]>([]);
const loading = ref(true);
const error = ref("");
const query = ref("");
const activeTag = ref("");

async function fetchThreads() {
  loading.value = true;
  error.value = "";
  try {
    const res = await apiFetch("/api/threads");
    if (!res.ok) {
      error.value = `Kon de threads niet laden (${res.status}).`;
      return;
    }
    threads.value = (await res.json()) as ThreadListItem[];
  } catch {
    error.value = "Kon de threads niet laden.";
  } finally {
    loading.value = false;
  }
}

watch(
  authLoading,
  (isLoading) => {
    if (!isLoading) fetchThreads();
  },
  { immediate: true },
);

const allTags = computed(() => {
  const seen = new Set<string>();
  for (const t of threads.value) for (const tag of t.tags) seen.add(tag);
  return [...seen].sort();
});

const filtered = computed(() => {
  let rows = threads.value;
  if (activeTag.value) rows = rows.filter((t) => t.tags.includes(activeTag.value));
  const q = query.value.trim().toLowerCase();
  if (q) {
    rows = rows.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.excerpt.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.includes(q)),
    );
  }
  return rows;
});

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}
</script>
