// Single source of truth for Actueel blocks: drives the editor form, the server
// sanitizer and the translator. The website renders the same `type`/`data` shape.

export type FieldKind =
  | "text"
  | "textarea"
  | "rich"
  | "image"
  | "file"
  | "url"
  | "date"
  | "datetime"
  | "select"
  | "boolean"
  | "list"
  | "product";

export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  /** Text that differs per language. */
  translate?: boolean;
  options?: Array<{ value: string; label: string }>;
  fields?: Field[];
  itemLabel?: string;
  placeholder?: string;
  help?: string;
}

export type BlockGroup = "Schrijven" | "Media" | "Restaurant" | "Actie" | "Bezoekers";

export interface BlockDef {
  type: string;
  group: BlockGroup;
  icon: string;
  label: string;
  description: string;
  fields: Field[];
}

export interface Block {
  id: string;
  type: string;
  data: Record<string, any>;
}

const text = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, kind: "text", translate: true, ...extra });
const area = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, kind: "textarea", translate: true, ...extra });
const plain = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, kind: "text", ...extra });
const field = (key: string, label: string, kind: FieldKind, extra: Partial<Field> = {}): Field => ({ key, label, kind, ...extra });
const list = (key: string, label: string, itemLabel: string, fields: Field[]): Field => ({ key, label, kind: "list", itemLabel, fields });
const select = (key: string, label: string, options: Array<[string, string]>): Field => ({
  key,
  label,
  kind: "select",
  options: options.map(([value, optionLabel]) => ({ value, label: optionLabel })),
});

export const BLOCKS: BlockDef[] = [
  // ─── Schrijven ──────────────────────────────────────────────────────────────
  { type: "text", group: "Schrijven", icon: "📝", label: "Tekst", description: "Tekst met vet, cursief, links en lijstjes",
    fields: [field("body", "Tekst", "rich", { translate: true })] },
  { type: "heading", group: "Schrijven", icon: "🔠", label: "Tussentitel", description: "Titel boven een stuk tekst",
    fields: [text("text", "Titel"), select("level", "Grootte", [["2", "Groot"], ["3", "Klein"]])] },
  { type: "quote", group: "Schrijven", icon: "💬", label: "Citaat", description: "Uitgelichte quote, bv. van een klant",
    fields: [area("text", "Citaat"), plain("author", "Van wie")] },
  { type: "divider", group: "Schrijven", icon: "➖", label: "Scheidingslijn", description: "Ruimte tussen twee delen", fields: [] },

  // ─── Media ──────────────────────────────────────────────────────────────────
  { type: "photo", group: "Media", icon: "🖼️", label: "Foto", description: "Eén foto met onderschrift",
    fields: [field("image", "Foto", "image"), text("caption", "Onderschrift")] },
  { type: "gallery", group: "Media", icon: "🧩", label: "Galerij", description: "Meerdere foto's in een raster",
    fields: [list("items", "Foto's", "Foto", [field("image", "Foto", "image"), text("caption", "Onderschrift")])] },
  { type: "photoText", group: "Media", icon: "📰", label: "Foto + tekst", description: "Naast elkaar, onder elkaar op gsm",
    fields: [field("image", "Foto", "image"), field("body", "Tekst", "rich", { translate: true }), select("side", "Foto staat", [["left", "Links"], ["right", "Rechts"]])] },
  { type: "video", group: "Media", icon: "▶️", label: "Video", description: "YouTube, laadt pas na een klik",
    fields: [field("url", "YouTube-link", "url"), text("title", "Titel van de video")] },
  { type: "file", group: "Media", icon: "📎", label: "Bestand", description: "PDF om te downloaden",
    fields: [field("file", "PDF", "file"), text("label", "Tekst op de knop", { placeholder: "Download de flyer" })] },
  { type: "beforeAfter", group: "Media", icon: "↔️", label: "Voor / na", description: "Schuifbalk tussen twee foto's",
    fields: [field("before", "Foto voor", "image"), field("after", "Foto na", "image"), text("caption", "Onderschrift")] },

  // ─── Restaurant ─────────────────────────────────────────────────────────────
  { type: "notice", group: "Restaurant", icon: "⚠️", label: "Let op", description: "Opvallende melding",
    fields: [select("style", "Stijl", [["warning", "Let op"], ["info", "Info"], ["success", "Goed nieuws"]]), text("title", "Titel"), area("text", "Bericht")] },
  { type: "hours", group: "Restaurant", icon: "🕐", label: "Openingsuren", description: "Gewijzigde dagen en sluitingen",
    fields: [
      text("title", "Titel", { placeholder: "Aangepaste openingsuren" }),
      list("rows", "Dagen", "Dag", [field("date", "Datum", "date"), field("closed", "Gesloten", "boolean"), text("hours", "Uren", { placeholder: "11u00 – 14u30" }), text("note", "Opmerking")]),
    ] },
  { type: "product", group: "Restaurant", icon: "🍟", label: "Product in de kijker", description: "Foto, prijs en allergenen komen van het menu",
    fields: [field("productId", "Product", "product"), area("note", "Waarom dit product")] },
  { type: "special", group: "Restaurant", icon: "⭐", label: "Suggestie", description: "Seizoensgerecht met prijs en einddatum",
    fields: [text("title", "Naam"), area("description", "Omschrijving"), field("image", "Foto", "image"), plain("price", "Prijs", { placeholder: "€ 18,50" }), field("until", "Beschikbaar tot", "date")] },
  { type: "menuCard", group: "Restaurant", icon: "🍽️", label: "Menukaart", description: "Vast menu met gangen, bv. Kerstmis",
    fields: [text("title", "Titel"), plain("price", "Prijs per persoon"), list("courses", "Gangen", "Gang", [text("name", "Gang", { placeholder: "Voorgerecht" }), area("items", "Gerechten (één per regel)")]), area("note", "Opmerking")] },
  { type: "event", group: "Restaurant", icon: "📅", label: "Evenement", description: "Datum, uur en plaats, ook voor Google",
    fields: [text("name", "Naam"), field("start", "Begin", "datetime"), field("end", "Einde", "datetime"), plain("location", "Plaats", { placeholder: "Doornikserijksweg 134, 8510 Bellegem" }), area("description", "Omschrijving"), field("image", "Foto", "image")] },
  { type: "priceTable", group: "Restaurant", icon: "💶", label: "Prijstabel", description: "Groepsformules of catering",
    fields: [text("title", "Titel"), list("rows", "Regels", "Regel", [text("name", "Naam"), plain("price", "Prijs"), text("description", "Uitleg")])] },
  { type: "faq", group: "Restaurant", icon: "❓", label: "Veelgestelde vragen", description: "Vragen die openklappen",
    fields: [list("items", "Vragen", "Vraag", [text("question", "Vraag"), area("answer", "Antwoord")])] },
  { type: "steps", group: "Restaurant", icon: "🔢", label: "Stappenplan", description: "Genummerde uitleg",
    fields: [text("title", "Titel"), list("items", "Stappen", "Stap", [text("title", "Stap"), area("text", "Uitleg")])] },
  { type: "team", group: "Restaurant", icon: "👥", label: "Teamlid", description: "Foto en korte voorstelling",
    fields: [list("members", "Collega's", "Collega", [plain("name", "Naam"), text("role", "Functie"), area("text", "Voorstelling"), field("photo", "Foto", "image")])] },
  { type: "countdown", group: "Restaurant", icon: "⏳", label: "Aftelklok", description: "Verdwijnt na het moment zelf",
    fields: [text("title", "Titel", { placeholder: "Nog even tot de mosselavond" }), field("target", "Aftellen tot", "datetime")] },

  // ─── Actie ──────────────────────────────────────────────────────────────────
  { type: "button", group: "Actie", icon: "🔘", label: "Knop", description: "Link naar een pagina",
    fields: [text("label", "Tekst op de knop"), field("url", "Link", "url", { placeholder: "/menu of https://…" }), select("style", "Stijl", [["primary", "Oranje"], ["secondary", "Wit"]])] },
  { type: "cta", group: "Actie", icon: "📣", label: "Reservatie / job", description: "Kant-en-klare kaart",
    fields: [select("kind", "Soort", [["reservation", "Reserveren"], ["job", "Solliciteren"]]), area("text", "Eigen tekst (optioneel)")] },
  { type: "contact", group: "Actie", icon: "📍", label: "Contact & route", description: "Adres, telefoon en routeknop",
    fields: [area("note", "Extra tekst (optioneel)")] },
  { type: "social", group: "Actie", icon: "👍", label: "Volg ons", description: "Links naar sociale media",
    fields: [text("title", "Titel"), field("facebook", "Facebook-link", "url"), field("instagram", "Instagram-link", "url"), field("tiktok", "TikTok-link", "url")] },

  // ─── Bezoekers ──────────────────────────────────────────────────────────────
  { type: "poll", group: "Bezoekers", icon: "📊", label: "Poll", description: "Bezoekers stemmen",
    fields: [text("question", "Vraag"), list("options", "Keuzes", "Keuze", [text("label", "Keuze")])] },
  { type: "contest", group: "Bezoekers", icon: "🎁", label: "Wedstrijd", description: "Deelnameformulier met toestemming",
    fields: [text("title", "Titel"), area("description", "Uitleg en prijs"), text("question", "Wedstrijdvraag"), field("endsAt", "Deelnemen tot", "datetime", { help: "Verplicht. Gegevens worden 90 dagen later gewist." }), area("rules", "Reglement")] },
  { type: "newsletter", group: "Bezoekers", icon: "✉️", label: "Nieuwsbrief", description: "E-mail verzamelen met bevestiging",
    fields: [text("title", "Titel", { placeholder: "Blijf op de hoogte" }), area("text", "Uitleg")] },
];

export const BLOCK_BY_TYPE: Record<string, BlockDef> = Object.fromEntries(BLOCKS.map((b) => [b.type, b]));

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyValue(f: Field): any {
  if (f.kind === "boolean") return false;
  if (f.kind === "list") return [];
  if (f.kind === "image" || f.kind === "file" || f.kind === "rich") return null;
  if (f.kind === "select") return f.options?.[0]?.value ?? "";
  return "";
}

export function createBlock(type: string): Block {
  const def = BLOCK_BY_TYPE[type];
  if (!def) throw new Error(`Unknown block type: ${type}`);
  const data: Record<string, any> = {};
  for (const f of def.fields) {
    data[f.key] = emptyValue(f);
    if (f.kind === "list") data[f.key] = [createItem(f), ...(type === "poll" ? [createItem(f)] : [])];
  }
  return { id: newId(), type, data };
}

export function createItem(f: Field): Record<string, any> {
  const item: Record<string, any> = { _id: newId() };
  for (const sub of f.fields ?? []) item[sub.key] = emptyValue(sub);
  return item;
}

export const TEMPLATES: Array<{ id: string; label: string; description: string; noindex: boolean; blocks: string[] }> = [
  { id: "announcement", label: "Aankondiging", description: "Korte melding", noindex: false, blocks: ["notice", "text"] },
  { id: "news", label: "Nieuwsbericht", description: "Verhaal met foto's", noindex: false, blocks: ["text", "photo", "text"] },
  { id: "hours", label: "Gewijzigde openingsuren", description: "Sluiting of andere uren", noindex: true, blocks: ["text", "hours", "contact"] },
  { id: "event", label: "Evenement", description: "Mosselavond, feest, actie", noindex: false, blocks: ["text", "event", "countdown", "cta"] },
  { id: "empty", label: "Leeg bericht", description: "Zelf opbouwen", noindex: false, blocks: [] },
];
