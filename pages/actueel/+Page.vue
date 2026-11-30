<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="text-2xl font-bold tracking-tight">Actueel</h1>
      <p class="text-sm text-muted-foreground">Berichten en aankondigingen op de website.</p>
    </div>

    <div class="flex gap-2 border-b">
      <button v-for="t in tabs" :key="t.id" :class="['border-b-2 px-3 py-2 text-sm', tab === t.id ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground']" @click="tab = t.id">{{ t.label }}</button>
    </div>

    <p v-if="error" class="text-sm text-destructive">{{ error }}</p>
    <p v-if="loading" class="py-10 text-center text-sm text-muted-foreground">Laden…</p>

    <template v-else-if="tab === 'posts'">
      <div>
        <p class="mb-2 text-sm font-medium">Nieuw bericht</p>
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <button v-for="t in TEMPLATES" :key="t.id" :disabled="creating" class="rounded-lg border bg-card p-3 text-left shadow-sm hover:bg-muted/40 disabled:opacity-50" @click="create(t)">
            <span class="block text-sm font-medium">+ {{ t.label }}</span>
            <span class="block text-xs text-muted-foreground">{{ t.description }}</span>
          </button>
        </div>
      </div>

      <p v-if="!posts.length" class="py-10 text-center text-sm text-muted-foreground">Nog geen berichten.</p>
      <div v-else class="divide-y overflow-hidden rounded-lg border bg-card shadow-sm">
        <a v-for="p in posts" :key="p.id" :href="`/actueel/${p.id}`" class="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/30">
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ p.title || "(zonder titel)" }}</span>
            <span class="block text-xs text-muted-foreground">{{ formatDate(p.publishAt || p.updatedAt) }}</span>
          </span>
          <span v-if="p.french !== 'none'" class="rounded-full bg-muted px-2 py-0.5 text-xs">FR {{ p.french === "approved" ? "✓" : "concept" }}</span>
          <span :class="['rounded-full px-2 py-0.5 text-xs font-medium', badge(p).class]">{{ badge(p).label }}</span>
        </a>
      </div>
    </template>

    <template v-else-if="tab === 'entries'">
      <p class="text-sm text-muted-foreground">Gegevens worden 90 dagen na het einde van de wedstrijd gewist.</p>
      <button v-if="entries.length" class="w-fit rounded-md border px-3 py-1.5 text-sm hover:bg-muted" @click="downloadCsv('deelnames', ['contest', 'name', 'email', 'answer', 'createdAt'], entries)">Download CSV</button>
      <p v-if="!entries.length" class="py-6 text-center text-sm text-muted-foreground">Nog geen deelnames.</p>
      <div v-else class="divide-y rounded-lg border bg-card">
        <div v-for="e in entries" :key="e.id" class="flex items-start gap-3 px-4 py-3 text-sm">
          <span class="min-w-0 flex-1 break-words"><b>{{ e.name }}</b> · {{ e.email }}<br /><span class="text-muted-foreground">{{ e.contest }}: {{ e.answer }}</span></span>
          <button class="text-muted-foreground hover:text-destructive" @click="remove('entries', e)">Wissen</button>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="text-sm text-muted-foreground">Alleen bevestigde inschrijvingen. Zet in elke mailing een uitschrijfmogelijkheid.</p>
      <button v-if="subscribers.length" class="w-fit rounded-md border px-3 py-1.5 text-sm hover:bg-muted" @click="downloadCsv('nieuwsbrief', ['email', 'lang', 'confirmedAt'], subscribers)">Download CSV</button>
      <p v-if="!subscribers.length" class="py-6 text-center text-sm text-muted-foreground">Nog geen inschrijvingen.</p>
      <div v-else class="divide-y rounded-lg border bg-card">
        <div v-for="s in subscribers" :key="s.id" class="flex items-center gap-3 px-4 py-3 text-sm">
          <span class="min-w-0 flex-1 truncate">{{ s.email }} <span class="text-muted-foreground">({{ s.lang }})</span></span>
          <button class="text-muted-foreground hover:text-destructive" @click="remove('subscribers', s)">Wissen</button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { api } from "@/components/actueel/api";
import { createBlock, TEMPLATES } from "@/shared/actueel/blocks";

const tabs = [
  { id: "posts", label: "Berichten" },
  { id: "entries", label: "Wedstrijddeelnames" },
  { id: "subscribers", label: "Nieuwsbrief" },
] as const;
const tab = ref<(typeof tabs)[number]["id"]>("posts");
const posts = ref<any[]>([]);
const entries = ref<any[]>([]);
const subscribers = ref<any[]>([]);
const loading = ref(true);
const creating = ref(false);
const error = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    if (tab.value === "posts") posts.value = (await api("/")).posts;
    if (tab.value === "entries") entries.value = (await api("/data/entries")).entries;
    if (tab.value === "subscribers") subscribers.value = (await api("/data/subscribers")).subscribers;
  } catch (err: any) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch(tab, load);

async function create(template: (typeof TEMPLATES)[number]) {
  creating.value = true;
  try {
    const { id } = await api<{ id: string }>("/", "POST", { blocks: template.blocks.map(createBlock), noindex: template.noindex });
    window.location.href = `/actueel/${id}`;
  } catch (err: any) {
    error.value = err.message;
    creating.value = false;
  }
}

async function remove(kind: "entries" | "subscribers", item: { id: string }) {
  if (!window.confirm("Definitief wissen?")) return;
  try {
    await api(`/data/${kind}/${item.id}`, "DELETE");
    await load();
  } catch (err: any) {
    error.value = err.message;
  }
}

const formatDate = (iso: string) => (iso ? new Date(iso).toLocaleString("nl-BE", { dateStyle: "medium", timeStyle: "short" }) : "");

function badge(p: any) {
  if (p.status === "archived") return { label: "Gearchiveerd", class: "bg-muted text-muted-foreground" };
  if (p.status !== "published") return { label: "Concept", class: "bg-yellow-100 text-yellow-800" };
  if (p.publishAt > new Date().toISOString()) return { label: "Gepland", class: "bg-blue-100 text-blue-800" };
  return { label: "Online", class: "bg-green-100 text-green-800" };
}

function downloadCsv(name: string, columns: string[], rows: any[]) {
  // The leading quote stops spreadsheets from running visitor input as a formula.
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const csv = [columns.join(";"), ...rows.map((r) => columns.map((c) => cell(r[c])).join(";"))].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  link.download = `${name}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
</script>
