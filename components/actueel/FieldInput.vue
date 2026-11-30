<template>
  <div class="flex flex-col gap-1.5">
    <label v-if="field.kind === 'boolean'" class="flex items-center gap-2 text-sm">
      <input type="checkbox" :checked="modelValue" @change="update(($event.target as HTMLInputElement).checked)" />
      {{ field.label }}
    </label>
    <template v-else>
      <span class="text-sm font-medium">{{ field.label }}</span>

      <RichEditor v-if="field.kind === 'rich'" :model-value="modelValue" @update:model-value="update" />
      <ImageInput v-else-if="field.kind === 'image'" :model-value="modelValue" @update:model-value="update" />

      <div v-else-if="field.kind === 'file'" class="flex flex-wrap items-center gap-3">
        <label class="cursor-pointer rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted">
          {{ busy ? "Uploaden…" : modelValue ? "Andere PDF" : "PDF kiezen" }}
          <input type="file" accept="application/pdf" class="hidden" :disabled="busy" @change="pickPdf" />
        </label>
        <a v-if="modelValue" :href="modelValue.url" target="_blank" rel="noopener" class="text-sm underline">{{ modelValue.name }}</a>
      </div>

      <textarea v-else-if="field.kind === 'textarea'" :value="modelValue" rows="3" :placeholder="field.placeholder" :class="inputClass" class="py-2" @input="onInput" />

      <select v-else-if="field.kind === 'select'" :value="modelValue" :class="inputClass" class="h-9" @change="onInput">
        <option v-for="o in field.options" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>

      <select v-else-if="field.kind === 'product'" :value="modelValue" :class="inputClass" class="h-9" @change="onInput">
        <option value="">{{ products.length ? "Kies een product" : "Menu laden…" }}</option>
        <option v-for="p in products" :key="p.id" :value="String(p.id)">{{ p.name }} (€ {{ Number(p.price).toFixed(2) }})</option>
      </select>

      <div v-else-if="field.kind === 'list'" class="flex flex-col gap-2">
        <div v-for="(item, index) in modelValue" :key="item._id" class="flex flex-col gap-3 rounded-md border bg-muted/30 p-3">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span>{{ field.itemLabel }} {{ index + 1 }}</span>
            <span class="flex gap-3">
              <button type="button" :disabled="index === 0" class="disabled:opacity-30" @click="move(index, -1)">↑</button>
              <button type="button" :disabled="index === modelValue.length - 1" class="disabled:opacity-30" @click="move(index, 1)">↓</button>
              <button type="button" class="hover:text-destructive" @click="modelValue.splice(index, 1)">Verwijderen</button>
            </span>
          </div>
          <FieldInput v-for="sub in field.fields" :key="sub.key" :field="sub" v-model="item[sub.key]" />
        </div>
        <button type="button" class="w-fit rounded-md border border-dashed px-3 py-1.5 text-sm hover:bg-muted" @click="modelValue.push(createItem(field))">
          + {{ field.itemLabel }}
        </button>
      </div>

      <input v-else :value="modelValue" :placeholder="field.placeholder" :class="inputClass" class="h-9" :type="inputType" @input="onInput" />

      <span v-if="field.help" class="text-xs text-muted-foreground">{{ field.help }}</span>
      <span v-if="error" class="text-sm text-destructive">{{ error }}</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { createItem, type Field } from "@/shared/actueel/blocks";
import { menuProducts, uploadPdf, type MenuProduct } from "./api";
import RichEditor from "./RichEditor.vue";
import ImageInput from "./ImageInput.vue";

defineOptions({ name: "FieldInput" });
const props = defineProps<{ field: Field; modelValue: any }>();
const emit = defineEmits<{ "update:modelValue": [value: any] }>();

const inputClass = "w-full rounded-md border border-input bg-background px-3 text-sm";
const inputType = computed(() => ({ date: "date", datetime: "datetime-local" })[props.field.kind as "date"] ?? "text");
const update = (value: unknown) => emit("update:modelValue", value);
const onInput = (event: Event) => update((event.target as HTMLInputElement).value);

function move(index: number, step: number) {
  const items = props.modelValue as any[];
  items.splice(index + step, 0, items.splice(index, 1)[0]);
}

const busy = ref(false);
const error = ref("");
async function pickPdf(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  busy.value = true;
  error.value = "";
  try {
    update(await uploadPdf(file));
  } catch (err: any) {
    error.value = err.message;
  } finally {
    busy.value = false;
  }
}

const products = ref<MenuProduct[]>([]);
onMounted(async () => {
  if (props.field.kind !== "product") return;
  try {
    products.value = await menuProducts();
  } catch {
    error.value = "Het menu van de website kon niet geladen worden.";
  }
});
</script>
