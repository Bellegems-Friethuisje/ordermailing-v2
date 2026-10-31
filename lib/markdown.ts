import { marked } from "marked";
import DOMPurify from "dompurify";

marked.setOptions({ breaks: true, gfm: true });

/** Markdown → sanitized HTML, safe to drop straight into v-html. */
export function renderMarkdown(src: string): string {
  const raw = marked.parse(src ?? "", { async: false }) as string;
  // DOMPurify binds to a real `window` at import time — on the server there is
  // none, so `.sanitize` isn't callable there. Thread content only ever arrives
  // via a client-side fetch, so SSR output for this is always empty anyway;
  // skip sanitizing on the server instead of crashing the render.
  if (typeof window === "undefined" || typeof DOMPurify.sanitize !== "function") return "";
  return DOMPurify.sanitize(raw);
}
