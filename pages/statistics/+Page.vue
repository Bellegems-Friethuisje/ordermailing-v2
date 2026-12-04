<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-wrap items-end gap-3">
      <div class="flex flex-1 flex-col gap-1">
        <h1 class="text-2xl font-bold tracking-tight">Statistieken</h1>
        <p class="text-sm text-muted-foreground">Bezoek aan de website, volgens Google Analytics. Alleen bezoekers die cookies accepteren worden geteld. Gedeelde bestellijsten (/bestelling/…) tellen niet mee als pagina.</p>
      </div>
      <div class="flex gap-1 rounded-md border p-1">
        <button v-for="d in [7, 28, 90]" :key="d" :class="['rounded px-3 py-1 text-sm', days === d ? 'bg-foreground text-background' : 'hover:bg-muted']" @click="days = d">{{ d }} dagen</button>
      </div>
    </div>

    <p v-if="error" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ error }}</p>
    <p v-if="loading && !data" class="py-10 text-center text-sm text-muted-foreground">Laden…</p>

    <div v-else-if="data && !data.configured" class="max-w-2xl rounded-lg border bg-card p-5 text-sm shadow-sm">
      <p class="font-medium">Nog even instellen</p>
      <p class="mt-1 text-muted-foreground">{{ data.reason }}</p>
      <ol class="mt-3 list-decimal space-y-2 pl-5">
        <li>Zet in Google Cloud Console de <b>Google Analytics Data API</b> aan.</li>
        <li>Voeg in Google Analytics (Beheer → Toegangsbeheer) dit adres toe als <b>Kijker</b>:
          <code class="mt-1 block select-all break-all rounded bg-muted px-2 py-1 text-xs">{{ data.serviceAccount }}</code>
        </li>
        <li>Zet de <b>property-ID</b> (alleen cijfers, bij Beheer → Property-instellingen) in Vercel als <code>GA_PROPERTY_ID</code> en deploy opnieuw.</li>
      </ol>
    </div>

    <template v-else-if="data">
      <div :class="['flex flex-col gap-6 transition-opacity', loading && 'opacity-50']">
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div v-for="tile in tiles" :key="tile.label" class="rounded-lg border bg-card p-4 shadow-sm">
            <p class="text-sm text-muted-foreground">{{ tile.label }}</p>
            <p class="mt-1 text-2xl font-semibold">{{ tile.value }}</p>
          </div>
        </div>

        <DailyChart :series="data.series" />

        <section class="rounded-lg border bg-card shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b p-4">
            <h2 class="text-sm font-medium">Pagina's <span class="font-normal text-muted-foreground">· klik voor details</span></h2>
            <label class="flex items-center gap-2 text-sm"><input v-model="newsOnly" type="checkbox" /> Alleen Actueel</label>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-muted-foreground">
                <tr><th class="px-4 py-2 text-left font-medium">Pagina</th><th class="px-4 py-2 text-right font-medium">Weergaven</th><th class="px-4 py-2 text-right font-medium">Bezoekers</th><th class="px-4 py-2 text-right font-medium">Gem. kijktijd</th></tr>
              </thead>
              <tbody class="divide-y tabular-nums">
                <tr v-for="p in pages" :key="p.path" class="cursor-pointer hover:bg-muted/40" @click="selected = p.path">
                  <td class="max-w-80 px-4 py-2">
                    <button type="button" class="block w-full truncate text-left underline-offset-2 hover:underline" :title="`Details van ${p.path}`" @click="selected = p.path">{{ p.path }}</button>
                  </td>
                  <td class="px-4 py-2 text-right">{{ number(p.views) }}</td>
                  <td class="px-4 py-2 text-right">{{ number(p.users) }}</td>
                  <td class="px-4 py-2 text-right">{{ duration(p.secondsPerUser) }}</td>
                </tr>
                <tr v-if="!pages.length"><td colspan="4" class="px-4 py-6 text-center text-muted-foreground">Nog geen gegevens.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <div class="grid gap-3 lg:grid-cols-3">
          <StatList v-for="list in lists" :key="list.title" :title="list.title" :rows="list.rows" />
        </div>
      </div>
    </template>

    <PageDetail :path="selected" :days="days" @close="selected = ''" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { apiFetch } from "@/lib/apiFetch";
import DailyChart from "@/components/statistics/DailyChart.vue";
import PageDetail from "@/components/statistics/PageDetail.vue";
import StatList from "@/components/statistics/StatList.vue";
import { duration, HIDDEN_EVENTS, number } from "@/components/statistics/format";

const days = ref(28);
const data = ref<any>(null);
const loading = ref(true);
const error = ref("");
const selected = ref("");
const newsOnly = ref(false);

async function load() {
  const wanted = days.value;
  loading.value = true;
  error.value = "";
  try {
    const res = await apiFetch(`/api/statistics?days=${wanted}`);
    if (!res.ok) throw new Error((await res.text()) || `Fout ${res.status}`);
    const next = await res.json();
    // A slower answer for a previously chosen period is ignored.
    if (wanted === days.value) data.value = next;
  } catch (err: any) {
    if (wanted === days.value) error.value = err.message;
  } finally {
    if (wanted === days.value) loading.value = false;
  }
}
onMounted(load);
watch(days, load);

const tiles = computed(() => [
  { label: "Paginaweergaven", value: number(data.value.totals.views) },
  { label: "Bezoekers", value: number(data.value.totals.users) },
  { label: "Bezoeken", value: number(data.value.totals.sessions) },
  { label: "Gem. kijktijd per bezoeker", value: duration(data.value.totals.secondsPerUser) },
]);
const pages = computed(() =>
  data.value.pages.filter((p: any) => !newsOnly.value || /^\/(actueel|fr\/actualites)(\/|$)/.test(p.path)).slice(0, 25),
);
const lists = computed(() => [
  { title: "Wat mensen doen", rows: data.value.events.filter((e: any) => !HIDDEN_EVENTS.has(e.name)).slice(0, 12) },
  { title: "Hoe ze binnenkomen (bezoeken)", rows: data.value.sources },
  { title: "Toestel (bezoekers)", rows: data.value.devices },
]);
</script>
