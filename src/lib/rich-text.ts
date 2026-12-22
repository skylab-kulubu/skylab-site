// Rich text from the CMS (a RichText block) as the page writes it: through DOMPurify, the
// way inscribed draws its own RichText blocks. The editor's formatting stays; only markup
// that shows content is written. Unlike there, a link keeps its `target`, so the editor's
// links open in a new tab.
import DOMPurify from "isomorphic-dompurify";

// Pages render per request, but the CMS's texts rarely change, so each text is cleaned once
// and its result kept. The whole text is the key: an edited one is cleaned again. Past either
// limit the oldest results go; the character limit counts texts and results together.
export const KEPT_TEXTS = 200;
export const KEPT_CHARACTERS = 1_000_000;

const kept = new Map<string, string>();
let characters = 0;

export function richTextHtml(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const known = kept.get(value);
  if (known !== undefined) return known;

  const html = DOMPurify.sanitize(value, { ADD_ATTR: ["target"] });
  const size = value.length + html.length;
  if (size > KEPT_CHARACTERS) return html;
  kept.set(value, html);
  characters += size;
  for (const [text, result] of kept) {
    if (kept.size <= KEPT_TEXTS && characters <= KEPT_CHARACTERS) break;
    kept.delete(text);
    characters -= text.length + result.length;
  }
  return html;
}
