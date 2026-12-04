import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { adminAuth } from "../firebase-admin";
import { requireAdmin } from "../lib/roles";
import { GaError, propertyId, runReports, serviceAccountEmail, type Row } from "../lib/ga";
import { searchTerms } from "../lib/searchConsole";

const statistics = new Hono<{ Variables: { uid: string } }>();

statistics.use("*", async (c, next) => {
  const authorization = c.req.header("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new HTTPException(401, { message: "Missing or invalid Authorization header" });
  }
  try {
    c.set("uid", (await adminAuth.verifyIdToken(authorization.slice(7))).uid);
  } catch {
    throw new HTTPException(401, { message: "Invalid or expired token" });
  }
  await requireAdmin(c.get("uid"), "Alleen beheerders kunnen statistieken bekijken.");
  return next();
});

// Google limits how often reports may be requested.
const cache = new Map<string, { at: number; data: unknown }>();
const CACHE_MS = 5 * 60 * 1000;

const TOTALS = ["screenPageViews", "activeUsers", "sessions", "userEngagementDuration"];

// Days without visitors are missing from Google's answer.
function dailySeries(days: number, rows: Row[]) {
  const byDay = new Map(rows.map((r) => [r.dimensions[0], r.metrics]));
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.now() - (days - 1 - i) * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
    const [views = 0, users = 0] = byDay.get(date.replaceAll("-", "")) ?? [];
    return { date, views, users };
  });
}

function totalsOf(rows: Row[]) {
  const [views = 0, users = 0, sessions = 0, engagement = 0] = rows[0]?.metrics ?? [];
  return { views, users, sessions, secondsPerUser: users ? engagement / users : 0 };
}

const named = (rows: Row[]) =>
  rows.filter((r) => r.dimensions[0] && r.dimensions[0] !== "(not set)").map((r) => ({ name: r.dimensions[0], count: r.metrics[0] }));

/** The details of one page. */
async function loadPage(days: number, path: string) {
  const [[totals, daily], [events, links, referrers, sources, devices], search] = await Promise.all([
    runReports(days, [
      { metrics: TOTALS, path },
      { dimensions: ["date"], metrics: ["screenPageViews", "activeUsers"], limit: 400, path },
    ]),
    runReports(days, [
      { dimensions: ["eventName"], metrics: ["eventCount"], orderBy: "eventCount", limit: 30, path },
      { dimensions: ["linkUrl"], metrics: ["eventCount"], orderBy: "eventCount", limit: 15, path },
      { dimensions: ["pageReferrer"], metrics: ["screenPageViews"], orderBy: "screenPageViews", limit: 10, path },
      { dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions"], orderBy: "sessions", limit: 10, path },
      { dimensions: ["deviceCategory"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 5, path },
    ]),
    searchTerms(days, path),
  ]);
  return {
    configured: true as const,
    totals: totalsOf(totals),
    series: dailySeries(days, daily),
    events: named(events),
    links: named(links),
    referrers: named(referrers),
    sources: named(sources),
    devices: named(devices),
    search,
  };
}

async function load(days: number) {
  const [[totals, daily, pages, events], [sources, devices]] = await Promise.all([
    runReports(days, [
      { metrics: TOTALS },
      { dimensions: ["date"], metrics: ["screenPageViews", "activeUsers"], limit: 400 },
      { dimensions: ["pagePath"], metrics: ["screenPageViews", "activeUsers", "userEngagementDuration"], orderBy: "screenPageViews", limit: 100 },
      // Actions taken on a shared list (joining, adding) still say something.
      { dimensions: ["eventName"], metrics: ["eventCount"], orderBy: "eventCount", limit: 50, includeOrderLists: true },
    ]),
    runReports(days, [
      { dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions"], orderBy: "sessions", limit: 10 },
      { dimensions: ["deviceCategory"], metrics: ["activeUsers"], orderBy: "activeUsers", limit: 5 },
    ]),
  ]);

  return {
    configured: true as const,
    totals: totalsOf(totals),
    series: dailySeries(days, daily),
    pages: pages.map((r) => ({
      path: r.dimensions[0],
      views: r.metrics[0],
      users: r.metrics[1],
      secondsPerUser: r.metrics[1] ? r.metrics[2] / r.metrics[1] : 0,
    })),
    events: events.map((r) => ({ name: r.dimensions[0], count: r.metrics[0] })),
    sources: sources.map((r) => ({ name: r.dimensions[0], count: r.metrics[0] })),
    devices: devices.map((r) => ({ name: r.dimensions[0], count: r.metrics[0] })),
  };
}

statistics.get("/", async (c) => {
  const days = [7, 28, 90].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 28;
  const setup = { configured: false as const, serviceAccount: serviceAccountEmail() };
  if (!/^\d+$/.test(propertyId())) {
    return c.json({ ...setup, reason: "GA_PROPERTY_ID ontbreekt of is geen getal (niet de code die met G- begint)." });
  }

  const path = c.req.query("path") ?? "";
  if (path && (!path.startsWith("/") || path.length > 300)) throw new HTTPException(400, { message: "Ongeldige pagina" });

  const key = `${days} ${path}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return c.json(hit.data as object);
  try {
    const data = path ? await loadPage(days, path) : await load(days);
    if (cache.size > 200) cache.clear();
    // While Search Console is being set up, do not hold on to its "not yet" answer.
    if (!("search" in data) || data.search.available) cache.set(key, { at: Date.now(), data });
    return c.json(data);
  } catch (err) {
    console.error("[statistics]", err);
    // 403 means setup is not finished: show Google's explanation to the admin.
    if (err instanceof GaError && err.status === 403) return c.json({ ...setup, reason: err.message });
    throw new HTTPException(502, { message: "Google Analytics is even niet bereikbaar." });
  }
});

export const statisticsRouter = statistics;
