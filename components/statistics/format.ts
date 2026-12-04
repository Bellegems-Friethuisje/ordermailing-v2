export const number = (n: number) => Math.round(n).toLocaleString("nl-BE");
export const duration = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`);
export const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("nl-BE", { day: "numeric", month: "short" });

export const LABELS: Record<string, string> = {
  reservation_click: "Klik op reserveren",
  reservation_submit: "Reservatie verzonden",
  add_to_preorder: "Toegevoegd aan bestellijst",
  preorder_click: "Klik op bestellijst",
  preorder_share: "Bestellijst gedeeld",
  select_item: "Product bekeken",
  actueel_button_click: "Knop in een bericht",
  job_click: "Klik op solliciteren",
  click: "Link naar andere site",
  file_download: "Bestand gedownload",
  scroll: "Tot onderaan gescrold",
  "Organic Search": "Zoekmachine",
  Direct: "Rechtstreeks",
  "Organic Social": "Sociale media",
  Referral: "Andere website",
  mobile: "Gsm",
  desktop: "Computer",
  tablet: "Tablet",
};

// Automatic bookkeeping events that say nothing about what people clicked.
export const HIDDEN_EVENTS = new Set(["page_view", "session_start", "first_visit", "user_engagement"]);
