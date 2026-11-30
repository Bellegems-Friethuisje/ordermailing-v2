// Unauthenticated endpoints: the website reads published posts here, and visitors
// vote, enter contests and subscribe.
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { FieldValue } from "firebase-admin/firestore";
import nodemailer from "nodemailer";
import { db } from "../firebase-admin";
import {
  allPosts,
  brusselsNow,
  hasFrench,
  isLive,
  posts,
  randomToken,
  summary,
  verifyPreviewToken,
  visitorHash,
  WEBSITE_URL,
} from "../lib/actueel";
import { localize, type Post } from "../../shared/actueel/content";
import type { Block } from "../../shared/actueel/blocks";

const router = new Hono();

type Lang = "nl" | "fr";
const toLang = (v: unknown): Lang => (v === "fr" ? "fr" : "nl");
const visibleIn = (post: Post, lang: Lang) => lang === "nl" || hasFrench(post);

router.get("/posts", async (c) => {
  const lang = toLang(c.req.query("lang"));
  const list = (await allPosts())
    .filter((p) => isLive(p) && visibleIn(p, lang))
    .map((p) => summary(p, lang))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.publishedAt.localeCompare(a.publishedAt));
  return c.json({ posts: list });
});

const detail = (post: Post, lang: Lang) => ({ ...summary(post, lang), ...localize(post, lang) });

router.get("/posts/:lang/:slug", async (c) => {
  const lang = toLang(c.req.param("lang"));
  const slug = c.req.param("slug");
  const live = (await allPosts()).filter((p) => isLive(p) && visibleIn(p, lang));
  const post = live.find((p) => p[lang]?.slug === slug);
  if (post) {
    const { seoTitle, seoDescription } = localize(post, lang);
    return c.json({ post: { ...detail(post, lang), seoTitle, seoDescription } });
  }
  const renamed = live.find((p) => p.previousSlugs?.[lang]?.includes(slug));
  if (renamed) return c.json({ redirect: renamed[lang]!.slug });
  return c.json({ error: "Not found" }, 404);
});

router.get("/preview/:id", async (c) => {
  const id = c.req.param("id");
  if (!verifyPreviewToken(id, c.req.query("token") ?? "")) throw new HTTPException(403, { message: "Voorbeeldlink is verlopen" });
  const snap = await posts().doc(id).get();
  if (!snap.exists) return c.json({ error: "Not found" }, 404);
  const post = { ...(snap.data() as Omit<Post, "id">), id } as Post;
  const lang = toLang(c.req.query("lang"));
  return c.json({ post: { ...detail(post, lang), publishedAt: post.publishAt || post.updatedAt, indexable: false } });
});

// ─── Abuse protection ─────────────────────────────────────────────────────────
function clientIp(c: Context): string {
  return c.req.header("x-real-ip") || c.req.header("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

async function rateLimit(c: Context, action: string, max: number) {
  const hour = Math.floor(Date.now() / 3_600_000);
  const ref = db.collection("actueelRateLimits").doc(visitorHash(`${action}:${hour}:${clientIp(c)}`));
  const count = await db.runTransaction(async (tx) => {
    const next = ((await tx.get(ref)).data()?.count ?? 0) + 1;
    tx.set(ref, { count: next, expiresAt: new Date(Date.now() + 7_200_000) });
    return next;
  });
  if (count > max) throw new HTTPException(429, { message: "Te veel pogingen. Probeer later opnieuw." });
}

async function liveBlock(postId: unknown, blockId: unknown, type: string): Promise<{ post: Post; block: Block }> {
  if (typeof postId !== "string" || !/^[\w-]{1,40}$/.test(postId)) throw new HTTPException(400, { message: "Ongeldig" });
  const snap = await posts().doc(postId).get();
  const post = snap.exists ? ({ ...(snap.data() as Omit<Post, "id">), id: postId } as Post) : null;
  const block = post && isLive(post) ? post.blocks.find((b) => b.id === blockId && b.type === type) : null;
  if (!post || !block) throw new HTTPException(404, { message: "Niet gevonden" });
  return { post, block };
}

// ─── Poll ─────────────────────────────────────────────────────────────────────
router.get("/poll/:postId/:blockId", async (c) => {
  const { post, block } = await liveBlock(c.req.param("postId"), c.req.param("blockId"), "poll");
  const snap = await db.collection("actueelPolls").doc(`${post.id}_${block.id}`).get();
  return c.json({ counts: snap.data()?.counts ?? {} });
});

router.post("/poll", async (c) => {
  const body = await c.req.json<any>();
  const { post, block } = await liveBlock(body.postId, body.blockId, "poll");
  if (!block.data.options.some((o: any) => o._id === body.option)) throw new HTTPException(400, { message: "Ongeldige keuze" });
  await rateLimit(c, "poll", 20);
  const ref = db.collection("actueelPolls").doc(`${post.id}_${block.id}`);
  const voter = ref.collection("voters").doc(visitorHash(`${ref.id}:${clientIp(c)}:${c.req.header("user-agent")}`));
  await db.runTransaction(async (tx) => {
    if ((await tx.get(voter)).exists) return;
    tx.set(voter, { at: new Date().toISOString() });
    tx.set(ref, { postId: post.id, counts: { [body.option]: FieldValue.increment(1) } }, { merge: true });
  });
  return c.json({ counts: (await ref.get()).data()?.counts ?? {} });
});

// ─── Contest ──────────────────────────────────────────────────────────────────
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

router.post("/contest", async (c) => {
  const body = await c.req.json<any>();
  if (body.website) return c.json({ ok: true }); // honeypot
  const { post, block } = await liveBlock(body.postId, body.blockId, "contest");
  const endsAt: string = block.data.endsAt;
  if (!endsAt || endsAt < brusselsNow()) throw new HTTPException(410, { message: "Deze wedstrijd is afgelopen." });
  const name = clean(body.name, 100);
  const email = clean(body.email, 200).toLowerCase();
  const answer = clean(body.answer, 500);
  if (!name || !EMAIL.test(email) || !answer || body.consent !== true) {
    throw new HTTPException(400, { message: "Vul alle velden in en geef toestemming." });
  }
  await rateLimit(c, "contest", 10);
  await db
    .collection("actueelEntries")
    .doc(visitorHash(`${post.id}:${block.id}:${email}`))
    .set({ postId: post.id, blockId: block.id, contest: block.data.title, name, email, answer, endsAt, createdAt: new Date().toISOString() });
  return c.json({ ok: true });
});

// ─── Newsletter (double opt-in) ───────────────────────────────────────────────
router.post("/newsletter", async (c) => {
  const body = await c.req.json<any>();
  if (body.website) return c.json({ ok: true });
  const email = clean(body.email, 200).toLowerCase();
  if (!EMAIL.test(email) || body.consent !== true) throw new HTTPException(400, { message: "Vul een geldig e-mailadres in en geef toestemming." });
  const lang = toLang(body.lang);
  await rateLimit(c, "newsletter", 5);

  const ref = db.collection("actueelSubscribers").doc(visitorHash(`subscriber:${email}`));
  const existing = (await ref.get()).data();
  // Same answer either way, so the form does not reveal who is subscribed.
  if (existing?.status === "confirmed") return c.json({ ok: true });
  if (existing && Date.now() - Date.parse(existing.requestedAt) < 15 * 60 * 1000) return c.json({ ok: true });

  const token = randomToken();
  await ref.set({ email, lang, token, status: "pending", requestedAt: new Date().toISOString() });
  const base = `${WEBSITE_URL}${lang === "fr" ? "/fr/actualites" : "/actueel"}/inschrijving`;
  const confirm = `${base}?id=${ref.id}&token=${token}`;
  const mail =
    lang === "fr"
      ? { subject: "Confirmez votre inscription", text: `Confirmez votre inscription à la lettre d'information de Bellegems Friethuisje :\n${confirm}\n\nVous n'avez rien demandé ? Ignorez cet e-mail.` }
      : { subject: "Bevestig je inschrijving", text: `Bevestig je inschrijving op de nieuwsbrief van Bellegems Friethuisje:\n${confirm}\n\nNiet zelf aangevraagd? Dan mag je deze e-mail negeren.` };
  try {
    await nodemailer
      .createTransport({ service: "gmail", auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
      .sendMail({ from: `"Bellegems Friethuisje" <${process.env.SMTP_USER}>`, to: email, ...mail });
  } catch (err) {
    console.error("[actueel] confirmation mail failed:", err);
    await ref.delete();
    throw new HTTPException(502, { message: "De bevestigingsmail kon niet verzonden worden." });
  }
  return c.json({ ok: true });
});

// Both require a POST from a button, so mail scanners that follow links do nothing.
router.post("/newsletter/:action{confirm|unsubscribe}", async (c) => {
  const { id, token } = await c.req.json<{ id?: string; token?: string }>();
  if (!id || !token || !/^[a-f0-9]{32}$/.test(id)) throw new HTTPException(400, { message: "Ongeldige link" });
  const ref = db.collection("actueelSubscribers").doc(id);
  const data = (await ref.get()).data();
  if (!data || data.token !== token) throw new HTTPException(404, { message: "Ongeldige of verlopen link" });
  if (c.req.param("action") === "unsubscribe") await ref.delete();
  else await ref.update({ status: "confirmed", confirmedAt: new Date().toISOString() });
  return c.json({ ok: true });
});

export const actueelPublicRouter = router;
