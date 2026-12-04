<template>
  <Dialog :open="!!path" @update:open="(value: boolean) => !value && emit('close')">
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader class="min-w-0">
        <DialogTitle class="break-all pr-6">{{ path }}</DialogTitle>
        <DialogDescription>
          Laatste {{ days }} dagen ·
          <a :href="`https://www.bellegemsfriethuisje.be${path}`" target="_blank" rel="noopener" class="underline">pagina openen</a>
        </DialogDescription>
      </DialogHeader>

      <p v-if="error" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ error }}</p>
      <p v-else-if="!data" class="py-10 text-center text-sm text-muted-foreground">Laden…</p>
      <div v-else class="flex min-w-0 flex-col gap-3">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="tile in tiles" :key="tile.label" class="rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">{{ tile.label }}</p>
            <p class="mt-1 text-xl font-semibold">{{ tile.value }}</p>
          </div>
        </div>
        <DailyChart :series="data.series" />
        <SearchTerms :search="data.search" />
        <div class="grid gap-3 sm:grid-cols-2">
          <StatList title="Wat mensen hier doen" :rows="data.events.filter((e: any) => !HIDDEN_EVENTS.has(e.name))" />
          <StatList title="Aangeklikte links en downloads" :rows="data.links" />
          <StatList title="Vorige pagina (weergaven)" :rows="data.referrers" />
          <StatList title="Hoe ze binnenkwamen (bezoeken)" :rows="data.sources" />
          <StatList title="Toestel (bezoekers)" :rows="data.devices" />
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { apiFetch } from "@/lib/apiFetch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DailyChart from "./DailyChart.vue";
import StatList from "./StatList.vue";
import SearchTerms from "./SearchTerms.vue";
import { duration, HIDDEN_EVENTS, number } from "./format";

/** `path` is empty when the dialog is closed. */
const props = defineProps<{ path: string; days: number }>();
const emit = defineEmits<{ close: [] }>();
const data = ref<any>(null);
const error = ref("");

watch(
  () => [props.path, props.days] as const,
  async ([path, days]) => {
    if (!path) return;
    data.value = null;
    error.value = "";
    // A slow answer for a page that was closed in the meantime is ignored.
    const current = () => props.path === path && props.days === days;
    try {
      const res = await apiFetch(`/api/statistics?${new URLSearchParams({ days: String(days), path })}`);
      if (!res.ok) throw new Error((await res.text()) || `Fout ${res.status}`);
      const next = await res.json();
      if (!current()) return;
      if (next.configured) data.value = next;
      else error.value = next.reason;
    } catch (err: any) {
      if (current()) error.value = err.message;
    }
  },
  { immediate: true },
);

const tiles = computed(() => [
  { label: "Weergaven", value: number(data.value.totals.views) },
  { label: "Bezoekers", value: number(data.value.totals.users) },
  { label: "Bezoeken", value: number(data.value.totals.sessions) },
  { label: "Gem. kijktijd", value: duration(data.value.totals.secondsPerUser) },
]);
</script>
