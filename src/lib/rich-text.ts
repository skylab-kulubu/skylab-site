// Rich text from the CMS (a RichText block) as the page writes it: through DOMPurify with
// its defaults, the way inscribed draws its own RichText blocks. The editor's formatting
// stays; only markup that shows content is written.
import DOMPurify from "isomorphic-dompurify";

export function richTextHtml(value: unknown): string {
  return typeof value === "string" && value ? DOMPurify.sanitize(value) : "";
}
