<template>
  <section class="rounded-lg border bg-card p-4 shadow-sm">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 class="text-sm font-medium">Paginaweergaven per dag</h2>
      <p class="text-sm text-muted-foreground" aria-live="polite">{{ hover ? `${day(hover.date)}: ${number(hover.views)} weergaven, ${number(hover.users)} bezoekers` : `hoogste dag: ${number(peak)}` }}</p>
    </div>
    <!-- The whole column is the hover target, so quiet days can still be read. -->
    <div class="mt-4 flex h-40 items-stretch gap-[2px] border-b" @mouseleave="hover = null">
      <button v-for="point in series" :key="point.date" type="button" class="group flex min-w-0 flex-1 items-end justify-center"
        :aria-label="`${day(point.date)}: ${point.views} weergaven`" @mouseenter="hover = point" @focus="hover = point" @click="hover = point">
        <span class="w-full max-w-6 rounded-t-[4px] bg-[#2a78d6] group-hover:opacity-70 dark:bg-[#3987e5]" :style="{ height: `${peak ? Math.max(point.views ? 2 : 0, (point.views / peak) * 100) : 0}%` }" />
      </button>
    </div>
    <div v-if="series.length" class="mt-1 flex justify-between text-xs text-muted-foreground">
      <span>{{ day(series[0].date) }}</span><span>{{ day(series[series.length - 1].date) }}</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { day, number } from "./format";

const props = defineProps<{ series: Array<{ date: string; views: number; users: number }> }>();
const hover = ref<(typeof props.series)[number] | null>(null);
watch(() => props.series, () => (hover.value = null));
const peak = computed(() => Math.max(0, ...props.series.map((p) => p.views)));
</script>
