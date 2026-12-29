import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebase-admin";

// Who has a running count open, and which field they are in. One document per
// count, so reading everybody costs a single read however many people join.

export interface PresenceFocus {
  key: string;
  field: "quantity" | "price";
}

export interface Peer {
  sessionId: string;
  name: string;
  color: number;
  focus: PresenceFocus | null;
}

interface Session {
  uid: string;
  name: string;
  color: number;
  focus: PresenceFocus | null;
  at: number;
}

const COLOR_COUNT = 8;
// Screens check in every ~1s. A heartbeat is only written this often, to spare
// writes; a session silent for STALE_MS has closed its tab or lost its network.
const HEARTBEAT_MS = 8_000;
const STALE_MS = 25_000;

const names = new Map<string, string>();

async function displayName(uid: string): Promise<string> {
  let name = names.get(uid);
  if (!name) {
    const data = (await db.collection("users").doc(uid).get()).data();
    name = String(data?.name || data?.email?.split("@")[0] || "Iemand");
    names.set(uid, name);
  }
  return name;
}

function presenceRef(countId: string) {
  return db.collection("inventory_presence").doc(countId);
}

export interface Presence {
  me: { name: string; color: number };
  peers: Peer[];
}

// Several people can share one account, so a screen (session), not a user, is
// what gets a name and a colour: "Elias", "Elias 2", …
function newIdentity(base: string, others: Peer[]) {
  const names = new Set(others.map((p) => p.name));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
  // First free colour, so people who are here together stay distinguishable.
  const colors = new Set(others.map((p) => p.color));
  let color = 0;
  while (colors.has(color) && color < COLOR_COUNT - 1) color++;
  return { name, color };
}

function read(sessions: Record<string, Session>, sessionId: string, now: number) {
  const stale: string[] = [];
  const peers: Peer[] = [];
  for (const [id, s] of Object.entries(sessions)) {
    if (id === sessionId) continue;
    if (now - s.at > STALE_MS) stale.push(id);
    else peers.push({ sessionId: id, name: s.name, color: s.color, focus: s.focus ?? null });
  }
  return { mine: sessions[sessionId] as Session | undefined, peers, stale };
}

/** Records that this screen is (still) here and returns it and everyone else. */
export async function touchPresence(
  countId: string,
  sessionId: string,
  uid: string,
  focus: PresenceFocus | null,
): Promise<Presence> {
  const ref = presenceRef(countId);
  const now = Date.now();
  const sessionsOf = (doc: FirebaseFirestore.DocumentSnapshot) =>
    (doc.data()?.sessions ?? {}) as Record<string, Session>;
  const { mine, peers, stale } = read(sessionsOf(await ref.get()), sessionId, now);

  if (!mine) {
    const base = await displayName(uid);
    // Joining is transactional: two screens arriving together must not both
    // take the same name and colour.
    return db.runTransaction(async (tx) => {
      const others = read(sessionsOf(await tx.get(ref)), sessionId, now).peers;
      const me = newIdentity(base, others);
      tx.set(ref, { sessions: { [sessionId]: { uid, ...me, focus, at: now } } }, { merge: true });
      return { me, peers: others };
    });
  }

  const updates: Record<string, unknown> = Object.fromEntries(stale.map((id) => [id, FieldValue.delete()]));
  const moved = mine.focus?.key !== focus?.key || mine.focus?.field !== focus?.field;
  if (moved || now - mine.at > HEARTBEAT_MS) updates[sessionId] = { ...mine, focus, at: now };
  if (Object.keys(updates).length > 0) await ref.set({ sessions: updates }, { merge: true });
  return { me: { name: mine.name, color: mine.color }, peers };
}

export async function leavePresence(countId: string, sessionId: string): Promise<void> {
  await presenceRef(countId).set({ sessions: { [sessionId]: FieldValue.delete() } }, { merge: true });
}
