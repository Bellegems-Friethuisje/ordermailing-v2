<template>
  <div class="flex flex-col gap-2">
    <img v-if="modelValue" :src="modelValue.url" alt="" class="max-h-48 w-fit rounded-md border object-contain" />
    <div class="flex items-center gap-3">
      <label class="cursor-pointer rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted">
        {{ busy ? "Uploaden…" : modelValue ? "Andere foto" : "Foto kiezen" }}
        <input type="file" accept="image/*" class="hidden" :disabled="busy" @change="pick" />
      </label>
      <button v-if="modelValue" type="button" class="text-sm text-muted-foreground hover:text-destructive" @click="emit('update:modelValue', null)">Verwijderen</button>
    </div>
    <input v-if="modelValue" :value="modelValue.alt" maxlength="300" placeholder="Wat zie je op de foto? (verplicht, voor Google en blinden)"
      :class="['h-9 rounded-md border bg-background px-3 text-sm', modelValue.alt.trim() ? 'border-input' : 'border-orange-400']"
      @input="emit('update:modelValue', { ...modelValue, alt: ($event.target as HTMLInputElement).value })" />
    <p v-if="error" class="text-sm text-destructive">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { uploadImage } from "./api";
import type { ImageValue } from "@/shared/actueel/content";

const props = defineProps<{ modelValue: ImageValue | null }>();
const emit = defineEmits<{ "update:modelValue": [value: ImageValue | null] }>();
const busy = ref(false);
const error = ref("");

async function pick(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  busy.value = true;
  error.value = "";
  try {
    emit("update:modelValue", { ...(await uploadImage(file)), alt: props.modelValue?.alt ?? "" });
  } catch (err: any) {
    error.value = err.message || "Uploaden mislukt";
  } finally {
    busy.value = false;
  }
}
</script>
