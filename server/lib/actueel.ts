import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../firebase-admin";
import { localize, type Post } from "../../shared/actueel/content";

export const posts = () => db.collection("actueelPosts");

export const WEBSITE_URL = process.env.WEBSITE_URL || "https://www.bellegemsfriethuisje.be";

export function secret(): string {
  const value = process.env.ACTUEEL_SECRET;
  if (!value) throw new Error("ACTUEEL_SECRET is not configured");
  return value;
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

export function createPreviewToken(postId: string, ttlMs = 60 * 60 * 1000): string {
  const expires = Date.now() + ttlMs;
  return `${expires}.${sign(`preview:${postId}:${expires}`)}`;
}

export function verifyPreviewToken(postId: string, token: string): boolean {
  const [expires, signature] = token.split(".");
  if (!signature || Number(expires) < Date.now()) return false;
  const expected = Buffer.from(sign(`preview:${postId}:${expires}`));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const visitorHash = (value: string) => createHash("sha256").update(`${secret()}:${value}`).digest("hex").slice(0, 32);
export const randomToken = () => randomBytes(24).toString("base64url");

/** Block datetimes are typed as Belgian wall-clock time. */
export function brusselsNow(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "Europe/Brussels" }).replace(" ", "T").slice(0, 16);
}

export function isLive(post: Post, now = new Date().toISOString()): boolean {
  return post.status === "published" && !!post.publishAt && post.publishAt <= now;
}

export const hasFrench = (post: Post) => post.fr?.status === "approved" && !!post.fr.slug;

export function isIndexable(post: Post): boolean {
  return !post.noindex && !(post.expiresAt && post.expiresAt <= new Date().toISOString());
}

export function summary(post: Post, lang: "nl" | "fr") {
  const c = localize(post, lang);
  const now = new Date().toISOString();
  return {
    id: post.id,
    lang,
    title: c.title,
    slug: c.slug,
    excerpt: c.excerpt,
    cover: c.cover,
    publishedAt: post.publishAt,
    updatedAt: post.updatedAt > post.publishAt ? post.updatedAt : post.publishAt,
    pinned: !!post.pinnedUntil && post.pinnedUntil > now,
    pinnedUntil: post.pinnedUntil,
    expired: !!post.expiresAt && post.expiresAt <= now,
    indexable: isIndexable(post),
    alternates: { nl: post.nl.slug, fr: hasFrench(post) ? post.fr!.slug : "" },
  };
}

export async function allPosts(): Promise<Post[]> {
  const snap = await posts().get();
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Post, "id">), id: d.id }));
}

/** Best effort: a failed purge only delays the change by the website's cache TTL. */
export async function purgeWebsiteCache(): Promise<boolean> {
  try {
    const res = await fetch(`${WEBSITE_URL}/api/actueel-revalidate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret()}` },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch (err) {
    console.error("[actueel] website purge failed:", err);
    return false;
  }
}
