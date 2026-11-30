import { apiFetch } from "@/lib/apiFetch";

export const WEBSITE_URL: string = (import.meta.env.PUBLIC_ENV__WEBSITE_URL as string) || "https://www.bellegemsfriethuisje.be";

/** `path` is "" or starts with "/". Never end in a slash: that request misses the route and gets redirected to http. */
export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await apiFetch(`/api/actueel${path}`, { method, ...(body !== undefined && { body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error((await res.text()) || `Fout ${res.status}`);
  return res.json() as Promise<T>;
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Shrinks photos in the browser so staff can upload straight from a phone. */
export async function uploadImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // Safari silently falls back to PNG for webp, so read the real type back.
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/webp", 0.82));
  const finalBlob =
    blob.type === "image/webp" ? blob : await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85));
  const { url } = await api<{ url: string }>("/upload", "POST", { name: file.name, type: finalBlob.type, content: await toBase64(finalBlob) });
  return { url, width: canvas.width, height: canvas.height };
}

export async function uploadPdf(file: File) {
  if (file.size > 3 * 1024 * 1024) throw new Error("De PDF is groter dan 3 MB.");
  const { url } = await api<{ url: string }>("/upload", "POST", { name: file.name, type: "application/pdf", content: await toBase64(file) });
  return { url, name: file.name, size: file.size };
}

export interface MenuProduct {
  id: number | string;
  name: string;
  price: number;
}

let menu: Promise<MenuProduct[]> | null = null;
export function menuProducts(): Promise<MenuProduct[]> {
  menu ??= fetch(`${WEBSITE_URL}/api/actueel-menu`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("menu"))))
    .then((d) => d.products as MenuProduct[])
    .catch((err) => {
      menu = null;
      throw err;
    });
  return menu;
}
