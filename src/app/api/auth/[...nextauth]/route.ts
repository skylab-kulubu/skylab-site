import NextAuth from "next-auth";
import { decode } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import { authOptions } from "@/lib/auth";
import { quietSessionWrites, type SessionFingerprint } from "@/lib/session-cookie-writes";

const handler = NextAuth(authOptions);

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
  return quietSessionWrites(request.headers, request.cookies.getAll(), response, readSession);
}

export { GET, handler as POST };
