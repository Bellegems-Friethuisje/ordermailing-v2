<template>
  <div class="rounded-md border border-input bg-background">
    <div v-if="editor" class="flex flex-wrap gap-1 border-b p-1">
      <button v-for="tool in tools" :key="tool.label" type="button" :title="tool.title"
        :class="['h-8 min-w-8 rounded px-2 text-sm', tool.active() ? 'bg-foreground text-background' : 'hover:bg-muted']"
        @click="tool.run()">{{ tool.label }}</button>
    </div>
    <div v-if="linkOpen" class="flex gap-2 border-b p-2">
      <input v-model="linkUrl" placeholder="/menu of https://…" class="h-8 flex-1 rounded border border-input bg-background px-2 text-sm" @keydown.enter.prevent="applyLink" />
      <button type="button" class="rounded bg-foreground px-3 text-sm text-background" @click="applyLink">OK</button>
    </div>
    <EditorContent :editor="editor" class="actueel-rich px-3 py-2 text-sm" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, onMounted } from "vue";
import { Editor, EditorContent } from "@tiptap/vue-3";
import StarterKit from "@tiptap/starter-kit";

const props = defineProps<{ modelValue: any }>();
const emit = defineEmits<{ "update:modelValue": [value: any] }>();

const editor = shallowRef<Editor>();
const linkOpen = ref(false);
const linkUrl = ref("");

// shallowRef does not track editor state; this makes toolbar highlighting update.
const tick = ref(0);

onMounted(() => {
  editor.value = new Editor({
    content: props.modelValue ?? "",
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true },
      }),
    ],
    onUpdate: ({ editor }) => emit("update:modelValue", editor.isEmpty ? null : editor.getJSON()),
    onSelectionUpdate: () => tick.value++,
    onTransaction: () => tick.value++,
  });
});
onBeforeUnmount(() => editor.value?.destroy());

const isActive = (name: string) => (tick.value, !!editor.value?.isActive(name));
const chain = () => editor.value!.chain().focus();

const tools = [
  { label: "B", title: "Vet", active: () => isActive("bold"), run: () => chain().toggleBold().run() },
  { label: "I", title: "Cursief", active: () => isActive("italic"), run: () => chain().toggleItalic().run() },
  { label: "• Lijst", title: "Opsomming", active: () => isActive("bulletList"), run: () => chain().toggleBulletList().run() },
  { label: "1. Lijst", title: "Genummerde lijst", active: () => isActive("orderedList"), run: () => chain().toggleOrderedList().run() },
  {
    label: "🔗 Link",
    title: "Selecteer eerst tekst",
    active: () => isActive("link"),
    run: () => {
      linkUrl.value = editor.value?.getAttributes("link").href ?? "";
      linkOpen.value = !linkOpen.value;
    },
  },
];

function applyLink() {
  const href = linkUrl.value.trim();
  if (href) chain().extendMarkRange("link").setLink({ href }).run();
  else chain().extendMarkRange("link").unsetLink().run();
  linkOpen.value = false;
}
</script>

<style>
.actueel-rich .ProseMirror { min-height: 6rem; outline: none; }
.actueel-rich p { margin: 0.4rem 0; }
.actueel-rich ul { list-style: disc; padding-left: 1.4rem; }
.actueel-rich ol { list-style: decimal; padding-left: 1.4rem; }
.actueel-rich a { color: #ea580c; text-decoration: underline; }
</style>
