<template>
  <p v-if="!post" class="py-10 text-center text-sm text-muted-foreground">{{ error || "Laden…" }}</p>

  <div v-else class="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <div class="flex flex-wrap items-center gap-3">
      <a href="/actueel" class="text-sm text-muted-foreground hover:underline">← Alle berichten</a>
      <span class="text-xs text-muted-foreground">{{ statusLabel }}{{ dirty ? " · niet opgeslagen" : "" }}</span>
      <span class="ml-auto flex flex-wrap gap-2">
        <Button variant="outline" :disabled="busy" @click="preview">Voorbeeld</Button>
        <Button variant="outline" :disabled="busy" @click="save()">{{ post.status === "published" ? "Opslaan en bijwerken" : "Opslaan" }}</Button>
        <Button v-if="post.status !== 'published'" :disabled="busy" @click="publish">{{ isFuture ? "Inplannen" : "Publiceren" }}</Button>
        <Button v-else variant="outline" :disabled="busy" @click="setStatus('draft')">Offline halen</Button>
      </span>
    </div>

    <p v-if="error" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ error }}</p>
    <p v-if="notice" class="rounded-md bg-green-100 px-3 py-2 text-sm text-green-800">{{ notice }}</p>

    <div class="flex gap-2 border-b">
      <button v-for="t in tabs" :key="t.id" :class="['border-b-2 px-3 py-2 text-sm', tab === t.id ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground']" @click="tab = t.id">{{ t.label }}</button>
    </div>

    <!-- ── Dutch content ─────────────────────────────────────────────────── -->
    <div v-show="tab === 'nl'" class="flex flex-col gap-5">
      <input v-model="post.nl.title" maxlength="150" placeholder="Titel van het bericht" class="w-full border-b bg-transparent pb-2 text-2xl font-bold outline-none" />
      <label class="flex flex-col gap-1.5 text-sm font-medium">Korte samenvatting
        <textarea v-model="post.nl.excerpt" rows="2" maxlength="300" placeholder="Verschijnt in het overzicht. Leeg laten mag." class="rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" />
      </label>
      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">Omslagfoto</span>
        <ImageInput v-model="post.cover" />
      </div>

      <draggable v-model="post.blocks" item-key="id" handle=".drag-handle" :animation="150" class="flex flex-col gap-3">
        <template #item="{ element: block, index }">
          <div class="rounded-lg border bg-card shadow-sm">
            <div class="flex items-center gap-2 border-b px-3 py-2">
              <span class="drag-handle cursor-grab select-none text-muted-foreground" title="Sleep om te verplaatsen">⠿</span>
              <button type="button" class="flex-1 text-left text-sm font-medium" @click="toggle(block.id)">
                {{ BLOCK_BY_TYPE[block.type]?.icon }} {{ BLOCK_BY_TYPE[block.type]?.label }}
                <span class="text-xs text-muted-foreground">{{ collapsed.has(block.id) ? "▸" : "▾" }}</span>
              </button>
              <button type="button" :disabled="index === 0" class="px-1 text-muted-foreground disabled:opacity-30" title="Omhoog" @click="move(index, -1)">↑</button>
              <button type="button" :disabled="index === post.blocks.length - 1" class="px-1 text-muted-foreground disabled:opacity-30" title="Omlaag" @click="move(index, 1)">↓</button>
              <button type="button" class="px-1 text-muted-foreground hover:text-destructive" title="Blok verwijderen" @click="removeBlock(index)">✕</button>
            </div>
            <div v-show="!collapsed.has(block.id)" class="flex flex-col gap-3 p-3">
              <p v-if="!BLOCK_BY_TYPE[block.type]?.fields.length" class="text-xs text-muted-foreground">Dit blok heeft geen instellingen.</p>
              <FieldInput v-for="f in BLOCK_BY_TYPE[block.type]?.fields" :key="f.key" :field="f" v-model="block.data[f.key]" />
            </div>
          </div>
        </template>
      </draggable>

      <button type="button" class="rounded-lg border-2 border-dashed py-4 text-sm font-medium hover:bg-muted/40" @click="pickerOpen = true">+ Blok toevoegen</button>
    </div>

    <!-- ── French ────────────────────────────────────────────────────────── -->
    <div v-show="tab === 'fr'" class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <Button :disabled="translating || !french.segments.length" @click="translate(false)">
          {{ translating ? "Vertalen…" : post.fr ? `Vertaal ontbrekende en gewijzigde (${outdatedKeys.length})` : "Maak Franse versie" }}
        </Button>
        <Button v-if="post.fr" variant="outline" :disabled="translating" @click="translate(true)">Alles opnieuw vertalen</Button>
        <Button v-else variant="outline" :disabled="translating || !french.segments.length" @click="ensureFrench()">Zelf invullen</Button>
      </div>
      <p v-if="!french.segments.length" class="text-sm text-muted-foreground">Schrijf eerst de Nederlandse tekst.</p>

      <template v-if="post.fr">
        <label class="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input type="checkbox" :checked="post.fr.status === 'approved'" :disabled="french.missing.length > 0" @change="approve(($event.target as HTMLInputElement).checked)" />
          <span>
            <b>Nagekeken: toon de Franse versie op de website</b>
            <span v-if="french.missing.length" class="block text-muted-foreground">Nog {{ french.missing.length }} tekst(en) niet vertaald.</span>
            <span v-else-if="french.stale.length" class="block text-orange-600">{{ french.stale.length }} tekst(en) zijn in het Nederlands gewijzigd: bijwerken nodig.</span>
          </span>
        </label>
        <p class="text-xs text-muted-foreground">Codes zoals &lt;1&gt;…&lt;/1&gt; zijn vette tekst of links: laat ze rond de juiste woorden staan.</p>
        <label class="flex flex-col gap-1.5 text-sm font-medium">Franse URL
          <input v-model="post.fr.slug" :placeholder="slugify(post.fr.texts['post.title'] ?? '')" class="h-9 rounded-md border border-input bg-background px-3 text-sm font-normal" />
        </label>
        <div v-for="s in french.segments" :key="s.key" class="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
          <div class="text-sm">
            <span class="block text-xs text-muted-foreground">{{ s.label }}</span>
            <span class="whitespace-pre-wrap break-words">{{ s.source }}</span>
          </div>
          <div class="flex flex-col gap-1">
            <textarea :value="post.fr.texts[s.key] ?? ''" rows="2" placeholder="Franse tekst" class="rounded-md border border-input bg-background px-3 py-2 text-sm" @input="editFrench(s, ($event.target as HTMLTextAreaElement).value)" />
            <button v-if="!post.fr.texts[s.key]" type="button" class="w-fit text-xs text-muted-foreground underline" @click="editFrench(s, s.source)">Nederlandse tekst overnemen</button>
            <span v-if="isStale(s.key)" class="flex gap-3 text-xs text-orange-600">
              Nederlands gewijzigd
              <button type="button" class="underline" @click="post.fr!.sources[s.key] = hashText(s.source)">Vertaling klopt nog</button>
            </span>
            <span v-if="post.fr.texts[s.key] && numbersDiffer(s.source, post.fr.texts[s.key])" class="text-xs text-destructive">Let op: cijfers (uur, datum, prijs) verschillen.</span>
          </div>
        </div>
      </template>
    </div>

    <!-- ── Settings & Google ─────────────────────────────────────────────── -->
    <div v-show="tab === 'settings'" class="flex flex-col gap-5">
      <div class="grid gap-4 sm:grid-cols-3">
        <label class="flex flex-col gap-1.5 text-sm font-medium">Publicatiemoment
          <input type="datetime-local" :value="toLocal(post.publishAt)" :class="inputClass" @input="post.publishAt = fromLocal($event)" />
          <span class="text-xs font-normal text-muted-foreground">Leeg = nu</span>
        </label>
        <label class="flex flex-col gap-1.5 text-sm font-medium">Op homepage tonen tot
          <input type="datetime-local" :value="toLocal(post.pinnedUntil)" :class="inputClass" @input="post.pinnedUntil = fromLocal($event)" />
          <span class="text-xs font-normal text-muted-foreground">Leeg = niet op de homepage</span>
        </label>
        <label class="flex flex-col gap-1.5 text-sm font-medium">Verlopen op
          <input type="datetime-local" :value="toLocal(post.expiresAt)" :class="inputClass" @input="post.expiresAt = fromLocal($event)" />
          <span class="text-xs font-normal text-muted-foreground">Daarna niet meer in Google</span>
        </label>
      </div>
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" v-model="post.noindex" /> Verbergen voor Google (wel zichtbaar op de website)</label>

      <div class="rounded-lg border bg-white p-4 text-left">
        <p class="text-xs text-neutral-500">Zo ziet het er ongeveer uit in Google</p>
        <p class="mt-2 truncate text-xs text-neutral-700">bellegemsfriethuisje.be › actueel › {{ slugPreview }}</p>
        <p class="truncate text-lg text-[#1a0dab]">{{ seoTitle }}</p>
        <p class="line-clamp-2 text-sm text-neutral-600">{{ seoDescription || "Geen beschrijving." }}</p>
      </div>
      <ul class="flex flex-col gap-1 text-sm">
        <li v-for="c in checks" :key="c.text" :class="c.ok ? 'text-green-700' : 'text-orange-600'">{{ c.ok ? "✓" : "!" }} {{ c.text }}</li>
      </ul>

      <label class="flex flex-col gap-1.5 text-sm font-medium">SEO-titel
        <input v-model="post.nl.seoTitle" maxlength="150" :placeholder="post.nl.title" :class="inputClass" />
      </label>
      <label class="flex flex-col gap-1.5 text-sm font-medium">SEO-beschrijving
        <textarea v-model="post.nl.seoDescription" rows="2" maxlength="300" :placeholder="post.nl.excerpt" class="rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" />
      </label>
      <label class="flex flex-col gap-1.5 text-sm font-medium">URL
        <input v-model="post.nl.slug" :placeholder="slugify(post.nl.title)" :class="inputClass" />
        <span class="text-xs font-normal text-muted-foreground">Een oude URL van een online bericht verwijst automatisch door.</span>
      </label>

      <div class="flex gap-3 border-t pt-4">
        <Button variant="outline" :disabled="busy" @click="setStatus('archived')">Archiveren</Button>
        <Button variant="ghost" class="text-destructive" :disabled="busy" @click="destroy">Definitief verwijderen</Button>
      </div>
    </div>
  </div>

  <Dialog v-model:open="pickerOpen">
    <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Blok toevoegen</DialogTitle>
        <DialogDescription>Kies wat je wil toevoegen.</DialogDescription>
      </DialogHeader>
      <div v-for="group in groups" :key="group" class="flex flex-col gap-2">
        <p class="text-xs font-bold uppercase tracking-wider text-muted-foreground">{{ group }}</p>
        <div class="grid gap-2 sm:grid-cols-2">
          <button v-for="def in BLOCKS.filter((b) => b.group === group)" :key="def.type" type="button" class="flex gap-3 rounded-md border p-3 text-left hover:bg-muted/50" @click="addBlock(def.type)">
            <span class="text-xl">{{ def.icon }}</span>
            <span><span class="block text-sm font-medium">{{ def.label }}</span><span class="block text-xs text-muted-foreground">{{ def.description }}</span></span>
          </button>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import draggable from "vuedraggable";
import { usePageContext } from "vike-vue/usePageContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import FieldInput from "@/components/actueel/FieldInput.vue";
import ImageInput from "@/components/actueel/ImageInput.vue";
import { api } from "@/components/actueel/api";
import { BLOCKS, BLOCK_BY_TYPE, createBlock, type Block } from "@/shared/actueel/blocks";
import { hashText, numbersDiffer, slugify, translationState, type Post } from "@/shared/actueel/content";

const pageContext = usePageContext();
const id = pageContext.routeParams.id as string;

const post = ref<Post | null>(null);
const saved = ref("");
const busy = ref(false);
const translating = ref(false);
const error = ref("");
const notice = ref("");
const pickerOpen = ref(false);
const collapsed = ref(new Set<string>());
const tabs = [
  { id: "nl", label: "Nederlands" },
  { id: "fr", label: "Français" },
  { id: "settings", label: "Instellingen & Google" },
] as const;
const tab = ref<(typeof tabs)[number]["id"]>("nl");
const groups = [...new Set(BLOCKS.map((b) => b.group))];
const inputClass = "h-9 rounded-md border border-input bg-background px-3 text-sm font-normal";

function adopt(next: Post) {
  post.value = next;
  saved.value = JSON.stringify(next);
}
const dirty = computed(() => !!post.value && JSON.stringify(post.value) !== saved.value);

const warnOnLeave = (event: BeforeUnloadEvent) => {
  if (dirty.value) event.preventDefault();
};
onMounted(async () => {
  window.addEventListener("beforeunload", warnOnLeave);
  try {
    adopt((await api<{ post: Post }>(`/${id}`)).post);
  } catch (err: any) {
    error.value = err.message;
  }
});
onBeforeUnmount(() => window.removeEventListener("beforeunload", warnOnLeave));
watch(tab, () => (notice.value = ""));

// ─── Blocks ──────────────────────────────────────────────────────────────────
function addBlock(type: string) {
  post.value!.blocks.push(createBlock(type));
  pickerOpen.value = false;
}
function removeBlock(index: number) {
  if (window.confirm("Dit blok verwijderen?")) post.value!.blocks.splice(index, 1);
}
function move(index: number, step: number) {
  const blocks = post.value!.blocks as Block[];
  blocks.splice(index + step, 0, blocks.splice(index, 1)[0]);
}
function toggle(blockId: string) {
  const next = new Set(collapsed.value);
  if (!next.delete(blockId)) next.add(blockId);
  collapsed.value = next;
}

// ─── Saving ──────────────────────────────────────────────────────────────────
const isFuture = computed(() => !!post.value?.publishAt && post.value.publishAt > new Date().toISOString());
const statusLabel = computed(() => {
  if (post.value?.status === "archived") return "Gearchiveerd";
  if (post.value?.status !== "published") return "Concept";
  return isFuture.value ? "Gepland" : "Online";
});

function problems(): string[] {
  const p = post.value!;
  const out: string[] = [];
  if (!p.nl.title.trim()) out.push("Geef het bericht een titel.");
  const missingAlt = (value: any): boolean =>
    !!value && typeof value === "object" && (("alt" in value && !String(value.alt).trim()) || Object.values(value).some(missingAlt));
  if (missingAlt({ cover: p.cover, blocks: p.blocks })) out.push("Elke foto heeft een korte beschrijving nodig.");
  if (p.blocks.some((b) => b.type === "contest" && !b.data.endsAt)) out.push("Vul bij de wedstrijd een einddatum in.");
  return out;
}

async function save(changes: Partial<Post> = {}): Promise<boolean> {
  const next = { ...post.value!, ...changes };
  if (next.status === "published") {
    const issues = problems();
    if (issues.length) {
      error.value = issues.join(" ");
      return false;
    }
  }
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const result = await api<{ post: Post; purged: boolean }>(`/${id}`, "PUT", { post: next });
    adopt(result.post);
    notice.value = result.purged ? "Opgeslagen." : "Opgeslagen. De website toont de wijziging binnen enkele minuten.";
    if (result.post.status === "published" && result.post.fr && result.post.fr.status !== "approved") {
      notice.value += " Let op: de Franse versie staat nog niet online. Vink op het tabblad Français 'Nagekeken' aan en sla opnieuw op.";
    }
    return true;
  } catch (err: any) {
    error.value = err.message;
    return false;
  } finally {
    busy.value = false;
  }
}
const publish = () => save({ status: "published" });
const setStatus = (status: Post["status"]) => save({ status });

async function preview() {
  // Opened before the awaits, otherwise the browser blocks it as a popup.
  const win = window.open("", "_blank");
  const lang = tab.value === "fr" && post.value!.fr ? "fr" : "nl";
  // A live post is not touched just by previewing it.
  if (dirty.value && post.value!.status !== "published" && !(await save())) return win?.close();
  if (dirty.value) notice.value = "Het voorbeeld toont de laatst opgeslagen versie.";
  try {
    const { url } = await api<{ url: string }>(`/${id}/preview?lang=${lang}`);
    if (win) win.location.href = url;
  } catch (err: any) {
    win?.close();
    error.value = err.message;
  }
}

async function destroy() {
  if (!window.confirm("Dit bericht en alle bijhorende stemmen en deelnames definitief verwijderen?")) return;
  busy.value = true;
  try {
    await api(`/${id}`, "DELETE");
    saved.value = JSON.stringify(post.value);
    window.location.href = "/actueel";
  } catch (err: any) {
    error.value = err.message;
    busy.value = false;
  }
}

// ─── French ──────────────────────────────────────────────────────────────────
const french = computed(() => translationState(post.value!, post.value!.fr));
const outdatedKeys = computed(() => [...french.value.missing, ...french.value.stale].map((s) => s.key));
const isStale = (key: string) => french.value.stale.some((s) => s.key === key);

function ensureFrench() {
  post.value!.fr ??= { status: "draft", title: "", slug: "", excerpt: "", seoTitle: "", seoDescription: "", texts: {}, sources: {} };
  // Read it back: the object just assigned is not reactive, the stored one is.
  return post.value!.fr!;
}

async function translate(everything: boolean) {
  if (everything && !window.confirm("Alle Franse teksten, ook je eigen aanpassingen, worden overschreven. Doorgaan?")) return;
  const keys = everything ? french.value.segments.map((s) => s.key) : outdatedKeys.value;
  if (!keys.length) return void (notice.value = "Alles is al vertaald.");
  translating.value = true;
  error.value = "";
  try {
    const result = await api("/translate", "POST", { post: post.value, keys });
    const fr = ensureFrench();
    Object.assign(fr.texts, result.texts);
    Object.assign(fr.sources, result.sources);
    fr.status = "draft";
    if (!post.value!.publishAt) fr.slug = slugify(fr.texts["post.title"] ?? "");
    else fr.slug ||= slugify(fr.texts["post.title"] ?? "");
    notice.value = "Vertaald. Kijk de tekst na, vink 'Nagekeken' aan en sla op.";
  } catch (err: any) {
    // The fields open anyway, so a failed translation never blocks the French version.
    ensureFrench();
    error.value = `Automatisch vertalen lukt nu niet (${err.message}). Vul de Franse tekst hieronder zelf in, of probeer later opnieuw.`;
  } finally {
    translating.value = false;
  }
}

function editFrench(segment: { key: string; source: string }, value: string) {
  const fr = ensureFrench();
  fr.texts[segment.key] = value;
  fr.sources[segment.key] = hashText(segment.source);
}
function approve(checked: boolean) {
  const fr = ensureFrench();
  fr.status = checked ? "approved" : "draft";
}

// ─── Google ──────────────────────────────────────────────────────────────────
const seoTitle = computed(() => `${post.value!.nl.seoTitle || post.value!.nl.title || "Titel"} – Actueel`);
const seoDescription = computed(() => post.value!.nl.seoDescription || post.value!.nl.excerpt);
const slugPreview = computed(() => slugify(post.value!.nl.slug || post.value!.nl.title) || "bericht");
const checks = computed(() => {
  const title = post.value!.nl.seoTitle || post.value!.nl.title;
  const description = seoDescription.value;
  const withoutName = title.replace(/bellegem[’'s]*|friethuisje/gi, "").replace(/[^\p{L}\p{N}]+/gu, "");
  return [
    { ok: title.length >= 15 && title.length <= 55, text: "Titel is 15 tot 55 tekens lang" },
    { ok: !!title && withoutName.length >= title.replace(/[^\p{L}\p{N}]+/gu, "").length / 2, text: "Titel gaat niet vooral over de zaaknaam (die hoort bij de homepage)" },
    { ok: description.length >= 70 && description.length <= 160, text: "Beschrijving is 70 tot 160 tekens lang" },
    { ok: !!post.value!.cover, text: "Er is een omslagfoto om te delen" },
  ];
});

const toLocal = (iso: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (event: Event) => {
  const value = (event.target as HTMLInputElement).value;
  return value ? new Date(value).toISOString() : "";
};
</script>
