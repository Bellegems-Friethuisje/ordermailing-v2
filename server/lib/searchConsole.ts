// Which Google searches showed a page. Analytics does not know this; Search
// Console does. The service account must be added as a user there.
import { accessToken, serviceAccountEmail } from "./ga";

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const API = "https://www.googleapis.com/webmasters/v3/sites";
const DOMAIN = "bellegemsfriethuisje.be";

export interface SearchTerm {
  term: string;
  clicks: number;
  impressions: number;
  position: number;
}
export type SearchResult =
  | { available: true; terms: SearchTerm[] }
  | { available: false; reason: string; serviceAccount: string };

let site = "";

async function call(url: string, body?: object): Promise<any> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${await accessToken(SCOPE)}`, ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as any;
  if (!res.ok) throw new Error(data?.error?.message ?? `Search Console ${res.status}`);
  return data;
}

/** The property is looked up, so there is nothing to configure in Vercel. */
async function findSite(): Promise<string> {
  if (site) return site;
  const entries: Array<{ siteUrl: string; permissionLevel: string }> = (await call(API)).siteEntry ?? [];
  const usable = entries.filter((e) => e.permissionLevel !== "siteUnverifiedUser");
  const wanted = [`sc-domain:${DOMAIN}`, `https://www.${DOMAIN}/`, `https://${DOMAIN}/`];
  site = wanted.find((url) => usable.some((e) => e.siteUrl === url)) ?? "";
  if (!site) throw new Error("Het serviceaccount heeft nog geen toegang tot de website in Search Console.");
  return site;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

/** Never throws: missing search words must not hide the rest of the page's figures. */
export async function searchTerms(days: number, path: string): Promise<SearchResult> {
  try {
    const data = await call(`${API}/${encodeURIComponent(await findSite())}/searchAnalytics/query`, {
      startDate: isoDay(days - 1),
      endDate: isoDay(0),
      dimensions: ["query"],
      rowLimit: 25,
      // With or without "www", and exactly this path.
      dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "includingRegex", expression: `^https://(www\\.)?${escapeRegex(DOMAIN)}${escapeRegex(path)}$` }] }],
    });
    return {
      available: true,
      terms: ((data.rows ?? []) as any[]).map((r) => ({ term: r.keys[0], clicks: r.clicks, impressions: r.impressions, position: r.position })),
    };
  } catch (err: any) {
    console.error("[statistics] search console:", err?.message);
    return { available: false, reason: err?.message ?? "Onbekende fout", serviceAccount: serviceAccountEmail() };
  }
}
