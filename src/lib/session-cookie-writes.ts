/**
 * Which session cookie writes a background response keeps
 * (src/app/api/auth/[...nextauth]/route.ts).
 *
 * NextAuth v4 writes the session cookie again on every GET /api/auth/session:
 * the JWT is encrypted anew with a later expiry even when nothing in it
 * changed. SessionProvider asks for it in the background (when the tab comes
 * back into view). One that left before "Çıkış yap" and answers after it puts
 * the old session back in the browser. Keycloak has already ended the session
 * by then (inscribed-auth's signOut event), so the refresh token in it is dead,
 * but its access token stays valid for up to 5 minutes. So a background
 * response writes the session cookie only when the session in it changed (a
 * refreshed or refused token). The same rule as skymail-frontend's proxy
 * (src/lib/auth/session-cookie-writes.ts there), here for v4 and for a session
 * split into chunks (name.0, name.1, …): a session holding Keycloak's access,
 * refresh and ID tokens is bigger than one cookie.
 *
 * Pure, for the tests: the route passes in how to read a session.
 */

/** What decides whether two sessions are the same: the tokens and a refusal. */
export type SessionFingerprint = Readonly<{ accessToken?: unknown; refreshToken?: unknown; error?: unknown }>;

export type Cookie = Readonly<{ name: string; value: string }>;

/**
 * Whether the request is a page the person opens: a document that is not a
 * prefetch. Without Fetch Metadata (Sec-Fetch-Dest) it counts as a
 * background request: the safe side, it writes the session only when it changed.
 */
export function isDocumentRequest(headers: Headers): boolean {
  if (headers.get("sec-fetch-dest") !== "document") return false;
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`.toLowerCase();
  return !purpose.includes("prefetch");
}

/** A Set-Cookie line's cookie name and value. */
export function parseSetCookie(line: string): Cookie {
  const pair = line.split(";")[0] ?? "";
  const at = pair.indexOf("=");
  return at < 0 ? { name: pair.trim(), value: "" } : { name: pair.slice(0, at).trim(), value: pair.slice(at + 1).trim() };
}

/** The chunk's place: -1 for the unsplit cookie, n for name.n, null for another cookie. */
function chunkIndex(name: string, cookieName: string): number | null {
  if (name === cookieName) return -1;
  if (!name.startsWith(`${cookieName}.`)) return null;
  const suffix = name.slice(cookieName.length + 1);
  return /^\d+$/.test(suffix) ? Number(suffix) : null;
}

/** The session the cookies carry, put back together from its chunks; "" when there is none. */
export function joinSession(cookies: readonly Cookie[], cookieName: string): string {
  return cookies
    .map((cookie) => ({ index: chunkIndex(cookie.name, cookieName), value: cookie.value }))
    .filter((chunk): chunk is { index: number; value: string } => chunk.index !== null && chunk.value !== "")
    .sort((a, b) => a.index - b.index)
    .map((chunk) => chunk.value)
    .join("");
}

/**
 * The Set-Cookie lines a background response keeps: all of them but the
 * session's writes when they carry the same session as the request's
 * cookies. A cleared session and one that cannot be read are kept as they are.
 */
export async function keptSetCookies(
  lines: readonly string[],
  cookieName: string,
  requestCookies: readonly Cookie[],
  read: (value: string) => Promise<SessionFingerprint | null>,
): Promise<string[]> {
  const session = lines.filter((line) => chunkIndex(parseSetCookie(line).name, cookieName) !== null);
  if (session.length === 0) return [...lines];
  const before = joinSession(requestCookies, cookieName);
  const after = joinSession(session.map(parseSetCookie), cookieName);
  if (!before || !after) return [...lines];
  const [was, is] = await Promise.all([read(before), read(after)]);
  if (!was || !is) return [...lines];
  const same = was.accessToken === is.accessToken && was.refreshToken === is.refreshToken && was.error === is.error;
  return same ? lines.filter((line) => !session.includes(line)) : [...lines];
}

// NextAuth's session cookie: __Secure- in front on https.
const SESSION_COOKIES = ["__Secure-next-auth.session-token", "next-auth.session-token"];

/**
 * The answer of NextAuth's GET handler as the browser gets it: for a
 * request that is not a page the person opens, without the session writes
 * that carry the same session as the request's cookies.
 */
export async function quietSessionWrites(
  requestHeaders: Headers,
  requestCookies: readonly Cookie[],
  response: Response,
  read: (value: string) => Promise<SessionFingerprint | null>,
): Promise<Response> {
  if (isDocumentRequest(requestHeaders)) return response;
  const lines = response.headers.getSetCookie();
  const written = lines.map((line) => parseSetCookie(line).name);
  const name = SESSION_COOKIES.find((cookie) => written.some((n) => n === cookie || n.startsWith(`${cookie}.`)));
  if (!name) return response;
  const kept = await keptSetCookies(lines, name, requestCookies, read);
  if (kept.length === lines.length) return response;
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const line of kept) headers.append("set-cookie", line);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
