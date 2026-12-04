import assert from "node:assert/strict";
import { test } from "node:test";

import { decode, encode } from "next-auth/jwt";

import {
  isDocumentRequest,
  joinSession,
  keptSetCookies,
} from "../src/lib/session-cookie-writes.ts";

const NAME = "__Secure-next-auth.session-token";
const SECRET = "test-secret-not-a-real-one";
const ATTRS = "Path=/; Expires=Sun, 03 Jan 2027 10:00:00 GMT; HttpOnly; Secure; SameSite=Lax";
const CLEARED = "Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
// NextAuth v4 splits a session cookie into chunks of this many characters (next-auth/core/lib/cookie.js).
const CHUNK_SIZE = 4096 - 163;

async function read(value) {
  const token = await decode({ token: value, secret: SECRET }).catch(() => null);
  return token ? { accessToken: token.accessToken, refreshToken: token.refreshToken, error: token.error } : null;
}

// A session like inscribed-auth's: Keycloak's access, refresh and ID tokens; big enough to be split.
function session(accessToken, refreshToken = "rt-1") {
  return { sub: "u-1", accessToken, refreshToken, idToken: "id.".padEnd(1500, "i"), clientRoles: ["cms:access"] };
}

async function jwt(token, padding = 2500) {
  return encode({ token: { ...token, padding: "p".repeat(padding) }, secret: SECRET });
}

/** The cookies NextAuth v4 writes for a value: one, or name.0, name.1, … */
function chunks(value) {
  if (value.length <= CHUNK_SIZE) return [{ name: NAME, value }];
  const out = [];
  for (let i = 0; i * CHUNK_SIZE < value.length; i++) {
    out.push({ name: `${NAME}.${i}`, value: value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) });
  }
  return out;
}

const setCookies = (cookies, attrs = ATTRS) => cookies.map((c) => `${c.name}=${c.value}; ${attrs}`);

test("a page the person opens counts as a document, a fetch does not", () => {
  assert.equal(isDocumentRequest(new Headers()), true);
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document" })), true);
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "empty" })), false);
});

test("chunks are put back together in order", () => {
  const cookies = [
    { name: `${NAME}.1`, value: "b" },
    { name: "other", value: "x" },
    { name: `${NAME}.0`, value: "a" },
    { name: `${NAME}.2`, value: "" },
  ];
  assert.equal(joinSession(cookies, NAME), "ab");
  assert.equal(joinSession([{ name: `${NAME}.x`, value: "a" }], NAME), "");
});

test("the session is big enough to be split, as with Keycloak's three tokens", async () => {
  assert.ok(chunks(await jwt(session("at-1"))).length > 1);
});

test("an unchanged split session is not written again; other cookies stay", async () => {
  const request = chunks(await jwt(session("at-1")));
  const written = setCookies(chunks(await jwt(session("at-1"))));
  const csrf = "__Host-next-auth.csrf-token=abc; Path=/; HttpOnly; Secure; SameSite=Lax";
  assert.deepEqual(await keptSetCookies([csrf, ...written], NAME, request, read), [csrf]);
});

test("an unchanged single cookie session is not written again", async () => {
  const small = { sub: "u-1", accessToken: "at-1", refreshToken: "rt-1" };
  const request = [{ name: NAME, value: await encode({ token: small, secret: SECRET }) }];
  const written = [`${NAME}=${await encode({ token: small, secret: SECRET })}; ${ATTRS}`];
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), []);
});

test("a refreshed session is written", async () => {
  const request = chunks(await jwt(session("at-1")));
  const written = setCookies(chunks(await jwt(session("at-2", "rt-2"))));
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), written);
});

test("a refused refresh is written", async () => {
  const request = chunks(await jwt(session("at-1")));
  const written = setCookies(chunks(await jwt({ ...session("at-1"), error: "RefreshAccessTokenError" })));
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), written);
});

test("a cleared session is written", async () => {
  const request = chunks(await jwt(session("at-1")));
  const written = setCookies(request.map((c) => ({ name: c.name, value: "" })), CLEARED);
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), written);
});

test("without a session in the request everything is written", async () => {
  const written = setCookies(chunks(await jwt(session("at-1"))));
  assert.deepEqual(await keptSetCookies(written, NAME, [], read), written);
});

test("a session that cannot be read is written", async () => {
  const request = [{ name: NAME, value: "not-a-jwe" }];
  const written = setCookies(chunks(await jwt(session("at-1"))));
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), written);
});

test("the same session in fewer chunks drops the new chunks and the clear of the last", async () => {
  const request = chunks(await jwt(session("at-1"), 6000));
  const fewer = chunks(await jwt(session("at-1")));
  assert.ok(request.length > fewer.length);
  const written = [
    ...setCookies(fewer),
    ...setCookies(request.slice(fewer.length).map((c) => ({ name: c.name, value: "" })), CLEARED),
  ];
  assert.deepEqual(await keptSetCookies(written, NAME, request, read), []);
});
