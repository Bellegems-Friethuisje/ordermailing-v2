<template>
  <div class="flex flex-col gap-4">
    <!-- ─── Toolbar ──────────────────────────────────────────────────────────── -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Menubord</h1>
        <p class="text-sm text-muted-foreground">
          Herschik, bewerk en exporteer het drank- en snackbord naar een afbeelding.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Language toggle -->
        <div class="flex gap-1 rounded-md border p-0.5 text-sm">
          <button
            type="button"
            class="rounded px-2.5 py-1"
            :class="language === 'nl' ? 'bg-muted font-semibold' : 'text-muted-foreground'"
            @click="language = 'nl'"
          >
            NL
          </button>
          <button
            type="button"
            class="rounded px-2.5 py-1"
            :class="language === 'fr' ? 'bg-muted font-semibold' : 'text-muted-foreground'"
            @click="language = 'fr'"
          >
            FR
          </button>
        </div>

        <!-- Accent color -->
        <label class="flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm">
          <span class="text-muted-foreground">Kleur</span>
          <input v-model="board.accentColor" type="color" class="size-6 cursor-pointer rounded border-0 bg-transparent p-0" />
        </label>

        <!-- Category text size -->
        <div class="flex items-center gap-1 rounded-md border px-1 py-1 text-sm">
          <span class="pl-1 text-muted-foreground">Tekst</span>
          <button
            type="button"
            class="flex size-6 items-center justify-center rounded hover:bg-muted disabled:opacity-30"
            :disabled="categoryBaseFontSize <= 11"
            @click="categoryBaseFontSize = Math.max(11, categoryBaseFontSize - 1)"
          >
            <Minus class="size-3.5" />
          </button>
          <span class="w-5 text-center tabular-nums">{{ categoryBaseFontSize }}</span>
          <button
            type="button"
            class="flex size-6 items-center justify-center rounded hover:bg-muted disabled:opacity-30"
            :disabled="categoryBaseFontSize >= 22"
            @click="categoryBaseFontSize = Math.min(22, categoryBaseFontSize + 1)"
          >
            <Plus class="size-3.5" />
          </button>
        </div>

        <Button variant="outline" :disabled="saving || loading" @click="save">
          <Save class="size-4" />
          {{ saving ? "Opslaan…" : "Opslaan" }}
        </Button>

        <select v-model="exportFormat" class="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="png">PNG</option>
          <option value="jpeg">JPEG</option>
        </select>
        <select v-model.number="exportScale" class="h-9 rounded-md border bg-background px-2 text-sm">
          <option :value="1">1x</option>
          <option :value="2">2x (scherp)</option>
        </select>
        <Button :disabled="exporting || loading" @click="exportBoard">
          <Download class="size-4" />
          {{ exporting ? "Bezig…" : "Exporteren" }}
        </Button>
      </div>
    </div>

    <p v-if="dirty" class="text-xs text-amber-600 dark:text-amber-400">Niet-opgeslagen wijzigingen.</p>
    <p v-if="error" class="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      {{ error }}
    </p>

    <p class="text-xs text-muted-foreground">
      Het bord wordt altijd geëxporteerd in 16:9. Past de inhoud niet, dan krimpt ze automatisch mee (zoals hieronder
      te zien).
    </p>

    <!-- ─── Board ────────────────────────────────────────────────────────────── -->
    <div v-if="loading" class="flex h-64 items-center justify-center text-sm text-muted-foreground">Laden…</div>

    <div v-else class="overflow-x-auto rounded-lg border bg-muted/20 p-6">
      <!-- Fixed 16:9 export frame — content inside is uniformly scaled down to fit when it overflows. -->
      <div
        ref="boardRef"
        class="menuboard-export relative flex items-start justify-center overflow-hidden bg-white"
        :class="{ 'is-exporting': exporting }"
        style="width: 1920px; height: 1080px"
      >
        <div
          ref="contentRef"
          class="flex shrink-0 gap-8 p-8"
          :style="{ width: '1920px', transform: `scale(${fitScale})`, transformOrigin: 'top center' }"
        >
          <!-- ─── Drinks area ───────────────────────────────────────────────────── -->
          <!-- No fixed width here on purpose: each column below shrink-wraps to its
               widest image, so the whole area is only as wide as the drinks need —
               the category cards get whatever room that leaves instead of a fixed split. -->
          <div class="flex shrink-0 items-start gap-3">
            <div v-for="col in board.drinkColumns" :key="col.id" class="flex w-fit shrink-0 flex-col items-center gap-3">
              <draggable
                v-model="col.items"
                :group="drinksGroup"
                item-key="id"
                handle=".drink-drag-handle"
                class="flex flex-col items-center"
                :style="{ gap: drinkRowGap + 'px' }"
                @change="markDirty"
              >
                <!-- Width comes from the image(s) themselves (object-contain, height-capped,
                     no max-width) — this is what makes the column "as wide as its widest image". -->
                <template #item="{ element: item }">
                  <div class="group/cell relative flex items-center justify-center" :style="{ height: drinkImageHeight + 'px' }">
                    <button
                      type="button"
                      class="drink-drag-handle editor-chrome absolute -left-1 -top-1 z-10 cursor-grab rounded bg-background/90 p-0.5 opacity-0 shadow transition-opacity group-hover/cell:opacity-100"
                      title="Verslepen"
                    >
                      <GripVertical class="size-3.5 text-muted-foreground" />
                    </button>
                    <button
                      type="button"
                      class="editor-chrome absolute -right-1 -top-1 z-10 rounded bg-background/90 p-0.5 opacity-0 shadow transition-opacity hover:text-destructive group-hover/cell:opacity-100"
                      title="Verwijderen"
                      @click="removeDrink(col, item.id)"
                    >
                      <X class="size-3.5" />
                    </button>

                    <button
                      type="button"
                      class="flex items-center gap-0.5 rounded"
                      :style="{ height: drinkImageHeight + 'px' }"
                      :title="item.label"
                      @click="openImageDialog(item)"
                    >
                      <img
                        v-for="(src, i) in item.images"
                        :key="i"
                        :src="src"
                        crossorigin="anonymous"
                        class="object-contain"
                        :style="{ maxHeight: drinkImageHeight + 'px' }"
                        :alt="item.label"
                      />
                      <div
                        v-if="item.images.length === 0"
                        class="editor-chrome flex w-16 items-center justify-center rounded border border-dashed text-muted-foreground"
                        :style="{ height: drinkImageHeight + 'px' }"
                      >
                        <ImageIcon class="size-5" />
                      </div>
                    </button>

                    <!-- Floating price badge, bottom-right of the image(s). Absolutely
                         positioned as a sibling of the image button (not nested inside it —
                         an <input> can't legally sit inside a <button>), so it's click-through
                         everywhere except the price field itself. -->
                    <div
                      class="pointer-events-none absolute -bottom-1.5 -right-1.5 flex flex-col items-center justify-center rounded-full text-white shadow-md"
                      :style="{ backgroundColor: board.accentColor, width: drinkBadgeSize + 'px', height: drinkBadgeSize + 'px' }"
                    >
                      <span
                        v-if="item.volume"
                        class="font-semibold leading-none"
                        :style="{ fontSize: Math.round(drinkBadgeSize * 0.18) + 'px' }"
                        >{{ item.volume }}</span
                      >
                      <input
                        v-model="item.price"
                        class="board-input pointer-events-auto border-0 bg-transparent p-0 text-center font-bold leading-none text-white"
                        :style="{ width: drinkBadgeSize * 0.8 + 'px', fontSize: Math.round(drinkBadgeSize * 0.26) + 'px' }"
                        @input="markDirty"
                        @click.stop
                        @mousedown.stop
                      />
                    </div>
                  </div>
                </template>
              </draggable>

              <button
                type="button"
                class="editor-chrome flex w-full items-center justify-center gap-1 rounded border border-dashed py-1.5 text-xs text-muted-foreground hover:bg-muted"
                @click="addDrink(col)"
              >
                <Plus class="size-3.5" /> Drankje
              </button>
            </div>

            <button
              type="button"
              class="editor-chrome flex w-10 shrink-0 flex-col items-center justify-center gap-1 self-stretch rounded border border-dashed text-muted-foreground hover:bg-muted"
              title="Kolom toevoegen"
              @click="addDrinkColumn"
            >
              <Plus class="size-4" />
            </button>
          </div>

          <!-- ─── Category area ─────────────────────────────────────────────────── -->
          <!-- The area itself still spans to the board's right edge (flex-1), but the
               columns sit together as one cluster, right-aligned (justify-end) — not
               spread apart with justify-between — so Snacks lines up flush with the
               edge and the leftover room is one gap before Broodjes, next to the
               drinks, rather than spread out between every column. Each card keeps a
               fixed, content-appropriate width instead of being stretched, so a
               "Naam ... Prijs" row doesn't turn into a huge gap either. -->
          <div class="flex flex-1 items-start gap-3">
            <div class="flex flex-1 justify-end gap-5">
            <div
              v-for="col in board.categoryColumns"
              :key="col.id"
              class="flex shrink-0 flex-col gap-3"
              :style="{ fontSize: categoryBaseFontSize + 'px', width: CATEGORY_CARD_WIDTH + 'px' }"
            >
              <draggable
                v-model="col.cards"
                :group="categoryCardsGroup"
                item-key="id"
                handle=".card-drag-handle"
                class="flex flex-col gap-3"
                @change="markDirty"
              >
                <template #item="{ element: card }">
                  <div class="group/card relative rounded-md border">
                    <div
                      class="card-drag-handle flex cursor-grab items-center justify-between gap-2 rounded-t-md px-3 py-1.5"
                      :style="{ backgroundColor: board.accentColor }"
                    >
                      <input
                        v-model="card.title[language]"
                        class="board-input flex-1 text-[1.1em] font-bold text-white placeholder-white/70"
                        placeholder="Titel"
                        @input="markDirty"
                      />
                      <span class="text-[1.1em] font-bold text-white">€</span>
                      <button
                        type="button"
                        class="editor-chrome rounded p-0.5 text-white/80 opacity-0 hover:text-white group-hover/card:opacity-100"
                        :disabled="card.items.length > 0"
                        :title="card.items.length > 0 ? 'Enkel lege kaarten verwijderen' : 'Kaart verwijderen'"
                        @click="removeCard(col, card.id)"
                      >
                        <Trash2 class="size-4" />
                      </button>
                    </div>

                    <draggable
                      v-model="card.items"
                      :group="categoryItemsGroup"
                      item-key="id"
                      handle=".item-drag-handle"
                      class="flex flex-col px-3 py-1"
                      @change="markDirty"
                    >
                      <template #item="{ element: item }">
                        <div class="group/item flex items-center gap-1.5 py-[1px] leading-tight">
                          <GripVertical
                            class="item-drag-handle editor-chrome size-3 shrink-0 cursor-grab text-muted-foreground opacity-0 group-hover/item:opacity-100"
                          />
                          <input
                            v-model="item.name[language]"
                            class="board-input min-w-0 flex-1 font-semibold leading-tight"
                            placeholder="Naam"
                            @input="markDirty"
                          />
                          <input
                            v-model="item.price"
                            class="board-input w-[3.2em] shrink-0 text-right font-bold leading-tight"
                            @input="markDirty"
                          />
                          <button
                            type="button"
                            class="editor-chrome shrink-0 text-muted-foreground opacity-0 hover:text-destructive group-hover/item:opacity-100"
                            @click="removeItem(card, item.id)"
                          >
                            <X class="size-3" />
                          </button>
                        </div>
                      </template>
                    </draggable>

                    <button
                      type="button"
                      class="editor-chrome flex w-full items-center justify-center gap-1 rounded-b-md border-t border-dashed py-1 text-xs text-muted-foreground hover:bg-muted"
                      @click="addItem(card)"
                    >
                      <Plus class="size-3.5" /> Item
                    </button>
                  </div>
                </template>
              </draggable>

              <button
                type="button"
                class="editor-chrome flex items-center justify-center gap-1 rounded border border-dashed py-2 text-xs text-muted-foreground hover:bg-muted"
                @click="addCard(col)"
              >
                <Plus class="size-3.5" /> Kaart
              </button>
            </div>
            </div>

            <button
              type="button"
              class="editor-chrome flex w-10 shrink-0 flex-col items-center justify-center gap-1 self-stretch rounded border border-dashed text-muted-foreground hover:bg-muted"
              title="Kolom toevoegen"
              @click="addCategoryColumn"
            >
              <Plus class="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ─── Drink image dialog ─────────────────────────────────────────────────── -->
    <Dialog v-model:open="imageDialogOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Drankje bewerken</DialogTitle>
          <DialogDescription>Afbeelding(en), referentienaam en volume (bv. "25cl") voor dit vakje.</DialogDescription>
        </DialogHeader>

        <div v-if="editingDrink" class="flex flex-col gap-4">
          <div class="flex gap-3">
            <div v-for="(src, i) in editingDrink.images" :key="i" class="relative">
              <img :src="src" crossorigin="anonymous" class="h-28 w-20 rounded border object-contain" />
              <button
                type="button"
                class="absolute -right-1.5 -top-1.5 rounded-full bg-background p-0.5 shadow hover:text-destructive"
                @click="editingDrink!.images.splice(i, 1)"
              >
                <X class="size-3.5" />
              </button>
            </div>
            <label
              v-if="editingDrink.images.length < 2"
              class="flex h-28 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded border border-dashed text-muted-foreground hover:bg-muted"
            >
              <Upload class="size-4" />
              <span class="text-[10px]">Upload</span>
              <input type="file" accept="image/*" class="hidden" :disabled="uploadingImage" @change="onUploadImage" />
            </label>
          </div>
          <p v-if="uploadingImage" class="text-xs text-muted-foreground">Bezig met uploaden…</p>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-medium">Referentienaam <span class="font-normal text-muted-foreground">(niet zichtbaar op het bord)</span></label>
            <Input v-model="editingDrink.label" placeholder="bv. Coca-Cola" />
          </div>
          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-medium">Volume <span class="font-normal text-muted-foreground">(optioneel, bv. "25cl")</span></label>
            <Input v-model="editingDrinkVolume" placeholder="bv. 25cl" />
          </div>
        </div>

        <DialogFooter>
          <Button @click="closeImageDialog">Klaar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import draggable from "vuedraggable";
import { toPng, toJpeg } from "html-to-image";
import { Plus, Minus, Trash2, X, GripVertical, Image as ImageIcon, Upload, Save, Download } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/lib/useAuth";

interface Bilingual {
  nl: string;
  fr: string;
}
interface DrinkItem {
  id: string;
  label: string;
  price: string;
  volume?: string;
  images: string[];
}
interface DrinkColumn {
  id: string;
  items: DrinkItem[];
}
interface CategoryItem {
  id: string;
  name: Bilingual;
  price: string;
}
interface CategoryCard {
  id: string;
  title: Bilingual;
  items: CategoryItem[];
}
interface CategoryColumn {
  id: string;
  cards: CategoryCard[];
}
interface MenuBoard {
  id: string;
  accentColor: string;
  drinkColumns: DrinkColumn[];
  categoryColumns: CategoryColumn[];
  updatedAt: string;
}

function uid(): string {
  return crypto.randomUUID();
}

// Distinct, stable group identities for vuedraggable — `put` is explicitly scoped
// to each list's own group name. Leaving `put: true` (accept-from-anywhere) let a
// dragged drink (no `.name` field) land inside a category item list and crash
// that card's `item.name[language]` binding.
const drinksGroup = { name: "drinks", pull: true, put: ["drinks"] };
const categoryCardsGroup = { name: "category-cards", pull: true, put: ["category-cards"] };
const categoryItemsGroup = { name: "category-items", pull: true, put: ["category-items"] };

const { loading: authLoading } = useAuth();

const board = ref<MenuBoard>({
  id: "main",
  accentColor: "#c2525f",
  drinkColumns: [],
  categoryColumns: [],
  updatedAt: "",
});

const language = ref<"nl" | "fr">("nl");
const loading = ref(true);
const saving = ref(false);
const exporting = ref(false);
const error = ref("");
const dirty = ref(false);
const exportFormat = ref<"png" | "jpeg">("png");
const exportScale = ref(2);

function markDirty() {
  dirty.value = true;
}

// ─── Category font sizing ───────────────────────────────────────────────────
// One shared, user-adjustable size for every category column — no column is
// ever allowed to run bigger than another. Whatever the fullest column (e.g. a
// 47-row Snacks list) needs to fit is the ceiling for all of them; the global
// fitScale safety net still shrinks everything together if that's set too high.
const categoryBaseFontSize = ref(14);
// Fixed per-card width (not flex-stretched) so "Naam ... Prijs" rows stay snug
// instead of ballooning to fill an equal third of the leftover space. Scales
// a little with the font-size control so longer names still have room to breathe.
const CATEGORY_CARD_WIDTH = computed(() => Math.round(categoryBaseFontSize.value * 23));

// ─── Drink row sizing ─────────────────────────────────────────────────────────
// Columns are already as narrow as their widest image; let them use the full
// available height too, same budget the category area fills — one shared image
// height for every column (not per-column) so rows keep lining up, sized from
// whichever column has the most rows to stack. The images themselves are sized
// a notch below "fills the height on its own" (DRINK_SIZE_SCALE) — the gap
// between rows then expands to soak up exactly that difference, so the area as
// a whole still reaches the bottom of the frame instead of stopping short.
const DRINK_AREA_HEIGHT = 1016; // contentRef's 1080px frame minus its p-8 padding
const DRINK_ROW_GAP_MIN = 24; // floor for the gap — never tighter than this
const DRINK_SIZE_SCALE = 0.88; // a tad smaller than "fills the full height" on its own

const drinkImageHeight = computed(() => {
  const maxRows = Math.max(1, ...board.value.drinkColumns.map((c) => c.items.length));
  const raw = ((DRINK_AREA_HEIGHT - (maxRows - 1) * DRINK_ROW_GAP_MIN) / maxRows) * DRINK_SIZE_SCALE;
  return Math.round(Math.min(220, Math.max(70, raw)));
});

const drinkRowGap = computed(() => {
  const maxRows = Math.max(1, ...board.value.drinkColumns.map((c) => c.items.length));
  if (maxRows <= 1) return DRINK_ROW_GAP_MIN;
  const leftover = DRINK_AREA_HEIGHT - maxRows * drinkImageHeight.value;
  return Math.round(Math.max(DRINK_ROW_GAP_MIN, leftover / (maxRows - 1)));
});

const drinkBadgeSize = computed(() => Math.round(Math.min(48, Math.max(28, drinkImageHeight.value * 0.3))));

async function fetchBoard() {
  loading.value = true;
  error.value = "";
  try {
    const res = await apiFetch("/api/menuboard");
    if (!res.ok) {
      error.value = `Kon het menubord niet laden (${res.status}).`;
      return;
    }
    board.value = (await res.json()) as MenuBoard;
    dirty.value = false;
  } catch {
    error.value = "Kon het menubord niet laden.";
  } finally {
    loading.value = false;
  }
}

watch(
  authLoading,
  (isLoading) => {
    if (!isLoading) fetchBoard();
  },
  { immediate: true },
);

async function save() {
  if (saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const res = await apiFetch("/api/menuboard", {
      method: "PUT",
      body: JSON.stringify({
        accentColor: board.value.accentColor,
        drinkColumns: board.value.drinkColumns,
        categoryColumns: board.value.categoryColumns,
      }),
    });
    if (!res.ok) {
      error.value = `Kon niet opslaan (${res.status}).`;
      return;
    }
    board.value = (await res.json()) as MenuBoard;
    dirty.value = false;
  } catch {
    error.value = "Kon niet opslaan.";
  } finally {
    saving.value = false;
  }
}

// ─── Drinks ─────────────────────────────────────────────────────────────────
function addDrinkColumn() {
  board.value.drinkColumns.push({ id: uid(), items: [] });
  markDirty();
}

function addDrink(col: DrinkColumn) {
  col.items.push({ id: uid(), label: "Nieuw drankje", price: "0,00", images: [] });
  markDirty();
}

function removeDrink(col: DrinkColumn, itemId: string) {
  col.items = col.items.filter((i) => i.id !== itemId);
  markDirty();
}

// ─── Categories ───────────────────────────────────────────────────────────────
function addCategoryColumn() {
  board.value.categoryColumns.push({ id: uid(), cards: [] });
  markDirty();
}

function addCard(col: CategoryColumn) {
  col.cards.push({ id: uid(), title: { nl: "Nieuwe categorie", fr: "Nouvelle catégorie" }, items: [] });
  markDirty();
}

function removeCard(col: CategoryColumn, cardId: string) {
  const card = col.cards.find((c) => c.id === cardId);
  if (card && card.items.length > 0) return;
  col.cards = col.cards.filter((c) => c.id !== cardId);
  markDirty();
}

function addItem(card: CategoryCard) {
  card.items.push({ id: uid(), name: { nl: "Nieuw item", fr: "Nouvel article" }, price: "0,00" });
  markDirty();
}

function removeItem(card: CategoryCard, itemId: string) {
  card.items = card.items.filter((i) => i.id !== itemId);
  markDirty();
}

// ─── Image dialog ─────────────────────────────────────────────────────────────
const imageDialogOpen = ref(false);
const editingDrink = ref<DrinkItem | null>(null);
const uploadingImage = ref(false);

const editingDrinkVolume = computed({
  get: () => editingDrink.value?.volume ?? "",
  set: (v: string) => {
    if (editingDrink.value) editingDrink.value.volume = v;
  },
});

function openImageDialog(item: DrinkItem) {
  editingDrink.value = item;
  imageDialogOpen.value = true;
}

function closeImageDialog() {
  imageDialogOpen.value = false;
  editingDrink.value = null;
  markDirty();
}

async function onUploadImage(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !editingDrink.value) return;

  uploadingImage.value = true;
  try {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiFetch("/api/menuboard/upload-image", { method: "POST", body: formData });
    if (!res.ok) {
      error.value = `Kon de afbeelding niet uploaden (${res.status}).`;
      return;
    }
    const { url } = (await res.json()) as { url: string };
    editingDrink.value.images.push(url);
    markDirty();
  } catch {
    error.value = "Kon de afbeelding niet uploaden.";
  } finally {
    uploadingImage.value = false;
    input.value = "";
  }
}

// ─── 16:9 fit ─────────────────────────────────────────────────────────────────
// The export frame is a fixed 1920x1080 box. Content is measured at its natural
// (untransformed) size — CSS transforms don't affect an element's own offsetHeight
// — and scaled down just enough to fit when it would otherwise overflow.
const FRAME_WIDTH = 1920;
const FRAME_HEIGHT = 1080;
const contentRef = ref<HTMLElement | null>(null);
const fitScale = ref(1);
let resizeObserver: ResizeObserver | null = null;

function recomputeFitScale() {
  const el = contentRef.value;
  if (!el) return;
  // A couple of px of slack so sub-pixel rounding during rasterization never
  // clips a header row — a visually-lossless safety margin, not a real crop.
  fitScale.value = Math.min(1, (FRAME_HEIGHT - 4) / el.offsetHeight, (FRAME_WIDTH - 4) / el.offsetWidth);
}

onMounted(() => {
  if (!contentRef.value) return;
  resizeObserver = new ResizeObserver(recomputeFitScale);
  resizeObserver.observe(contentRef.value);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

// ─── Export ───────────────────────────────────────────────────────────────────
const boardRef = ref<HTMLElement | null>(null);

async function exportBoard() {
  if (!boardRef.value || exporting.value) return;
  exporting.value = true;
  error.value = "";
  try {
    // Wait a tick so the `is-exporting` class (hides drag handles / add-buttons) is painted,
    // then remeasure synchronously — hiding that chrome changes the natural content height,
    // and the ResizeObserver callback isn't guaranteed to have run by this point.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    recomputeFitScale();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const fn = exportFormat.value === "jpeg" ? toJpeg : toPng;
    const dataUrl = await fn(boardRef.value, {
      pixelRatio: exportScale.value,
      backgroundColor: "#ffffff",
      quality: 0.95,
    });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `menubord-${language.value}.${exportFormat.value}`;
    a.click();
  } catch {
    error.value = "Exporteren is mislukt. Controleer of alle afbeeldingen correct laden.";
  } finally {
    exporting.value = false;
  }
}
</script>

<style scoped>
.board-input {
  border: none;
  background: transparent;
  padding: 0;
  height: auto;
  box-shadow: none;
  border-radius: 2px;
}
.board-input:focus,
.board-input:focus-visible {
  outline: 2px solid color-mix(in oklch, var(--ring) 60%, transparent);
  outline-offset: 1px;
  box-shadow: none;
}
.is-exporting .editor-chrome {
  display: none !important;
}
.is-exporting .board-input {
  outline: none !important;
}
</style>
