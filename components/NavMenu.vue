<template>
  <SidebarMenu>
    <SidebarMenuItem v-for="entry in entries" :key="entry.label">
      <Collapsible v-if="entry.children" :open="isOpen(entry)" class="group/collapsible" @update:open="(value: boolean) => setGroup(entry, value)">
        <CollapsibleTrigger as-child>
          <SidebarMenuButton :tooltip="entry.label" :is-active="state === 'collapsed' && !isMobile && containsActive(entry)" class="cursor-pointer">
            <component :is="entry.icon" />
            <span>{{ entry.label }}</span>
            <ChevronRight class="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 group-data-[collapsible=icon]:hidden motion-reduce:transition-none" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent class="overflow-hidden data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up motion-reduce:animate-none">
          <SidebarMenuSub>
            <SidebarMenuSubItem v-for="child in entry.children" :key="child.url">
              <SidebarMenuSubButton :href="child.url" :is-active="child.url === activeUrl">
                <span>{{ child.label }}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>

      <SidebarMenuButton v-else :tooltip="entry.label" :is-active="entry.url === activeUrl" as-child>
        <a :href="entry.url">
          <component :is="entry.icon" />
          <span>{{ entry.label }}</span>
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </SidebarMenu>
</template>

<script setup lang="ts">
import { computed, ref, watch, type Component } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import { Boxes, ChevronRight, Film, Globe, ShoppingCart } from "lucide-vue-next";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface Item {
  label: string;
  url: string;
  icon: Component;
}
interface Entry {
  label: string;
  icon: Component;
  url?: string;
  children?: Item[];
}

// Pages that belong together. A page not listed here stays a normal menu item.
const GROUPS: Array<{ label: string; icon: Component; urls: string[] }> = [
  { label: "Bestellingen", icon: ShoppingCart, urls: ["/orders/new", "/orders", "/history", "/suppliers"] },
  { label: "Voorraad & kosten", icon: Boxes, urls: ["/inventory", "/reports", "/analytics"] },
  { label: "Website", icon: Globe, urls: ["/actueel", "/statistics", "/sollicitaties"] },
  { label: "Media", icon: Film, urls: ["/video", "/menuboard"] },
];

/**
 * `items` is already filtered by role; grouping never adds or removes access.
 * `hidden` pages have their own button elsewhere, but still count for highlighting,
 * so being on /orders/new does not light up /orders.
 */
const props = defineProps<{ items: Item[]; hidden?: string[] }>();
const shown = computed(() => props.items.filter((i) => !props.hidden?.includes(i.url)));

const entries = computed<Entry[]>(() => {
  const done = new Set<string>();
  const out: Entry[] = [];
  for (const item of shown.value) {
    if (done.has(item.url)) continue;
    const group = GROUPS.find((g) => g.urls.includes(item.url));
    const children = group
      ? group.urls.map((url) => shown.value.find((i) => i.url === url)).filter((i): i is Item => !!i)
      : [];
    // A group with a single visible page would only add a click.
    if (!group || children.length < 2) {
      out.push(item);
      done.add(item.url);
    } else {
      out.push({ label: group.label, icon: group.icon, children });
      children.forEach((child) => done.add(child.url));
    }
  }
  return out;
});

// The longest match wins, so /orders/new does not also highlight /orders.
const pageContext = usePageContext();
const activeUrl = computed(() => {
  const path = pageContext.urlPathname;
  return props.items
    .map((i) => i.url)
    .filter((url) => path === url || (url !== "/" && path.startsWith(`${url}/`)))
    .sort((a, b) => b.length - a.length)[0];
});
const containsActive = (entry: Entry) => !!entry.children?.some((c) => c.url === activeUrl.value);

// ─── Open groups, remembered per browser ──────────────────────────────────────
const KEY = "nav_open_groups";
function readStored(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}
const open = ref(new Set<string>(readStored()));
function save(next: Set<string>) {
  open.value = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {}
}
// The section you are in opens by itself.
watch(
  () => entries.value.find(containsActive)?.label,
  (label) => {
    if (label && !open.value.has(label)) save(new Set([...open.value, label]));
  },
  { immediate: true },
);

const { state, isMobile, setOpen } = useSidebar();
const isOpen = (entry: Entry) => open.value.has(entry.label);
function setGroup(entry: Entry, value: boolean) {
  const next = new Set(open.value);
  // In the narrow icon bar there is no room for a submenu: widen it and open.
  if (state.value === "collapsed" && !isMobile.value) {
    setOpen(true);
    next.add(entry.label);
  } else if (value) next.add(entry.label);
  else next.delete(entry.label);
  save(next);
}
</script>
