import assert from "node:assert/strict";
import { test } from "node:test";

import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import { createCmsAuthOptions } from "@skylab-kulubu/inscribed-auth/server";
import { decode, encode } from "next-auth/jwt";
import KeycloakProviderModule from "next-auth/providers/keycloak";

import {
  isDocumentRequest,
  joinSession,
  keptSetCookies,
  quietSessionWrites,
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

test("a page the person opens counts as a document; a fetch, a prefetch and no Fetch Metadata do not", () => {
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document" })), true);
  assert.equal(isDocumentRequest(new Headers()), false);
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "empty" })), false);
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document", "sec-purpose": "prefetch;prerender" })), false);
  assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document", purpose: "prefetch" })), false);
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

// The real NextAuth v4 GET handler, as the route's handler runs it (next-auth/next/index.js):
// AuthHandler with inscribed-auth's options, turned into a Response by toResponse.
const require = createRequire(import.meta.url);
const nextAuthRoot = dirname(dirname(require.resolve("next-auth/jwt"))); // its exports list neither core nor next/utils
const { AuthHandler } = require(join(nextAuthRoot, "core/index.js"));
const { toResponse } = require(join(nextAuthRoot, "next/utils.js"));
const KeycloakProvider = KeycloakProviderModule.default ?? KeycloakProviderModule;

process.env.NEXTAUTH_URL = "https://site.test";
delete process.env.KEYCLOAK_ISSUER; // the refresh fails at once, without the network
const options = createCmsAuthOptions({
  provider: KeycloakProvider({ clientId: "c", clientSecret: "s", issuer: "https://kc.test/realms/x" }),
});
options.secret = SECRET;

async function sessionGet(cookies, headers) {
  const answer = await AuthHandler({
    req: { method: "GET", action: "session", cookies: Object.fromEntries(cookies.map((c) => [c.name, c.value])), headers: { host: "site.test" }, query: {}, body: {} },
    options,
  });
  return quietSessionWrites(new Headers(headers), cookies, toResponse(answer), read);
}

const sessionWrites = (response) =>
  response.headers.getSetCookie().map((line) => line.split("=")[0]).filter((name) => name.startsWith(NAME));

const live = (fields = {}) => ({ ...session("at-1"), accessTokenExpires: Date.now() + 3600_000, ...fields });

test("route: a background session GET does not write an unchanged split session", async () => {
  const cookies = chunks(await jwt(live()));
  const response = await sessionGet(cookies, { "sec-fetch-dest": "empty" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).accessToken, "at-1");
  assert.deepEqual(sessionWrites(response), []);
});

test("route: a page the person opens still writes it", async () => {
  const cookies = chunks(await jwt(live()));
  const response = await sessionGet(cookies, { "sec-fetch-dest": "document" });
  assert.deepEqual(sessionWrites(response), cookies.map((c) => c.name));
});

test("route: without Fetch Metadata the unchanged session is not written", async () => {
  const response = await sessionGet(chunks(await jwt(live())), {});
  assert.deepEqual(sessionWrites(response), []);
});

test("route: a refused refresh is written", async () => {
  // The access token has expired; the refresh goes to an unreachable Keycloak and is refused.
  const cookies = chunks(await jwt(live({ accessTokenExpires: Date.now() - 1000 })));
  const response = await sessionGet(cookies, { "sec-fetch-dest": "empty" });
  assert.equal((await response.json()).error, "RefreshAccessTokenError");
  assert.deepEqual(sessionWrites(response), cookies.map((c) => c.name));
});

test("route: an unreadable session cookie is cleared as before", async () => {
  const response = await sessionGet([{ name: NAME, value: "not-a-jwe" }], { "sec-fetch-dest": "empty" });
  const lines = response.headers.getSetCookie().filter((line) => line.startsWith(NAME));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Max-Age=0/);
});
