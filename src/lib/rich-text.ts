// Rich text from the CMS (a RichText block) as the page writes it: through DOMPurify,
// the way inscribed draws its own RichText blocks. The editor's formatting stays; a
// script, an event handler or a javascript: link never reaches the visitor, whose
// page may also hold a signed-in editor's token.
import DOMPurify from "isomorphic-dompurify";

export function richTextHtml(value: unknown): string {
  return typeof value === "string" && value ? DOMPurify.sanitize(value) : "";
}
