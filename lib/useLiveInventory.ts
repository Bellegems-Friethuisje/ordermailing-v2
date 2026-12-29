import { computed, onUnmounted, ref, shallowRef } from "vue";
import { apiFetch } from "./apiFetch";

// Live counting: every screen on the same count checks in about once a second,
// sending only the fields its user changed and receiving what others did.

export interface InventoryItem {
  // Absent on counts made before non-orderable products existed.
  source?: "supplier" | "standalone";
  productId: string;
  supplierId: string | null;
  supplierCompanyName: string;
  internalName: string;
  supplierProductName: string;
  quantity: number;
  priceAtCount: number;
  priceUnit: string;
  totalValue: number;
}

export type Field = "quantity" | "price";

export interface Peer {
  sessionId: string;
  name: string;
  color: number;
  focus: { key: string; field: Field } | null;
}

interface Change {
  quantity?: number;
  priceAtCount?: number;
  priceUnit?: string;
}

// Written out in full so Tailwind picks the class names up.
export const PEER_COLORS = [
  { bg: "bg-blue-600", ring: "ring-blue-600", tint: "bg-blue-500/10" },
  { bg: "bg-pink-600", ring: "ring-pink-600", tint: "bg-pink-500/10" },
  { bg: "bg-emerald-600", ring: "ring-emerald-600", tint: "bg-emerald-500/10" },
  { bg: "bg-orange-600", ring: "ring-orange-600", tint: "bg-orange-500/10" },
  { bg: "bg-violet-600", ring: "ring-violet-600", tint: "bg-violet-500/10" },
  { bg: "bg-cyan-600", ring: "ring-cyan-600", tint: "bg-cyan-500/10" },
  { bg: "bg-red-600", ring: "ring-red-600", tint: "bg-red-500/10" },
  { bg: "bg-lime-600", ring: "ring-lime-600", tint: "bg-lime-500/10" },
];

const POLL_MS = 1_200;
const SOON_MS = 150;
const FLASH_MS = 1_500;

export function itemKey(item: InventoryItem): string {
  return `${item.source ?? "supplier"}:${item.productId}`;
}

export function useLiveInventory(countId: () => string) {
  const items = ref<InventoryItem[]>([]);
  const status = ref<"open" | "closed" | null>(null);
  const peers = shallowRef<Peer[]>([]);
  /** How this screen appears to the others. */
  const me = shallowRef<{ name: string; color: number } | null>(null);
  const myFocus = ref<{ key: string; field: Field } | null>(null);
  const saveState = ref<"idle" | "saving" | "saved" | "offline">("idle");
  /** Rows someone else just changed, with that person's colour if known. */
  const flashes = ref(new Map<string, number>());

  const sessionId = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const pending = new Map<string, Change>();
  let rev = -1;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let savedTimer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let stopped = true;

  const endpoint = () => `/api/inventory/${countId()}/sync`;

  function schedule(ms: number) {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void sync(), ms);
  }

  /** One request at a time, so an older answer can never arrive after a newer one. */
  function sync(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = roundTrip().finally(() => {
      running = null;
      const now = again;
      again = false;
      // A hidden tab goes quiet, but never while it still holds unsent counts.
      if (now) schedule(0);
      else if (!document.hidden || pending.size > 0) schedule(POLL_MS);
    });
    return running;
  }

  async function roundTrip() {
    const sent = new Map(pending);
    pending.clear();
    if (sent.size > 0) saveState.value = "saving";
    try {
      const res = await apiFetch(endpoint(), {
        method: "POST",
        body: JSON.stringify({
          sessionId,
          rev,
          focus: document.hidden ? null : myFocus.value,
          changes: [...sent].map(([key, change]) => ({ key, ...change })),
        }),
      });
      if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
      const data = (await res.json()) as {
        rev: number;
        status: "open" | "closed";
        peers: Peer[];
        me?: { name: string; color: number };
        items?: InventoryItem[];
      };
      status.value = data.status;
      peers.value = data.peers;
      me.value = data.me ?? me.value;
      if (data.status === "closed") pending.clear();
      if (data.items) applyRemote(data.items, sent);
      rev = data.rev;
      if (sent.size > 0 && data.status === "open") {
        saveState.value = "saved";
        if (savedTimer) clearTimeout(savedTimer);
        savedTimer = setTimeout(() => (saveState.value = "idle"), 3000);
      } else if (saveState.value !== "saved") {
        saveState.value = "idle";
      }
    } catch {
      // Put the unsent edits back; anything typed since then is newer and wins.
      for (const [key, change] of sent) pending.set(key, { ...change, ...pending.get(key) });
      saveState.value = "offline";
    }
  }

  function applyRemote(remote: InventoryItem[], sent: Map<string, Change>) {
    const local = new Map(items.value.map((item) => [itemKey(item), item]));
    const first = rev === -1;
    items.value = remote.map((incoming) => {
      const key = itemKey(incoming);
      const item = local.get(key);
      if (!item) return incoming;
      // Fields typed while this request was under way stay as they are.
      const mine = pending.get(key) ?? {};
      let changed = false;
      // Compared as numbers so a half-typed (empty) field is not turned into "0".
      if (mine.quantity === undefined && Number(item.quantity) !== incoming.quantity) {
        item.quantity = incoming.quantity;
        changed = true;
      }
      if (mine.priceAtCount === undefined && item.priceAtCount !== incoming.priceAtCount) {
        item.priceAtCount = incoming.priceAtCount;
        changed = true;
      }
      if (mine.priceUnit === undefined && item.priceUnit !== incoming.priceUnit) {
        item.priceUnit = incoming.priceUnit;
        changed = true;
      }
      if (changed && !first && !sent.has(key)) flash(key);
      return item;
    });
  }

  function flash(key: string) {
    const color = peers.value.find((p) => p.focus?.key === key)?.color ?? -1;
    flashes.value.set(key, color);
    setTimeout(() => flashes.value.delete(key), FLASH_MS);
  }

  function queue(item: InventoryItem, change: Change) {
    const key = itemKey(item);
    pending.set(key, { ...pending.get(key), ...change });
    saveState.value = "saving";
    schedule(SOON_MS);
    if (running) again = true;
  }

  function setQuantity(item: InventoryItem, value: string | number) {
    item.quantity = value as number;
    queue(item, { quantity: Number(value) || 0 });
  }

  function setPrice(item: InventoryItem, price: number, unit: string) {
    item.priceAtCount = Number(price) || 0;
    item.priceUnit = unit;
    queue(item, { priceAtCount: item.priceAtCount, priceUnit: unit });
  }

  function focus(item: InventoryItem, field: Field) {
    myFocus.value = { key: itemKey(item), field };
    schedule(SOON_MS);
  }

  function blur(item?: InventoryItem) {
    if (item && myFocus.value?.key !== itemKey(item)) return;
    myFocus.value = null;
    schedule(SOON_MS);
  }

  /** Send anything still waiting and return once the server has it. */
  async function flush() {
    do {
      await sync();
      if (running) await running;
    } while (pending.size > 0 && saveState.value !== "offline");
  }

  /** Editors per row, so the page can draw their coloured outlines. */
  const editors = computed(() => {
    const map = new Map<string, Peer[]>();
    for (const peer of peers.value) {
      if (!peer.focus) continue;
      map.set(peer.focus.key, [...(map.get(peer.focus.key) ?? []), peer]);
    }
    return map;
  });

  function leave() {
    // `keepalive` lets the request outlive a closing tab.
    void apiFetch(endpoint(), {
      method: "POST",
      keepalive: true,
      body: JSON.stringify({ sessionId, rev, leave: true }),
    }).catch(() => {});
  }

  function onVisibility() {
    if (document.hidden) {
      if (pending.size > 0) void sync();
      leave();
    } else {
      void sync();
    }
  }

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (pending.size > 0) event.preventDefault();
  }

  const onOnline = () => void sync();

  function start() {
    if (!stopped) return;
    stopped = false;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("online", onOnline);
    return sync();
  }

  onUnmounted(() => {
    if (stopped) return;
    if (pending.size > 0) void sync();
    stopped = true;
    if (timer) clearTimeout(timer);
    if (savedTimer) clearTimeout(savedTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("online", onOnline);
    leave();
  });

  return {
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
  };
}
