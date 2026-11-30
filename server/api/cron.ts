// Called once a day by the Vercel cron in vercel.json. A GitHub Actions schedule
// is not enough: GitHub disables it after 60 days without repository activity.
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db } from "../firebase-admin";
import { supabase } from "../supabase";

const cron = new Hono();

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** Free Supabase projects are paused after a week without database activity. */
async function keepSupabaseAlive() {
  const { error } = await supabase.storage.listBuckets();
  if (error) throw new Error(`Supabase ping failed: ${error.message}`);
}

/** Contest entries past their retention period, spent rate limits and unconfirmed sign-ups. */
async function removeExpiredVisitorData() {
  const now = Date.now();
  const stale = await Promise.all([
    db.collection("actueelEntries").where("endsAt", "<", new Date(now - RETENTION_MS).toISOString().slice(0, 16)).get(),
    db.collection("actueelRateLimits").where("expiresAt", "<", new Date(now)).get(),
    db.collection("actueelSubscribers").where("requestedAt", "<", new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString()).get(),
  ]);
  const docs = stale.flatMap((s) => s.docs).filter((d) => d.data().status !== "confirmed");
  await Promise.all(docs.map((d) => d.ref.delete()));
  return docs.length;
}

cron.get("/daily", async (c) => {
  // Vercel sends this header automatically when CRON_SECRET is set.
  const secret = process.env.CRON_SECRET;
  if (!secret || c.req.header("Authorization") !== `Bearer ${secret}`) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }
  const [ping, cleanup] = await Promise.allSettled([keepSupabaseAlive(), removeExpiredVisitorData()]);
  if (ping.status === "rejected") console.error(ping.reason);
  if (cleanup.status === "rejected") console.error(cleanup.reason);
  const ok = ping.status === "fulfilled" && cleanup.status === "fulfilled";
  return c.json({ ok, supabase: ping.status, cleanup: cleanup.status }, ok ? 200 : 500);
});

export const cronRouter = cron;
