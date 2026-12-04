import NextAuth from "next-auth";
import { decode } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import { authOptions } from "@/lib/auth";
import { isDocumentRequest, keptSetCookies, parseSetCookie, type SessionFingerprint } from "@/lib/session-cookie-writes";

const handler = NextAuth(authOptions);

// NextAuth's session cookie: __Secure- in front on https.
const SESSION_COOKIES = ["__Secure-next-auth.session-token", "next-auth.session-token"];

/** The session a session cookie's value holds, as much of it as tells two apart; null when it cannot be read. */
async function readSession(value: string): Promise<SessionFingerprint | null> {
  try {
    const secret = authOptions.secret ?? process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "";
    const token = await decode({ token: value, secret });
    return token ? { accessToken: token.accessToken, refreshToken: token.refreshToken, error: token.error } : null;
  } catch {
    return null;
  }
}

/**
 * A background GET (SessionProvider's /api/auth/session) writes the session
 * cookie only when the session changed (src/lib/session-cookie-writes.ts):
 * one that answers after "Çıkış yap" must not put the old session back.
 */
async function GET(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }): Promise<Response> {
  const response: Response = await handler(request, context);
  if (isDocumentRequest(request.headers)) return response;
  const lines = response.headers.getSetCookie();
  const written = lines.map((line) => parseSetCookie(line).name);
  const name = SESSION_COOKIES.find((cookie) => written.some((n) => n === cookie || n.startsWith(`${cookie}.`)));
  if (!name) return response;
  const kept = await keptSetCookies(lines, name, request.cookies.getAll(), readSession);
  if (kept.length === lines.length) return response;
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const line of kept) headers.append("set-cookie", line);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export { GET, handler as POST };
