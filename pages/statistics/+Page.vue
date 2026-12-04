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

        <section class="rounded-lg border bg-card p-4 shadow-sm">
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="text-sm font-medium">Paginaweergaven per dag</h2>
            <p class="text-sm text-muted-foreground" aria-live="polite">{{ hover ? `${day(hover.date)}: ${number(hover.views)} weergaven, ${number(hover.users)} bezoekers` : `hoogste dag: ${number(peak)}` }}</p>
          </div>
          <!-- The whole column is the hover target, so quiet days can still be read. -->
          <div class="mt-4 flex h-40 items-stretch gap-[2px] border-b" @mouseleave="hover = null">
            <button v-for="point in data.series" :key="point.date" type="button" class="group flex min-w-0 flex-1 items-end justify-center"
              :aria-label="`${day(point.date)}: ${point.views} weergaven`" @mouseenter="hover = point" @focus="hover = point" @click="hover = point">
              <span class="w-full max-w-6 rounded-t-[4px] bg-[#2a78d6] group-hover:opacity-70 dark:bg-[#3987e5]" :style="{ height: `${peak ? Math.max(point.views ? 2 : 0, (point.views / peak) * 100) : 0}%` }" />
            </button>
          </div>
          <div class="mt-1 flex justify-between text-xs text-muted-foreground">
            <span>{{ day(data.series[0].date) }}</span><span>{{ day(data.series[data.series.length - 1].date) }}</span>
          </div>
        </section>

        <section class="rounded-lg border bg-card shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b p-4">
            <h2 class="text-sm font-medium">Pagina's</h2>
            <label class="flex items-center gap-2 text-sm"><input v-model="newsOnly" type="checkbox" /> Alleen Actueel</label>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-muted-foreground">
                <tr><th class="px-4 py-2 text-left font-medium">Pagina</th><th class="px-4 py-2 text-right font-medium">Weergaven</th><th class="px-4 py-2 text-right font-medium">Bezoekers</th><th class="px-4 py-2 text-right font-medium">Gem. kijktijd</th></tr>
              </thead>
              <tbody class="divide-y tabular-nums">
                <tr v-for="p in pages" :key="p.path">
                  <td class="max-w-80 truncate px-4 py-2" :title="p.path">{{ p.path }}</td>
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
          <section v-for="list in lists" :key="list.title" class="rounded-lg border bg-card p-4 shadow-sm">
            <h2 class="mb-2 text-sm font-medium">{{ list.title }}</h2>
            <ul class="divide-y text-sm">
              <li v-for="row in list.rows" :key="row.name" class="flex justify-between gap-3 py-1.5">
                <span class="truncate">{{ LABELS[row.name] ?? row.name }}</span>
                <span class="tabular-nums text-muted-foreground">{{ number(row.count) }}</span>
              </li>
              <li v-if="!list.rows.length" class="py-1.5 text-muted-foreground">Nog geen gegevens.</li>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { apiFetch } from "@/lib/apiFetch";

const LABELS: Record<string, string> = {
  reservation_click: "Klik op reserveren",
  reservation_submit: "Reservatie verzonden",
  add_to_preorder: "Toegevoegd aan bestellijst",
  preorder_click: "Klik op bestellijst",
  preorder_share: "Bestellijst gedeeld",
  select_item: "Product bekeken",
  actueel_button_click: "Knop in een bericht",
  job_click: "Klik op solliciteren",
  click: "Link naar andere site",
  file_download: "Bestand gedownload",
  page_view: "Paginaweergave",
  session_start: "Bezoek gestart",
  first_visit: "Eerste bezoek",
  user_engagement: "Actief gebleven",
  scroll: "Tot onderaan gescrold",
  "Organic Search": "Zoekmachine",
  "Direct": "Rechtstreeks",
  "Organic Social": "Sociale media",
  "Referral": "Andere website",
  mobile: "Gsm",
  desktop: "Computer",
  tablet: "Tablet",
};
// Automatic bookkeeping events that say nothing about what people clicked.
const HIDDEN = new Set(["page_view", "session_start", "first_visit", "user_engagement"]);

const days = ref(28);
const data = ref<any>(null);
const loading = ref(true);
const error = ref("");
const hover = ref<{ date: string; views: number; users: number } | null>(null);
const newsOnly = ref(false);

async function load() {
  const wanted = days.value;
  loading.value = true;
  error.value = "";
  hover.value = null;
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

const number = (n: number) => Math.round(n).toLocaleString("nl-BE");
const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`);
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("nl-BE", { day: "numeric", month: "short" });

const tiles = computed(() => [
  { label: "Paginaweergaven", value: number(data.value.totals.views) },
  { label: "Bezoekers", value: number(data.value.totals.users) },
  { label: "Bezoeken", value: number(data.value.totals.sessions) },
  { label: "Gem. kijktijd per bezoeker", value: duration(data.value.totals.secondsPerUser) },
]);
const peak = computed(() => Math.max(0, ...data.value.series.map((p: any) => p.views)));
const pages = computed(() =>
  data.value.pages.filter((p: any) => !newsOnly.value || /^\/(actueel|fr\/actualites)(\/|$)/.test(p.path)).slice(0, 25),
);
const lists = computed(() => [
  { title: "Wat mensen doen", rows: data.value.events.filter((e: any) => !HIDDEN.has(e.name)).slice(0, 12) },
  { title: "Hoe ze binnenkomen (bezoeken)", rows: data.value.sources },
  { title: "Toestel (bezoekers)", rows: data.value.devices },
]);
</script>
