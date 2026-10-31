import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { adminAuth, db } from "../firebase-admin";

const threads = new Hono<{ Variables: { uid: string } }>();

// A thread body can be long — cap it so a runaway paste can't blow up a document.
const MAX_CONTENT_LENGTH = 200_000;

function excerpt(content: string, length = 220): string {
  const plain = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > length ? `${plain.slice(0, length)}…` : plain;
}

function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const clean = t.trim().toLowerCase();
    if (clean) seen.add(clean);
  }
  return [...seen].slice(0, 20);
}

// ─── Auth middleware ──────────────────────────────────────────────────────────
// Any signed-in colleague can read and write — this is a shared team knowledge
// base, not a per-user resource, so there is no ownership check on writes.
threads.use("*", async (c, next) => {
  const authorization = c.req.header("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new HTTPException(401, { message: "Missing or invalid Authorization header" });
  }
  try {
    const idToken = authorization.slice(7);
    const decoded = await adminAuth.verifyIdToken(idToken);
    c.set("uid", decoded.uid);
  } catch {
    throw new HTTPException(401, { message: "Invalid or expired token" });
  }
  return next();
});

// ─── GET /api/threads ─────────────────────────────────────────────────────────
// Returns every thread with just enough to render the list + power client-side
// search (title/tags/excerpt) — the full content loads only when one is opened.
threads.get("/", async (c) => {
  const snap = await db.collection("threads").orderBy("updatedAt", "desc").get();
  return c.json(
    snap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title,
        tags: data.tags ?? [],
        excerpt: excerpt(data.content ?? ""),
        authorName: data.authorName ?? "",
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    }),
  );
});

// ─── GET /api/threads/:id ─────────────────────────────────────────────────────
threads.get("/:id", async (c) => {
  const doc = await db.collection("threads").doc(c.req.param("id")).get();
  if (!doc.exists) throw new HTTPException(404, { message: "Not found" });
  return c.json({ id: doc.id, ...doc.data() });
});

// ─── POST /api/threads ────────────────────────────────────────────────────────
threads.post("/", async (c) => {
  const uid = c.get("uid");
  const body = await c.req.json<{ title?: string; content?: string; tags?: unknown; authorName?: string }>();
  const title = body.title?.trim();
  const content = body.content ?? "";

  if (!title) throw new HTTPException(400, { message: "title is required" });
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new HTTPException(400, { message: "content is too long" });
  }

  const now = new Date().toISOString();
  const ref = await db.collection("threads").add({
    title,
    content,
    tags: normalizeTags(body.tags),
    authorId: uid,
    authorName: body.authorName?.trim() || "",
    createdAt: now,
    updatedAt: now,
  });

  const doc = await ref.get();
  return c.json({ id: ref.id, ...doc.data() }, 201);
});

// ─── PUT /api/threads/:id ──────────────────────────────────────────────────────
threads.put("/:id", async (c) => {
  const id = c.req.param("id");
  const docRef = db.collection("threads").doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new HTTPException(404, { message: "Not found" });

  const body = await c.req.json<{ title?: string; content?: string; tags?: unknown }>();
  const update: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (body.title !== undefined) {
    const title = body.title.trim();
    if (!title) throw new HTTPException(400, { message: "title cannot be empty" });
    update.title = title;
  }
  if (body.content !== undefined) {
    if (body.content.length > MAX_CONTENT_LENGTH) {
      throw new HTTPException(400, { message: "content is too long" });
    }
    update.content = body.content;
  }
  if (body.tags !== undefined) update.tags = normalizeTags(body.tags);

  await docRef.update(update);
  const updated = await docRef.get();
  return c.json({ id: updated.id, ...updated.data() });
});

// ─── DELETE /api/threads/:id ───────────────────────────────────────────────────
threads.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const docRef = db.collection("threads").doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new HTTPException(404, { message: "Not found" });
  await docRef.delete();
  return c.json({ ok: true });
});

export { threads as threadsRouter };
