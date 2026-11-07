import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { adminAuth, db } from "../firebase-admin";
import { supabase } from "../supabase";

const menuboard = new Hono<{ Variables: { uid: string } }>();

const BUCKET = "menu-images";
const DOC_ID = "main";

// ─── Bucket bootstrap ─────────────────────────────────────────────────────────
let _bucketReady = false;
async function ensureBucket() {
  if (_bucketReady) return;
  const { data: buckets } = await supabase.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BUCKET);
  if (!exists) {
    const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
    if (error && !error.message.includes("already exists")) {
      throw new Error(`Failed to create storage bucket "${BUCKET}": ${error.message}`);
    }
  }
  _bucketReady = true;
}

// ─── Auth middleware ──────────────────────────────────────────────────────────
menuboard.use("*", async (c, next) => {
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

const DEFAULT_BOARD = {
  id: DOC_ID,
  accentColor: "#c2525f",
  drinkColumns: [],
  categoryColumns: [],
  updatedAt: new Date(0).toISOString(),
};

// ─── GET /api/menuboard ────────────────────────────────────────────────────────
menuboard.get("/", async (c) => {
  const doc = await db.collection("menuBoards").doc(DOC_ID).get();
  if (!doc.exists) return c.json(DEFAULT_BOARD);
  return c.json({ id: doc.id, ...doc.data() });
});

// ─── PUT /api/menuboard ────────────────────────────────────────────────────────
// Full replace: the board is one cohesive layout, far simpler to overwrite whole
// than to diff nested column/card/item arrays on every drag-and-drop change.
menuboard.put("/", async (c) => {
  const body = await c.req.json<{ accentColor?: string; drinkColumns?: unknown; categoryColumns?: unknown }>();
  if (!Array.isArray(body.drinkColumns) || !Array.isArray(body.categoryColumns)) {
    throw new HTTPException(400, { message: "drinkColumns and categoryColumns are required arrays" });
  }

  const data = {
    accentColor: body.accentColor || DEFAULT_BOARD.accentColor,
    drinkColumns: body.drinkColumns,
    categoryColumns: body.categoryColumns,
    updatedAt: new Date().toISOString(),
  };

  await db.collection("menuBoards").doc(DOC_ID).set(data);
  return c.json({ id: DOC_ID, ...data });
});

// ─── POST /api/menuboard/upload-image ─────────────────────────────────────────
// Accepts a single image file, uploads it to Supabase Storage, returns its public URL.
// Used when a staff member swaps a drink photo for a new one.
menuboard.post("/upload-image", async (c) => {
  await ensureBucket();

  const formData = await c.req.parseBody();
  const file = formData["file"] as File | undefined;
  if (!file || !(file instanceof File)) {
    throw new HTTPException(400, { message: "file is required" });
  }

  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = `drinks/${Date.now()}-${Math.floor(Math.random() * 10000)}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, buffer, { contentType: file.type || "image/png", upsert: true });

  if (error) {
    throw new HTTPException(500, { message: `Failed to upload image: ${error.message}` });
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return c.json({ url: data.publicUrl });
});

export { menuboard as menuboardRouter };
