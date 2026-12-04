// Google Analytics Data API, signed with the Firebase service account (which must
// be added as Viewer to the Analytics property). No extra dependency needed.
import { createSign } from "node:crypto";

export const serviceAccountEmail = () => process.env.FIREBASE_SA_CLIENT_EMAIL ?? "";
export const propertyId = () => (process.env.GA_PROPERTY_ID ?? "").trim().replace(/^properties\//, "");

// The Analytics property also holds ordermailing's own stream, so every report is
// limited to the public website's host names.
const WEBSITE_HOSTS = ["www.bellegemsfriethuisje.be", "bellegemsfriethuisje.be"];

const websiteOnly = { filter: { fieldName: "hostName", inListFilter: { values: WEBSITE_HOSTS } } };
// Every shared order list has its own /bestelling/<id> address, which floods the figures.
const noOrderLists = { notExpression: { filter: { fieldName: "pagePath", stringFilter: { matchType: "BEGINS_WITH", value: "/bestelling/" } } } };

const tokens = new Map<string, { value: string; expires: number }>();

export async function accessToken(scope = "https://www.googleapis.com/auth/analytics.readonly"): Promise<string> {
  const token = tokens.get(scope);
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: serviceAccountEmail(),
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const key = process.env.FIREBASE_SA_PRIVATE_KEY?.replace(/\\n/g, "\n") ?? "";
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key, "base64url");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google login failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  tokens.set(scope, { value: data.access_token, expires: Date.now() + data.expires_in * 1000 });
  return data.access_token;
}

export class GaError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ReportRequest {
  dimensions?: string[];
  metrics: string[];
  orderBy?: string;
  limit?: number;
  /** Count what happens on shared order lists too. */
  includeOrderLists?: boolean;
  /** Only this page (exact path). */
  path?: string;
}
function filterFor(r: ReportRequest) {
  const expressions: object[] = [websiteOnly];
  if (!r.includeOrderLists) expressions.push(noOrderLists);
  if (r.path) expressions.push({ filter: { fieldName: "pagePath", stringFilter: { matchType: "EXACT", value: r.path, caseSensitive: true } } });
  return expressions.length === 1 ? expressions[0] : { andGroup: { expressions } };
}

export interface Row {
  dimensions: string[];
  metrics: number[];
}

/** Runs up to five reports over the last `days` days (today included). */
export async function runReports(days: number, requests: ReportRequest[]): Promise<Row[][]> {
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId())}:batchRunReports`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: requests.map((r) => ({
        dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: "today" }],
        dimensions: r.dimensions?.map((name) => ({ name })),
        metrics: r.metrics.map((name) => ({ name })),
        dimensionFilter: filterFor(r),
        ...(r.orderBy && { orderBys: [{ metric: { metricName: r.orderBy }, desc: true }] }),
        limit: r.limit ?? 100,
      })),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new GaError(res.status, body?.error?.message ?? `Google Analytics ${res.status}`);
  }
  const data = (await res.json()) as { reports?: Array<{ rows?: Array<{ dimensionValues?: Array<{ value: string }>; metricValues?: Array<{ value: string }> }> }> };
  return requests.map((_, i) =>
    (data.reports?.[i]?.rows ?? []).map((row) => ({
      dimensions: (row.dimensionValues ?? []).map((d) => d.value),
      metrics: (row.metricValues ?? []).map((m) => Number(m.value) || 0),
    })),
  );
}
