<template>
  <TopLoader :loading="loading">
    <div class="flex flex-col gap-6">
      <!-- Breadcrumb -->
      <div class="flex items-center gap-1.5 text-sm text-muted-foreground">
        <a href="/inventory" class="hover:text-foreground">Inventarisatie</a>
        <span>/</span>
        <span class="truncate font-medium text-foreground">{{ inventory?.label ?? "…" }}</span>
      </div>
      <!-- Page header -->
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <h1 class="text-2xl font-bold tracking-tight">{{ inventory?.label ?? "Laden…" }}</h1>
            <Badge v-if="inventory" :variant="isOpen ? 'default' : 'secondary'">
              {{ isOpen ? "Open" : "Gesloten" }}
            </Badge>
          </div>
          <p class="text-sm text-muted-foreground">
            {{ isOpen ? "Voer het aantal stuks in per product." : "Telling afgesloten." }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button v-if="isOpen" variant="outline" @click="openAddProduct">
            <Plus class="mr-2 size-4" />
            Product toevoegen
          </Button>
          <Button variant="outline" :disabled="loading || exporting || items.length === 0" @click="exportExcel">
            <Loader2 v-if="exporting" class="mr-2 size-4 animate-spin" />
            <Download v-else class="mr-2 size-4" />
            Excel
          </Button>
          <Button variant="outline" :disabled="statusSaving || loading" @click="toggleStatus">
            <Loader2 v-if="statusSaving" class="mr-2 size-4 animate-spin" />
            <Lock v-else-if="isOpen" class="mr-2 size-4" />
            <LockOpen v-else class="mr-2 size-4" />
            {{ isOpen ? "Afsluiten" : "Heropenen" }}
          </Button>
        </div>
      </div>

      <!-- Who else is here -->
      <div v-if="peers.length > 0" class="-mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span class="text-muted-foreground">Telt mee:</span>
        <span v-for="peer in peers" :key="peer.sessionId" class="flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5">
          <span
            class="flex size-6 items-center justify-center rounded-full text-xs font-semibold text-white"
            :class="PEER_COLORS[peer.color].bg"
          >
            {{ peer.name.charAt(0).toUpperCase() }}
          </span>
          {{ peer.name }}
        </span>
        <span v-if="me" class="text-muted-foreground">· jij bent {{ me.name }}</span>
      </div>

      <!-- Summary bar -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="rounded-lg border bg-card p-4">
          <p class="mb-1 text-xs font-medium text-muted-foreground">Totale waarde</p>
          <p class="text-2xl font-bold tabular-nums text-primary">{{ formatCurrency(totalValue) }}</p>
        </div>
        <div class="rounded-lg border bg-card p-4">
          <p class="mb-1 text-xs font-medium text-muted-foreground">Producten geteld</p>
          <p class="text-2xl font-bold tabular-nums">
            {{ countedCount }}<span class="text-sm font-normal text-muted-foreground">/{{ items.length }}</span>
          </p>
        </div>
        <div class="rounded-lg border bg-card p-4">
          <p class="mb-1 text-xs font-medium text-muted-foreground">Leveranciers</p>
          <p class="text-2xl font-bold tabular-nums">{{ supplierGroups.length }}</p>
        </div>
        <div class="rounded-lg border bg-card p-4">
          <p class="mb-1 text-xs font-medium text-muted-foreground">Zonder prijs</p>
          <p
            class="text-2xl font-bold tabular-nums"
            :class="noPriceCount > 0 ? 'text-amber-600 dark:text-amber-400' : ''"
          >
            {{ noPriceCount }}
          </p>
        </div>
      </div>

      <!-- Search + filter -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div class="relative flex-1 sm:max-w-xs">
          <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="searchQuery" placeholder="Product zoeken…" class="pl-9" />
        </div>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" :variant="filterMode === 'all' ? 'default' : 'outline'" @click="filterMode = 'all'">
            Alles
          </Button>
          <Button size="sm" :variant="filterMode === 'counted' ? 'default' : 'outline'" @click="filterMode = 'counted'">
            Geteld
          </Button>
          <Button size="sm" :variant="filterMode === 'empty' ? 'default' : 'outline'" @click="filterMode = 'empty'">
            Leeg
          </Button>
          <Button size="sm" :variant="filterMode === 'noprice' ? 'default' : 'outline'" @click="filterMode = 'noprice'">
            Geen prijs
          </Button>
        </div>
      </div>

      <!-- Supplier groups -->
      <div
        v-for="group in filteredGroups"
        :key="group.key"
        class="flex flex-col gap-0 overflow-hidden rounded-lg border"
      >
        <!-- Group header -->
        <div
          class="flex cursor-pointer items-center justify-between bg-muted/50 px-4 py-3 transition-colors hover:bg-muted/70"
          @click="toggleGroup(group.key)"
        >
          <div class="flex items-center gap-3">
            <ChevronDown
              class="size-4 text-muted-foreground transition-transform duration-200"
              :class="{ '-rotate-90': collapsedGroups.has(group.key) }"
            />
            <span class="font-semibold">{{ group.supplierCompanyName }}</span>
            <span
              v-for="peer in groupPeers(group)"
              :key="peer.sessionId"
              class="size-2.5 rounded-full"
              :class="PEER_COLORS[peer.color].bg"
              :title="`${peer.name} is hier bezig`"
            />
            <span class="text-sm text-muted-foreground">
              {{ group.items.length }} product{{ group.items.length !== 1 ? "en" : "" }}
            </span>
          </div>
          <div class="flex items-center gap-4 text-sm">
            <span class="hidden text-muted-foreground sm:inline">
              {{ group.items.filter((i) => i.quantity > 0).length }}/{{ group.items.length }} geteld
            </span>
            <span class="font-medium tabular-nums">
              {{ formatCurrency(group.items.reduce((s, i) => s + i.quantity * i.priceAtCount, 0)) }}
            </span>
          </div>
        </div>

        <!-- Products table -->
        <div v-show="!collapsedGroups.has(group.key)">
          <table class="w-full table-fixed text-sm">
            <thead class="border-b bg-background">
              <tr>
                <th class="px-2 py-2 text-left font-medium text-muted-foreground sm:px-4">Ons naam</th>
                <th class="hidden px-4 py-2 text-left font-medium text-muted-foreground sm:table-cell">
                  {{ group.isStandalone ? "Categorie" : "Leveranciernaam" }}
                </th>
                <th class="hidden w-28 px-4 py-2 text-right font-medium text-muted-foreground sm:table-cell">Prijs</th>
                <th class="w-[8.5rem] px-2 py-2 text-right font-medium text-muted-foreground sm:w-32 sm:px-4">Aantal</th>
                <th class="hidden w-28 px-4 py-2 text-right font-medium text-muted-foreground sm:table-cell">Totaal</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <tr
                v-for="item in group.items"
                :key="itemKey(item)"
                class="transition-colors duration-500"
                :class="[rowTint(item) || 'hover:bg-muted/30', { 'opacity-50': !matchesFilter(item) }]"
              >
                <td class="break-words px-2 py-2 font-medium [overflow-wrap:anywhere] sm:px-4">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span class="min-w-0">{{ item.internalName }}</span>
                    <Badge v-if="item.source === 'standalone'" variant="secondary" class="shrink-0 font-normal">
                      Overig
                    </Badge>
                  </div>
                  <!-- Phone: price under the name, tap to change it -->
                  <button
                    type="button"
                    class="mt-0.5 flex items-center gap-1 rounded text-xs font-normal tabular-nums sm:hidden"
                    :class="[
                      outline(item, 'price'),
                      item.priceAtCount > 0 ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400',
                    ]"
                    :disabled="!isOpen"
                    @click="openPriceEdit(item)"
                  >
                    <template v-if="item.priceAtCount > 0">
                      {{ formatCurrency(item.priceAtCount) }}/{{ item.priceUnit ?? "stuk" }}
                    </template>
                    <template v-else>Geen prijs</template>
                    <Pencil v-if="isOpen" class="size-3" />
                  </button>
                </td>
                <td class="hidden px-4 py-2 text-muted-foreground sm:table-cell">{{ item.supplierProductName }}</td>
                <td class="hidden px-4 py-2 text-right sm:table-cell">
                  <div
                    class="relative flex items-center justify-end gap-1 rounded-md"
                    :class="outline(item, 'price')"
                  >
                    <span
                      v-for="peer in editorsOf(item, 'price')"
                      :key="peer.sessionId"
                      class="pointer-events-none absolute -top-3.5 right-0 z-10 whitespace-nowrap rounded-t px-1 text-[10px] font-medium leading-3.5 text-white"
                      :class="PEER_COLORS[peer.color].bg"
                    >
                      {{ peer.name }}
                    </span>
                    <span v-if="item.priceAtCount > 0" class="tabular-nums text-muted-foreground">
                      {{ formatCurrency(item.priceAtCount)
                      }}<span class="block text-xs sm:inline">/{{ item.priceUnit ?? "stuk" }}</span>
                    </span>
                    <button
                      v-if="isOpen"
                      class="rounded p-0.5 text-muted-foreground hover:text-foreground"
                      :title="item.priceAtCount > 0 ? 'Prijs aanpassen' : 'Prijs instellen'"
                      @click="openPriceEdit(item)"
                    >
                      <Pencil class="size-3" />
                    </button>
                    <span v-if="item.priceAtCount === 0" class="text-xs text-amber-600 dark:text-amber-400">—</span>
                  </div>
                </td>
                <td class="px-2 py-1.5 text-right">
                  <div class="relative ml-auto w-fit rounded-md" :class="outline(item, 'quantity')">
                    <!-- Name tags of the others in this field -->
                    <div class="pointer-events-none absolute -top-3.5 right-0 z-10 flex gap-0.5">
                      <span
                        v-for="peer in editorsOf(item, 'quantity')"
                        :key="peer.sessionId"
                        class="whitespace-nowrap rounded-t px-1 text-[10px] font-medium leading-3.5 text-white"
                        :class="PEER_COLORS[peer.color].bg"
                      >
                        {{ peer.name }}
                      </span>
                    </div>
                    <!-- Mobile: stepper (hold to keep counting, tap the number to type it) -->
                    <div class="flex select-none items-center justify-end gap-1 sm:hidden">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        class="h-8 w-8 shrink-0 touch-manipulation [-webkit-touch-callout:none]"
                        :aria-label="`Eén minder: ${item.internalName}`"
                        :disabled="!isOpen || item.quantity <= 0"
                        @pointerdown="startHold($event, item, -1)"
                        @pointerup="stopHold"
                        @pointerleave="stopHold"
                        @pointercancel="stopHold"
                        @click="tapStep(item, -1)"
                        @contextmenu.prevent
                      >
                        <Minus class="size-3" />
                      </Button>
                      <button
                        type="button"
                        class="h-8 min-w-10 rounded-md px-1 text-center text-sm font-medium tabular-nums underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 hover:bg-muted disabled:no-underline"
                        :aria-label="`Aantal invullen: ${item.internalName}`"
                        :disabled="!isOpen"
                        @click="openAmount(item)"
                      >
                        {{ item.quantity || 0 }}
                      </button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        class="h-8 w-8 shrink-0 touch-manipulation [-webkit-touch-callout:none]"
                        :aria-label="`Eén meer: ${item.internalName}`"
                        :disabled="!isOpen"
                        @pointerdown="startHold($event, item, 1)"
                        @pointerup="stopHold"
                        @pointerleave="stopHold"
                        @pointercancel="stopHold"
                        @click="tapStep(item, 1)"
                        @contextmenu.prevent
                      >
                        <Plus class="size-3" />
                      </Button>
                    </div>
                    <!-- Desktop: number input -->
                    <Input
                      :model-value="item.quantity"
                      type="number"
                      min="0"
                      step="1"
                      class="hidden h-8 w-24 text-right tabular-nums sm:block"
                      :disabled="!isOpen"
                      @update:model-value="(v: string | number) => setQuantity(item, v)"
                      @focus="onFocus($event, item)"
                      @blur="blur(item)"
                    />
                  </div>
                </td>
                <td class="hidden px-4 py-2 text-right font-medium tabular-nums sm:table-cell">
                  {{
                    item.quantity > 0 && item.priceAtCount > 0 ? formatCurrency(item.quantity * item.priceAtCount) : "—"
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div
        v-if="!loading && filteredGroups.length === 0"
        class="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground"
      >
        Geen producten gevonden.
      </div>

      <!-- Status bar: everything saves and syncs by itself -->
      <div v-if="isOpen" class="sticky bottom-4 flex justify-end">
        <div class="flex items-center gap-4 rounded-xl border bg-background/95 px-4 py-3 text-xs shadow-lg backdrop-blur">
          <span class="text-sm text-muted-foreground">
            Totaal: <strong class="text-foreground">{{ formatCurrency(totalValue) }}</strong>
          </span>
          <span class="flex items-center gap-1.5">
            <template v-if="saveState === 'saving'">
              <Loader2 class="size-3.5 shrink-0 animate-spin text-muted-foreground" />
              <span class="text-muted-foreground">Opslaan…</span>
            </template>
            <template v-else-if="saveState === 'offline'">
              <CloudOff class="size-3.5 shrink-0 text-amber-500" />
              <span class="text-amber-500">Offline, opnieuw proberen…</span>
            </template>
            <template v-else>
              <Cloud class="size-3.5 shrink-0 text-green-500" />
              <span class="text-green-500">{{ saveState === "saved" ? "Opgeslagen" : "Live" }}</span>
            </template>
          </span>
        </div>
      </div>
    </div>
  </TopLoader>

  <!-- Edit price dialog -->
  <Dialog :open="priceEditOpen" @update:open="(v: boolean) => (v ? null : closePriceEdit())">
    <DialogContent class="sm:max-w-xs">
      <DialogHeader>
        <DialogTitle>Prijs aanpassen</DialogTitle>
        <DialogDescription>{{ priceEditItem?.internalName }}</DialogDescription>
      </DialogHeader>
      <div class="flex flex-col gap-3 py-2">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium">Eenheid</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="unit in PRICE_UNITS"
              :key="unit"
              type="button"
              class="rounded-md border px-2.5 py-1 text-sm transition-colors"
              :class="
                priceEditUnit === unit
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              "
              @click="priceEditUnit = unit"
            >
              {{ unit }}
            </button>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium">Prijs per {{ priceEditUnit }} (€)</label>
          <Input v-model.number="priceEditValue" type="number" min="0" step="0.01" placeholder="0.00" />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" @click="closePriceEdit">Annuleren</Button>
        <Button @click="applyPriceEdit">Opslaan</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- Type an amount (opened by tapping the number on a phone) -->
  <Dialog :open="amountItem !== null" @update:open="(v: boolean) => (v ? null : closeAmount())">
    <DialogContent class="top-[30%] sm:max-w-xs">
      <DialogHeader>
        <DialogTitle>Aantal invullen</DialogTitle>
        <DialogDescription>{{ amountItem?.internalName }} ({{ amountItem?.priceUnit ?? "stuk" }})</DialogDescription>
      </DialogHeader>
      <form class="flex flex-col gap-4" @submit.prevent="applyAmount">
        <Input
          v-model="amountValue"
          type="number"
          inputmode="decimal"
          min="0"
          step="any"
          placeholder="0"
          class="h-12 text-center text-2xl tabular-nums md:text-2xl"
          autofocus
          @focus="($event.target as HTMLInputElement).select()"
        />
        <DialogFooter>
          <Button type="button" variant="outline" @click="closeAmount">Annuleren</Button>
          <Button type="submit">Opslaan</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>

  <!-- Add product to a running count -->
  <Dialog v-model:open="addOpen">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Product toevoegen</DialogTitle>
        <DialogDescription>
          Voeg een overig product toe aan deze telling. Reeds ingevulde aantallen blijven staan.
        </DialogDescription>
      </DialogHeader>

      <!-- Pick from the catalogue -->
      <div v-if="!creatingNew" class="flex flex-col gap-3 py-2">
        <div class="relative">
          <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="addSearch" placeholder="Zoeken…" class="pl-9" />
        </div>
        <div class="max-h-64 overflow-y-auto rounded-md border">
          <p v-if="addCandidates.length === 0" class="px-3 py-6 text-center text-sm text-muted-foreground">
            {{ catalogue.length === 0 ? "Nog geen overige producten." : "Alles staat al in deze telling." }}
          </p>
          <label
            v-for="product in addCandidates"
            :key="product.id"
            class="flex cursor-pointer items-center gap-3 border-b px-3 py-2 last:border-b-0 hover:bg-muted/50"
          >
            <Checkbox
              :model-value="addSelection.has(product.id)"
              @update:model-value="(v: boolean) => toggleSelection(product.id, v)"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{{ product.name }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{ product.category }}</span>
            </span>
            <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
              {{ product.price > 0 ? `${formatCurrency(product.price)}/${product.priceUnit}` : "geen prijs" }}
            </span>
          </label>
        </div>
        <Button variant="outline" size="sm" @click="startCreateNew">
          <Plus class="mr-2 size-4" />
          Nieuw product aanmaken
        </Button>
      </div>

      <!-- Create one inline -->
      <div v-else class="grid gap-3 py-2 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5 sm:col-span-2">
          <label class="text-sm font-medium">Naam</label>
          <Input v-model="newProduct.name" placeholder="Frietzakken groot" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium">Categorie</label>
          <Input v-model="newProduct.category" placeholder="Verpakking" />
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium">Prijs (€)</label>
          <Input v-model.number="newProduct.price" type="number" min="0" step="0.01" placeholder="0.00" />
        </div>
        <div class="flex flex-col gap-1.5 sm:col-span-2">
          <label class="text-sm font-medium">Eenheid</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="unit in PRICE_UNITS"
              :key="unit"
              type="button"
              class="rounded-md border px-2.5 py-1 text-sm transition-colors"
              :class="
                newProduct.priceUnit === unit
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              "
              @click="newProduct.priceUnit = unit"
            >
              {{ unit }}
            </button>
          </div>
        </div>
        <Button variant="ghost" size="sm" class="justify-start sm:col-span-2" @click="creatingNew = false">
          <ChevronDown class="mr-2 size-4 rotate-90" />
          Terug naar de lijst
        </Button>
      </div>

      <p v-if="addError" class="text-sm text-destructive">{{ addError }}</p>
      <DialogFooter>
        <Button variant="outline" :disabled="adding" @click="addOpen = false">Annuleren</Button>
        <Button
          :disabled="adding || (creatingNew ? !newProduct.name.trim() : addSelection.size === 0)"
          @click="addProducts"
        >
          <Loader2 v-if="adding" class="mr-2 size-4 animate-spin" />
          Toevoegen
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onUnmounted } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import {
  Search,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  Download,
  ChevronDown,
  Cloud,
  CloudOff,
  Minus,
  Plus,
} from "lucide-vue-next";
import TopLoader from "@/components/ui/top-loader/TopLoader.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/lib/useAuth";
import {
  itemKey,
  PEER_COLORS,
  useLiveInventory,
  type Field,
  type InventoryItem,
  type Peer,
} from "@/lib/useLiveInventory";

interface InventoryDoc {
  id: string;
  year: number;
  label: string;
  status: "open" | "closed";
  startedAt: string;
  closedAt?: string;
  items: InventoryItem[];
}

interface StandaloneProduct {
  id: string;
  name: string;
  category: string;
  price: number;
  priceUnit: string;
}

interface SupplierGroup {
  key: string;
  supplierCompanyName: string;
  isStandalone: boolean;
  items: InventoryItem[];
}

const STANDALONE_KEY = "__standalone__";
const PRICE_UNITS = ["stuk", "kg", "doos", "pakket", "emmer", "liter", "rol", "zak", "blik", "pot", "fles"];

const pageContext = usePageContext();
const inventoryId = computed(() => (pageContext.routeParams as Record<string, string>)?.id);

const { loading: authLoading } = useAuth();
const loading = ref(true);
const statusSaving = ref(false);
const exporting = ref(false);

const inventory = ref<InventoryDoc | null>(null);
const {
  items,
  status,
  peers,
  me,
  editors,
  flashes,
  saveState,
  myFocus,
  start,
  flush,
  setQuantity,
  setPrice,
  focus,
  blur,
} = useLiveInventory(() => inventoryId.value);
const isOpen = computed(() => inventory.value?.status === "open");
// Somebody else can close or reopen the count while this screen is up.
watch(status, (next) => {
  if (next && inventory.value) inventory.value.status = next;
});

const searchQuery = ref("");
const filterMode = ref<"all" | "counted" | "empty" | "noprice">("all");
const collapsedGroups = ref(new Set<string>());

const priceEditOpen = ref(false);
const priceEditItem = ref<InventoryItem | null>(null);
const priceEditValue = ref(0);
const priceEditUnit = ref("stuk");

const addOpen = ref(false);
const adding = ref(false);
const addError = ref("");
const addSearch = ref("");
const addSelection = ref(new Set<string>());
const catalogue = ref<StandaloneProduct[]>([]);
const creatingNew = ref(false);
const newProduct = reactive({ name: "", category: "", price: 0, priceUnit: "stuk" });

watch(
  authLoading,
  (v) => {
    if (!v) fetchInventory();
  },
  { immediate: true },
);

async function fetchInventory() {
  loading.value = true;
  try {
    const res = await apiFetch(`/api/inventory/${inventoryId.value}`);
    if (!res.ok) throw new Error(`Failed to load count: ${res.status}`);
    inventory.value = (await res.json()) as InventoryDoc;
    items.value = (inventory.value.items ?? []).map((i) => ({ ...i }));
    void start();
  } catch {
    inventory.value = null;
  } finally {
    loading.value = false;
  }
}

// ─── Computed ─────────────────────────────────────────────────────────────────
const totalValue = computed(() => items.value.reduce((s, i) => s + i.quantity * i.priceAtCount, 0));
const countedCount = computed(() => items.value.filter((i) => i.quantity > 0).length);
const noPriceCount = computed(() => items.value.filter((i) => i.priceAtCount === 0).length);

function groupKey(item: InventoryItem): string {
  return item.source === "standalone" ? STANDALONE_KEY : (item.supplierId ?? "");
}

const supplierGroups = computed<SupplierGroup[]>(() => {
  const map = new Map<string, SupplierGroup>();
  for (const item of items.value) {
    const key = groupKey(item);
    if (!map.has(key)) {
      map.set(key, {
        key,
        supplierCompanyName: item.supplierCompanyName,
        isStandalone: key === STANDALONE_KEY,
        items: [],
      });
    }
    map.get(key)!.items.push(item);
  }
  // Non-orderable products always sit below the supplier groups.
  return [...map.values()].sort((a, b) => {
    if (a.isStandalone !== b.isStandalone) return a.isStandalone ? 1 : -1;
    return a.supplierCompanyName.localeCompare(b.supplierCompanyName);
  });
});

function matchesFilter(item: InventoryItem): boolean {
  if (filterMode.value === "counted") return item.quantity > 0;
  if (filterMode.value === "empty") return item.quantity === 0;
  if (filterMode.value === "noprice") return item.priceAtCount === 0;
  return true;
}

function matchesSearch(item: InventoryItem): boolean {
  if (!searchQuery.value) return true;
  const q = searchQuery.value.toLowerCase();
  return item.internalName.toLowerCase().includes(q) || item.supplierProductName.toLowerCase().includes(q);
}

const filteredGroups = computed<SupplierGroup[]>(() => {
  return supplierGroups.value
    .map((group) => ({
      ...group,
      items: group.items.filter(
        // The row being typed in stays put, even once it stops matching the filter.
        (i) => matchesSearch(i) && (matchesFilter(i) || itemKey(i) === myFocus.value?.key),
      ),
    }))
    .filter((g) => g.items.length > 0);
});

// ─── Actions ──────────────────────────────────────────────────────────────────
function toggleGroup(key: string) {
  if (collapsedGroups.value.has(key)) {
    collapsedGroups.value.delete(key);
  } else {
    collapsedGroups.value.add(key);
  }
}

// ─── Others editing ───────────────────────────────────────────────────────────
function editorsOf(item: InventoryItem, field: Field): Peer[] {
  return (editors.value.get(itemKey(item)) ?? []).filter((p) => p.focus?.field === field);
}

function outline(item: InventoryItem, field: Field): string {
  const [first] = editorsOf(item, field);
  return first ? `ring-2 ${PEER_COLORS[first.color].ring}` : "";
}

function rowTint(item: InventoryItem): string {
  const color = flashes.value.get(itemKey(item));
  if (color === undefined) return "";
  return color < 0 ? "bg-primary/10" : PEER_COLORS[color].tint;
}

function groupPeers(group: SupplierGroup): Peer[] {
  const keys = new Set(group.items.map(itemKey));
  return peers.value.filter((p) => p.focus && keys.has(p.focus.key));
}

// ─── Editing ──────────────────────────────────────────────────────────────────
function onFocus(event: Event, item: InventoryItem) {
  (event.target as HTMLInputElement).select();
  focus(item, "quantity");
}

// A stepper has no focus to lose, so its outline fades a few seconds after the last tap.
let stepTimer: ReturnType<typeof setTimeout> | undefined;
function step(item: InventoryItem, delta: number) {
  focus(item, "quantity");
  setQuantity(item, Math.max(0, (Number(item.quantity) || 0) + delta));
  clearTimeout(stepTimer);
  stepTimer = setTimeout(() => blur(item), 4000);
}

// ─── Press and hold ───────────────────────────────────────────────────────────
// A tap counts once (on release, so that scrolling past a button changes
// nothing). Keeping it pressed repeats, faster the longer it is held.
const HOLD_DELAY_MS = 400;
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let held = false;

function startHold(event: PointerEvent, item: InventoryItem, delta: number) {
  if (event.button !== 0) return;
  stopHold();
  held = false;
  let repeats = 0;
  const repeat = () => {
    // Stop at zero: the button is disabled there and would never report release.
    if (!isOpen.value || (delta < 0 && !(Number(item.quantity) > 0))) return;
    held = true;
    step(item, delta);
    repeats++;
    holdTimer = setTimeout(repeat, repeats < 10 ? 120 : 50);
  };
  holdTimer = setTimeout(repeat, HOLD_DELAY_MS);
}

function stopHold() {
  clearTimeout(holdTimer);
}

function tapStep(item: InventoryItem, delta: number) {
  // The click that ends a hold has already been counted.
  if (held) held = false;
  else step(item, delta);
}

onUnmounted(() => {
  stopHold();
  clearTimeout(stepTimer);
});

// ─── Typing an amount ─────────────────────────────────────────────────────────
const amountItem = ref<InventoryItem | null>(null);
const amountValue = ref<string | number>("");

function openAmount(item: InventoryItem) {
  clearTimeout(stepTimer);
  amountItem.value = item;
  amountValue.value = Number(item.quantity) || "";
  focus(item, "quantity");
}

function applyAmount() {
  if (!amountItem.value) return;
  setQuantity(amountItem.value, Math.max(0, Number(amountValue.value) || 0));
  closeAmount();
}

function closeAmount() {
  if (amountItem.value) blur(amountItem.value);
  amountItem.value = null;
}

async function exportExcel() {
  if (!inventory.value) return;
  exporting.value = true;
  try {
    // Include what was just typed and what the others counted.
    await flush();
    // Loaded on demand: the spreadsheet library is large and rarely needed.
    const { downloadInventoryExcel } = await import("@/lib/inventoryExcel");
    const countedOn = new Date(inventory.value.closedAt ?? Date.now());
    downloadInventoryExcel(items.value, inventory.value.label, countedOn);
  } finally {
    exporting.value = false;
  }
}

async function toggleStatus() {
  if (!inventory.value) return;
  statusSaving.value = true;
  try {
    // Save while it is still open — a closed count refuses item writes.
    if (isOpen.value) await flush();
    const newStatus = isOpen.value ? "closed" : "open";
    await apiFetch(`/api/inventory/${inventoryId.value}`, {
      method: "PATCH",
      body: JSON.stringify({ status: newStatus }),
    });
    inventory.value.status = newStatus;
  } finally {
    statusSaving.value = false;
  }
}

function openPriceEdit(item: InventoryItem) {
  priceEditItem.value = item;
  priceEditValue.value = item.priceAtCount;
  priceEditUnit.value = item.priceUnit ?? "stuk";
  priceEditOpen.value = true;
  focus(item, "price");
}

function applyPriceEdit() {
  if (!priceEditItem.value) return;
  setPrice(priceEditItem.value, priceEditValue.value, priceEditUnit.value);
  closePriceEdit();
}

function closePriceEdit() {
  priceEditOpen.value = false;
  if (priceEditItem.value) blur(priceEditItem.value);
}

// ─── Adding products mid-count ────────────────────────────────────────────────
async function openAddProduct() {
  addError.value = "";
  addSearch.value = "";
  addSelection.value = new Set();
  creatingNew.value = false;
  newProduct.name = "";
  newProduct.category = "";
  newProduct.price = 0;
  newProduct.priceUnit = "stuk";
  addOpen.value = true;
  try {
    const res = await apiFetch("/api/inventory/products");
    catalogue.value = await res.json();
  } catch {
    catalogue.value = [];
  }
}

const presentStandaloneIds = computed(
  () => new Set(items.value.filter((i) => i.source === "standalone").map((i) => i.productId)),
);

const addCandidates = computed(() => {
  const q = addSearch.value.trim().toLowerCase();
  return catalogue.value.filter(
    (p) =>
      !presentStandaloneIds.value.has(p.id) &&
      (!q || p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q)),
  );
});

function toggleSelection(id: string, selected: boolean) {
  const next = new Set(addSelection.value);
  if (selected) next.add(id);
  else next.delete(id);
  addSelection.value = next;
}

function startCreateNew() {
  addError.value = "";
  newProduct.name = addSearch.value.trim();
  creatingNew.value = true;
}

async function addProducts() {
  adding.value = true;
  addError.value = "";
  try {
    const productIds = [...addSelection.value];

    if (creatingNew.value) {
      if (!newProduct.name.trim()) return;
      const res = await apiFetch("/api/inventory/products", {
        method: "POST",
        body: JSON.stringify({ ...newProduct }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        addError.value = (err as { message?: string }).message ?? `Aanmaken mislukt (${res.status})`;
        return;
      }
      productIds.push((await res.json()).id);
    }

    if (productIds.length === 0) return;

    const res = await apiFetch(`/api/inventory/${inventoryId.value}/items/add`, {
      method: "POST",
      body: JSON.stringify({ items: productIds.map((productId) => ({ source: "standalone", productId })) }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      addError.value = (err as { message?: string }).message ?? `Toevoegen mislukt (${res.status})`;
      return;
    }

    await flush();
    addOpen.value = false;
  } finally {
    adding.value = false;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatCurrency(val: number) {
  return new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" }).format(val);
}
</script>
