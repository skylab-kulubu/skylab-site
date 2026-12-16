// A link an editor typed in the CMS that opens another site (Board profiles, events, sites)
// is used only when it is an http(s) address; anything else (another scheme, a typo)
// gives no link at all.

/** The address trimmed when it starts with http:// or https://, otherwise empty. */
export function webUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const url = value.trim();
  return /^https?:\/\//i.test(url) ? url : "";
}
