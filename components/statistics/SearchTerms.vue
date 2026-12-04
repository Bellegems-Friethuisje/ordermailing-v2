<template>
  <section class="min-w-0 rounded-lg border bg-card p-4 shadow-sm">
    <h2 class="text-sm font-medium">Zoekwoorden in Google</h2>

    <template v-if="search.available">
      <p class="mb-2 text-xs text-muted-foreground">Google loopt 2 tot 3 dagen achter en verbergt zoekopdrachten die maar heel weinig voorkomen.</p>
      <p v-if="!search.terms.length" class="py-2 text-sm text-muted-foreground">Nog geen zoekwoorden voor deze pagina.</p>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-muted-foreground">
            <tr>
              <th class="py-1.5 pr-3 text-left font-medium">Gezocht op</th>
              <th class="px-3 py-1.5 text-right font-medium" title="Hoe vaak iemand doorklikte">Klikken</th>
              <th class="px-3 py-1.5 text-right font-medium" title="Hoe vaak de pagina in de resultaten stond">Vertoningen</th>
              <th class="py-1.5 pl-3 text-right font-medium" title="Gemiddelde plaats in Google, 1 is bovenaan">Positie</th>
            </tr>
          </thead>
          <tbody class="divide-y tabular-nums">
            <tr v-for="t in search.terms" :key="t.term">
              <td class="break-words py-1.5 pr-3">{{ t.term }}</td>
              <td class="px-3 py-1.5 text-right">{{ number(t.clicks) }}</td>
              <td class="px-3 py-1.5 text-right">{{ number(t.impressions) }}</td>
              <td class="py-1.5 pl-3 text-right">{{ t.position.toLocaleString("nl-BE", { maximumFractionDigits: 1 }) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <div v-else class="mt-1 text-sm">
      <p class="text-muted-foreground">{{ search.reason }}</p>
      <ol class="mt-2 list-decimal space-y-1 pl-5">
        <li>Zet in Google Cloud Console de <b>Google Search Console API</b> aan.</li>
        <li>Voeg in Search Console (Instellingen → Gebruikers en rechten) dit adres toe:
          <code class="mt-1 block select-all break-all rounded bg-muted px-2 py-1 text-xs">{{ search.serviceAccount }}</code>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
import { number } from "./format";

defineProps<{
  search:
    | { available: true; terms: Array<{ term: string; clicks: number; impressions: number; position: number }> }
    | { available: false; reason: string; serviceAccount: string };
}>();
</script>
