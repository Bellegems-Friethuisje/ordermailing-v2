<template>
  <section class="min-w-0 rounded-lg border bg-card p-4 shadow-sm">
    <h2 class="mb-2 text-sm font-medium">{{ title }}</h2>
    <ul class="divide-y text-sm">
      <li v-for="row in rows" :key="row.name" class="flex justify-between gap-3 py-1.5">
        <span class="truncate" :title="row.name">{{ LABELS[row.name] ?? row.name }}</span>
        <span class="tabular-nums text-muted-foreground">{{ number(row.count) }}</span>
      </li>
      <li v-if="!rows.length" class="py-1.5 text-muted-foreground">Nog geen gegevens.</li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { LABELS, number } from "./format";

defineProps<{ title: string; rows: Array<{ name: string; count: number }> }>();
</script>
