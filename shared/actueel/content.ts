// Sanitising and translation plumbing. Content is stored as structured data and
// rendered by components, so no HTML from the editor ever reaches a visitor.
import { BLOCK_BY_TYPE, newId, type Block, type Field } from "./blocks";

export interface Mark {
  type: "bold" | "italic" | "link";
  attrs?: { href: string };
}
export interface RichNode {
  type: string;
  text?: string;
  marks?: Mark[];
  content?: RichNode[];
}

export interface PostContent {
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
}

export interface Translation extends PostContent {
  status: "draft" | "approved";
  /** Segment key → translated string. Layout, photos and links come from Dutch. */
  texts: Record<string, string>;
  /** Segment key → hash of the Dutch text it was translated from. */
  sources: Record<string, string>;
}

export interface Post {
  id: string;
  status: "draft" | "published" | "archived";
  publishAt: string;
  pinnedUntil: string;
  expiresAt: string;
  noindex: boolean;
  cover: ImageValue | null;
  nl: PostContent;
  blocks: Block[];
  fr: Translation | null;
  previousSlugs: { nl: string[]; fr: string[] };
  createdAt: string;
  updatedAt: string;
}

export interface ImageValue {
  url: string;
  alt: string;
  width: number;
  height: number;
}

// Not structuredClone: it throws on Vue's reactive proxies, which the editor passes in.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

export function safeUrl(v: unknown): string {
  const url = str(v, 2000).trim();
  if (!url) return "";
  // Relative site paths, but not protocol-relative "//host" or "/\host".
  if (/^\/(?![/\\])/.test(url) || url.startsWith("#")) return url;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(url)) return `https://${url}`;
  return "";
}

export function sanitizeImage(v: any): ImageValue | null {
  const url = safeUrl(v?.url);
  if (!url) return null;
  return {
    url,
    alt: str(v.alt, 300),
    width: Math.max(0, Math.round(Number(v.width) || 0)),
    height: Math.max(0, Math.round(Number(v.height) || 0)),
  };
}

function sanitizeInline(nodes: any): RichNode[] {
  if (!Array.isArray(nodes)) return [];
  const out: RichNode[] = [];
  for (const n of nodes) {
    if (n?.type === "hardBreak") out.push({ type: "hardBreak" });
    if (n?.type !== "text" || typeof n.text !== "string" || !n.text) continue;
    const marks: Mark[] = [];
    for (const m of Array.isArray(n.marks) ? n.marks : []) {
      if (m?.type === "bold" || m?.type === "italic") marks.push({ type: m.type });
      if (m?.type === "link") {
        const href = safeUrl(m.attrs?.href);
        if (href) marks.push({ type: "link", attrs: { href } });
      }
    }
    out.push({ type: "text", text: n.text.slice(0, 5000), ...(marks.length && { marks }) });
  }
  return out;
}

function sanitizeRichBlocks(nodes: any, depth: number): RichNode[] {
  if (!Array.isArray(nodes) || depth > 4) return [];
  const out: RichNode[] = [];
  for (const n of nodes.slice(0, 200)) {
    if (n?.type === "paragraph") out.push({ type: "paragraph", content: sanitizeInline(n.content) });
    if (n?.type === "bulletList" || n?.type === "orderedList") {
      const items = (Array.isArray(n.content) ? n.content : [])
        .filter((li: any) => li?.type === "listItem")
        .map((li: any) => ({ type: "listItem", content: sanitizeRichBlocks(li.content, depth + 1) }));
      if (items.length) out.push({ type: n.type, content: items });
    }
  }
  return out;
}

export function sanitizeRich(v: any): RichNode | null {
  if (v?.type !== "doc") return null;
  return { type: "doc", content: sanitizeRichBlocks(v.content, 0) };
}

function sanitizeValue(f: Field, v: any): any {
  switch (f.kind) {
    case "boolean":
      return v === true;
    case "image":
      return sanitizeImage(v);
    case "file": {
      const url = safeUrl(v?.url);
      return url ? { url, name: str(v.name, 200), size: Math.max(0, Number(v.size) || 0) } : null;
    }
    case "rich":
      return sanitizeRich(v);
    case "url":
      return safeUrl(v);
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
    case "datetime":
      return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? v : "";
    case "select":
      return f.options?.some((o) => o.value === v) ? v : (f.options?.[0]?.value ?? "");
    case "list":
      return (Array.isArray(v) ? v : []).slice(0, 60).map((item: any) => {
        const clean: Record<string, any> = { _id: str(item?._id, 20).replace(/[^\w-]/g, "") || newId() };
        for (const sub of f.fields ?? []) clean[sub.key] = sanitizeValue(sub, item?.[sub.key]);
        return clean;
      });
    case "textarea":
      return str(v, 5000);
    default:
      return str(v, 500);
  }
}

export function sanitizeBlocks(blocks: any): Block[] {
  if (!Array.isArray(blocks)) return [];
  const seen = new Set<string>();
  const out: Block[] = [];
  for (const b of blocks.slice(0, 100)) {
    const def = BLOCK_BY_TYPE[b?.type];
    if (!def) continue;
    let id = str(b.id, 20).replace(/[^\w-]/g, "") || newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    const data: Record<string, any> = {};
    for (const f of def.fields) data[f.key] = sanitizeValue(f, b.data?.[f.key]);
    out.push({ id, type: def.type, data });
  }
  return out;
}

export function sanitizeContent(c: any): PostContent {
  const title = str(c?.title, 150).trim();
  return {
    title,
    slug: slugify(str(c?.slug, 100) || title),
    excerpt: str(c?.excerpt, 300).trim(),
    seoTitle: str(c?.seoTitle, 150).trim(),
    seoDescription: str(c?.seoDescription, 300).trim(),
  };
}

// ─── Translation segments ─────────────────────────────────────────────────────

/** Paragraph → "Kom <1>langs</1>" so a sentence is translated as a whole. */
export function inlineToTagged(nodes: RichNode[] = []): { text: string; marks: Mark[][] } {
  const marks: Mark[][] = [];
  let text = "";
  for (const n of nodes) {
    if (n.type === "hardBreak") text += "\n";
    else if (!n.marks?.length) text += n.text ?? "";
    else {
      marks.push(n.marks);
      text += `<${marks.length}>${n.text}</${marks.length}>`;
    }
  }
  return { text, marks };
}

export function taggedToInline(text: string, marks: Mark[][]): RichNode[] {
  const out: RichNode[] = [];
  const push = (value: string, m?: Mark[]) => {
    value.split("\n").forEach((part, i) => {
      if (i > 0) out.push({ type: "hardBreak" });
      const clean = part.replace(/<\/?\d+>/g, "");
      if (clean) out.push({ type: "text", text: clean, ...(m && { marks: m }) });
    });
  };
  const re = /<(\d+)>([\s\S]*?)<\/\1>/g;
  let last = 0;
  for (let match = re.exec(text); match; match = re.exec(text)) {
    push(text.slice(last, match.index));
    push(match[2], marks[Number(match[1]) - 1]);
    last = re.lastIndex;
  }
  push(text.slice(last));
  return out;
}

export interface Segment {
  key: string;
  /** Dutch source text. */
  source: string;
  /** Human readable location, for the editor. */
  label: string;
  set(value: string): void;
}

/** Every translatable string in `blocks`; `set` writes into those same objects. */
export function segmentsOf(blocks: Block[]): Segment[] {
  const segments: Segment[] = [];

  const visit = (fields: Field[], data: Record<string, any>, prefix: string, label: string) => {
    for (const f of fields) {
      const key = `${prefix}.${f.key}`;
      const value = data[f.key];
      if (f.kind === "list") {
        (value ?? []).forEach((item: any, i: number) => visit(f.fields ?? [], item, `${key}.${item._id}`, `${label} › ${f.itemLabel} ${i + 1}`));
      } else if (f.kind === "image" && value?.alt) {
        segments.push({ key: `${key}.alt`, source: value.alt, label: `${label} › Beschrijving foto`, set: (v) => (value.alt = v) });
      } else if (f.kind === "rich" && value) {
        let index = 0;
        const walk = (node: RichNode) => {
          if (node.type === "paragraph") {
            const tagged = inlineToTagged(node.content);
            const i = index++;
            if (tagged.text.trim()) {
              segments.push({ key: `${key}#${i}`, source: tagged.text, label: `${label} › Alinea ${i + 1}`, set: (v) => (node.content = taggedToInline(v, tagged.marks)) });
            }
          } else node.content?.forEach(walk);
        };
        walk(value);
      } else if (f.translate && typeof value === "string" && value.trim()) {
        segments.push({ key, source: value, label: `${label} › ${f.label}`, set: (v) => (data[f.key] = v) });
      }
    }
  };

  blocks.forEach((block, i) => {
    const def = BLOCK_BY_TYPE[block.type];
    if (def) visit(def.fields, block.data, block.id, `${i + 1}. ${def.label}`);
  });
  return segments;
}

export function hashText(value: string): string {
  let h = 5381;
  for (let i = 0; i < value.length; i++) h = ((h << 5) + h + value.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Post-level strings share the segment machinery with blocks. */
export function postSegments(post: Pick<Post, "nl" | "cover" | "blocks">): Array<Omit<Segment, "set">> {
  const head = [
    { key: "post.title", source: post.nl.title, label: "Titel" },
    { key: "post.excerpt", source: post.nl.excerpt, label: "Korte samenvatting" },
    { key: "post.seoTitle", source: post.nl.seoTitle, label: "SEO-titel" },
    { key: "post.seoDescription", source: post.nl.seoDescription, label: "SEO-beschrijving" },
    { key: "post.coverAlt", source: post.cover?.alt ?? "", label: "Beschrijving omslagfoto" },
  ].filter((s) => s.source.trim());
  return [...head, ...segmentsOf(clone(post.blocks))];
}

export function translationState(post: Pick<Post, "nl" | "cover" | "blocks">, fr: Translation | null) {
  const segments = postSegments(post);
  const missing = segments.filter((s) => !fr?.texts[s.key]?.trim());
  const stale = segments.filter((s) => fr?.texts[s.key]?.trim() && fr.sources[s.key] !== hashText(s.source));
  return { segments, missing, stale };
}

/** Numbers (times, dates, prices) must survive translation unchanged. */
export function numbersDiffer(source: string, translated: string): boolean {
  const digits = (s: string) => (s.replace(/<\/?\d+>/g, "").match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b).join(",");
  return digits(source) !== digits(translated);
}

/** Dutch layout with French strings laid over it. */
export function localize(post: Post, lang: "nl" | "fr") {
  const blocks = clone(post.blocks);
  const cover = post.cover ? { ...post.cover } : null;
  if (lang === "nl" || !post.fr) return { ...post.nl, cover, blocks };
  const { texts } = post.fr;
  for (const segment of segmentsOf(blocks)) {
    if (texts[segment.key]?.trim()) segment.set(texts[segment.key]);
  }
  if (cover && texts["post.coverAlt"]) cover.alt = texts["post.coverAlt"];
  return {
    title: texts["post.title"] || post.nl.title,
    slug: post.fr.slug,
    excerpt: texts["post.excerpt"] || post.nl.excerpt,
    seoTitle: texts["post.seoTitle"] || "",
    seoDescription: texts["post.seoDescription"] || "",
    cover,
    blocks,
  };
}
