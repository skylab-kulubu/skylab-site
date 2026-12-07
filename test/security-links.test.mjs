// Security: where a visitor can be sent, and what an address from outside may become.
//
// - Sign-in: the callbackUrl a link carries never sends the browser off the site
//   (NextAuth's own redirect check, which the site keeps), and the sign-in page
//   never writes it back into its HTML as markup.
// - Addresses core sends (the ticket's QR, PDF, cover, map) load only over https,
//   from core itself or the club's media hosts; javascript:, data: and the like never.
// - Links the CMS editors type (menus, footer, Board, events, sites) are rendered as
//   they are: they rely on React refusing javascript: URLs, pinned here.
// - Rich text from the CMS reaches the page only through the sanitizer.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { createCmsAuthOptions } from "@skylab-kulubu/inscribed-auth/server";
import KeycloakProviderModule from "next-auth/providers/keycloak";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { GET as signInPage } from "../src/app/api/signin/route.ts";
import { richTextHtml } from "../src/lib/rich-text.ts";
import { coverUrl, mapsLink, parseTicket, ticketView, trustedUrl } from "../src/lib/ticket-page.ts";

const SITE = "https://site.test";
const CORE = "https://sandbox-api.yildizskylab.com";
const KEY = "K7M2QXZFABCDEFGHJKLMNPQRST";
// U+2028 ends a line inside a <script> in older engines; the page escapes it.
const LINE_SEPARATOR = String.fromCharCode(0x2028);

// Schemes a browser would run or render as a document, written the ways a filter can miss them.
const HOSTILE_SCHEMES = [
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  " javascript:alert(1)",
  "java\tscript:alert(1)",
  "\njavascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "data:image/svg+xml,<svg onload=alert(1)>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "blob:https://evil.example/1",
];

// --- Sign-in -------------------------------------------------------------------------

const require = createRequire(import.meta.url);
const nextAuthRoot = dirname(dirname(require.resolve("next-auth/jwt"))); // its exports list no core
const { AuthHandler } = require(join(nextAuthRoot, "core/index.js"));
const KeycloakProvider = KeycloakProviderModule.default ?? KeycloakProviderModule;

process.env.NEXTAUTH_URL = SITE;
// src/lib/auth.ts cannot be imported here (its default import of the Keycloak provider is
// CommonJS), so the options are built the same way; the test below holds the file to it.
const quiet = { error() {}, warn() {}, debug() {} };
const authOptions = createCmsAuthOptions({
  provider: KeycloakProvider({ clientId: "c", clientSecret: "s", issuer: "https://kc.test/realms/x" }),
  adminRole: "cms:access",
  isAdmin: () => false,
  extraOptions: { logger: quiet },
});
authOptions.secret = "test-secret-not-a-real-one";

async function signInWith(callbackUrl) {
  return AuthHandler({
    req: { method: "GET", action: "signin", query: { callbackUrl }, cookies: {}, headers: { host: "site.test" }, body: {} },
    options: authOptions,
  });
}

test("the site's auth options keep NextAuth's own redirect check", () => {
  const source = readFileSync(new URL("../src/lib/auth.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /extraCallbacks|redirect\s*[(:]/, "auth.ts must not replace NextAuth's redirect callback");
  assert.equal(authOptions.callbacks.redirect, undefined);
});

test("a sign-in link's callbackUrl never leads off the site", async () => {
  for (const target of [
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "https://site.test.evil.example/",
    "https://evil.example@site.test.evil.example/",
    "http://site.test/",
  ]) {
    const answer = await signInWith(target);
    assert.ok(answer.redirect, target);
    const next = new URL(answer.redirect, SITE);
    assert.equal(next.origin, SITE, target);
    assert.equal(next.pathname, "/api/signin", target);
    assert.equal(new URL(next.searchParams.get("callbackUrl")).origin, SITE, target);
    const kept = answer.cookies.find((cookie) => cookie.name.endsWith("next-auth.callback-url"));
    assert.equal(new URL(kept.value).origin, SITE, target);
  }
});

test("a page of the site is kept as the sign-in's way back", async () => {
  const answer = await signInWith("/bilet/ABC");
  assert.equal(new URL(answer.redirect, SITE).searchParams.get("callbackUrl"), `${SITE}/bilet/ABC`);
});

test("a script or data address as callbackUrl is refused outright", async () => {
  for (const target of ["javascript:alert(1)", "data:text/html,x"]) {
    const answer = await signInWith(target);
    assert.equal(answer.redirect, undefined, target);
    assert.equal(answer.status, 500, target);
  }
});

test("the sign-in page writes callbackUrl back as data, never as markup", async () => {
  for (const callbackUrl of [
    '"</script><script>alert(1)</script>',
    '"><img src=x onerror=alert(1)>',
    `'-alert(1)-'${LINE_SEPARATOR}`,
  ]) {
    const response = signInPage(new Request(`${SITE}/api/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`));
    const html = await response.text();
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((html.match(/<script>/g) ?? []).length, 1, callbackUrl);
    assert.doesNotMatch(html, /<img src=x|<\/script><script>alert/, callbackUrl);
    assert.ok(!html.includes(LINE_SEPARATOR), callbackUrl);
    // The form always posts to NextAuth on this site, whatever the link carried.
    assert.match(html, /form\.action = "\/api\/auth\/signin\/keycloak";/);
    assert.match(html, /<a href="\/api\/auth\/signin\/keycloak\?callbackUrl=[^"<>]*">/);
  }
});

// --- Addresses from core --------------------------------------------------------------

test("an address from core in a hostile scheme is never loaded or linked", () => {
  for (const value of HOSTILE_SCHEMES) {
    assert.equal(trustedUrl(value, CORE), null, value);
    assert.equal(coverUrl(value, CORE), null, value);
    const fallback = mapsLink({ mapsUrl: value, venueLat: null, venueLng: null, venue: "" });
    assert.equal(fallback, null, value);
  }
});

test("a ticket whose QR, PDF, cover and map are hostile shows none of them", () => {
  for (const value of HOSTILE_SCHEMES) {
    const ticket = parseTicket({
      eventName: "Etkinlik",
      state: "active",
      qrUrl: value,
      pdfUrl: value,
      coverImageUrl: value,
      mapsUrl: value,
      venue: "",
    });
    const view = ticketView(ticket, CORE, new Date("2026-12-12T08:00:00Z"));
    assert.deepEqual([view.qrSrc, view.pdfHref, view.coverSrc, view.mapsHref], [null, null, null, null], value);
  }
});

test("a cover never loads from a host made to look like the club's", () => {
  for (const value of [
    "https://cdn.yildizskylab.com.evil.example/k.jpg",
    "https://evil.example/cdn.yildizskylab.com/k.jpg",
    "https://cdn.yildizskylab.com@evil.example/k.jpg",
    "https://evil.example/?u=https://cdn.yildizskylab.com/k.jpg",
    "//evil.example/k.jpg",
  ]) {
    assert.equal(coverUrl(value, CORE), null, value);
  }
  assert.equal(coverUrl(`${CORE}/v1/public/tickets/${KEY}/qr.png`, CORE), `${CORE}/v1/public/tickets/${KEY}/qr.png`);
});

test("plain http from anywhere but core itself is refused", () => {
  assert.equal(trustedUrl("http://sandbox-api.yildizskylab.com.evil.example/x", CORE), null);
  assert.equal(trustedUrl("http://evil.example/x", CORE), null);
  assert.equal(mapsLink({ mapsUrl: "http://maps.example/x", venueLat: null, venueLng: null, venue: "" }), null);
});

// --- Links the CMS editors type --------------------------------------------------------

test("React still refuses a javascript: link, which the CMS's links rely on", () => {
  // Header, Footer, Board, Events and Sites render the CMS's link fields as href unchecked.
  for (const href of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\tscript:alert(1)"]) {
    const html = renderToStaticMarkup(createElement("a", { href }, "x"));
    assert.doesNotMatch(html, /alert\(1\)/, href);
    assert.match(html, /React has blocked a javascript: URL/, href);
  }
});

test("every link the CMS can fill that opens a new tab gives the new page no handle on this one", () => {
  for (const file of sourceFiles()) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/target(?:=\{?|:\s*)"_blank"/g)) {
      const around = source.slice(Math.max(0, match.index - 400), match.index + 400);
      assert.match(around, /noopener|noreferrer/, `${file}: target="_blank" without rel noopener`);
    }
  }
});

// --- Rich text from the CMS --------------------------------------------------------------

test("rich text from the CMS reaches the page only through the sanitizer", () => {
  const raw = [];
  let sanitized = 0;
  for (const file of sourceFiles()) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/dangerouslySetInnerHTML=\{\{([\s\S]*?)\}\}/g)) {
      if (/richTextHtml\(/.test(match[1])) sanitized++;
      else raw.push(file.replace(/^.*\/src\//, "src/"));
    }
  }
  assert.deepEqual(raw, []);
  assert.ok(sanitized >= 2, "the Teams and Events descriptions");
});

test("the sanitizer keeps an editor's formatting and drops what would run", () => {
  assert.equal(
    richTextHtml('<p>Proje <strong>geliştiriyoruz</strong>, <a href="https://yildizskylab.com">site</a><br></p>'),
    '<p>Proje <strong>geliştiriyoruz</strong>, <a href="https://yildizskylab.com">site</a><br></p>',
  );
  for (const hostile of [
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" JaVaScRiPt:alert(1)">x</a>',
    '<svg><script>alert(1)</script></svg>',
    '<iframe src="https://evil.example"></iframe>',
    '<div onmouseover="alert(1)">x</div>',
    '<form action="https://evil.example"><input name="q"></form>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  ]) {
    const html = richTextHtml(hostile);
    assert.doesNotMatch(html, /<script|onerror|onmouseover|javascript:|<iframe|alert\(1\)<\/script/i, hostile);
  }
  assert.equal(richTextHtml(undefined), "");
  assert.equal(richTextHtml(null), "");
  assert.equal(richTextHtml({ html: "<b>x</b>" }), "");
});

function sourceFiles(dir = new URL("../src", import.meta.url).pathname) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...sourceFiles(path));
    else if (/\.(tsx|jsx)$/.test(name)) files.push(path);
  }
  return files;
}
