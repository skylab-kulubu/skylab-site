// Security: what a visitor types or puts in an address reaches core only in the shape
// core expects, and the site's own answers carry the headers that keep secrets in them
// (ticket keys, door tokens, certificate serials) out of logs, caches and Referers.
//
// next.config.ts, the middleware and the routes import Next or the @/ alias, which
// Node's loader cannot resolve outside Next, so their rules are read from the files.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fetchCertificatePdf, certificatePdfRewrite } from "../src/lib/certificate-pdf.ts";
import { serialFromInput, SERIAL_PATTERN } from "../src/lib/certificate-serial.ts";
import { guestCheckInUrl, isSessionId } from "../src/lib/door-check-in.ts";
import { findCheckIns, findTicket, isTicketKey, requestCancel, visitorAddress } from "../src/lib/ticket-page.ts";

const CORE = "https://sandbox-api.yildizskylab.com";
const KEY = "K7M2QXZFABCDEFGHJKLMNPQRST";
const SESSION = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

// Values a path segment or a query can carry to make core's address say something else.
const HOSTILE_SEGMENTS = [
  "",
  "..",
  "../../v1/me",
  "..%2F..%2Fv1%2Fme",
  "%2e%2e",
  "a/b",
  "a\\b",
  "a?b=c",
  "a#b",
  "<script>alert(1)</script>",
  "javascript:alert(1)",
  "\u0000",
];

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// --- Ids and keys before core is asked --------------------------------------------------

test("a ticket key carries nothing but its 26 characters", () => {
  for (const bad of [...HOSTILE_SEGMENTS, `${KEY}\n`, `\n${KEY}`, `${KEY} `, `${KEY}/check-ins`, `${KEY}%00`, KEY.replace("K", String.fromCharCode(0x39a)) /* Greek capital kappa */]) {
    assert.equal(isTicketKey(bad), false, JSON.stringify(bad));
  }
  assert.equal(isTicketKey(KEY), true);
});

test("a malformed key never reaches core, on any of the ticket's three calls", async () => {
  let calls = 0;
  const counting = async () => {
    calls++;
    return new Response("{}");
  };
  for (const bad of [...HOSTILE_SEGMENTS, `${KEY}\n`, `${KEY}/cancel`]) {
    await findTicket(bad, CORE, { fetchImpl: counting });
    await findCheckIns(bad, CORE, { fetchImpl: counting });
    await requestCancel(bad, CORE, { fetchImpl: counting });
  }
  assert.equal(calls, 0);
});

test("a Session id is a UUID and nothing else", () => {
  for (const bad of [...HOSTILE_SEGMENTS, `${SESSION}\n`, `${SESSION}/check-in`, `${SESSION}x`]) {
    assert.equal(isSessionId(bad), false, JSON.stringify(bad));
  }
});

test("the door asks core only for a Session id the page checked", () => {
  // The page hands the form a door token only for a UUID; without one the form never posts.
  const page = read("src/app/kapi/[sessionId]/page.tsx");
  assert.match(page, /const doorToken = validSession \? doorTokenFrom\(dq\) : null;/);
  const form = read("src/components/door/GuestCheckIn.tsx");
  assert.match(form, /if \(locked \|\| !doorToken\) return;/);
});

test("the door's check-in address keeps whatever it is given inside one path segment", () => {
  // "." and ".." are left to the check above: a URL resolves them whatever the encoding.
  for (const bad of HOSTILE_SEGMENTS.filter((value) => value && value !== "..")) {
    const url = new URL(guestCheckInUrl(CORE, bad));
    assert.equal(url.origin, CORE, bad);
    assert.match(url.pathname, /^\/v1\/sessions\/[^/]+\/check-in\/guest$/, bad);
    assert.equal(url.search, "", bad);
    assert.equal(url.hash, "", bad);
  }
});

// --- Certificate serials ------------------------------------------------------------------

test("whatever is typed into /sertifika, only a serial of hex digits comes out", () => {
  for (const input of [
    ...HOSTILE_SEGMENTS,
    "javascript:alert(1)//0123456789ABCDEF",
    "0123456789ABCDEF<script>",
    "https://evil.example/c/0123456789ABCDEF?next=//evil.example",
    "0123456789ABCDEF\n0123456789ABCDEF",
    "0".repeat(10_000),
  ]) {
    const serial = serialFromInput(input);
    assert.ok(serial === null || /^(?:[0-9A-F]{16}|[0-9A-F]{32})$/.test(serial), JSON.stringify(input));
  }
  // The lookup then opens /sertifika/{serial} on this site: a serial cannot carry a path or a host.
  assert.equal(serialFromInput("https://evil.example/c/0123456789ABCDEF"), "0123456789ABCDEF");
});

test("only letters and digits are rewritten to the PDF route", () => {
  for (const path of [
    "/sertifika/..%2F..%2Fetc.pdf",
    "/sertifika/../api/auth.pdf",
    "/sertifika/a/b.pdf",
    "/sertifika/a.b.pdf",
    "/sertifika/%2e%2e.pdf",
    "/sertifika/ABC.pdf/x",
    `/sertifika/${"A".repeat(65)}.pdf`,
    "/SERTIFIKA/ABC.pdf",
  ]) {
    assert.equal(certificatePdfRewrite(path), null, path);
  }
});

test("a serial in the wrong shape gets a 404 without core being asked, whatever it carries", async () => {
  let calls = 0;
  const counting = async () => {
    calls++;
    return new Response("%PDF", { headers: { "content-type": "application/pdf" } });
  };
  for (const bad of [...HOSTILE_SEGMENTS, "0123456789ABCDEF/../x", "0123456789abcdeg"]) {
    assert.equal(SERIAL_PATTERN.test(bad), false, bad);
    const response = await fetchCertificatePdf(bad, CORE, { fetchImpl: counting });
    assert.equal(response.status, 404, bad);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  }
  assert.equal(calls, 0);
});

// --- The visitor's address ------------------------------------------------------------------

test("a forwarded address that is not one plain IP is not passed on to core", () => {
  for (const value of [
    "203.0.113.7\r\nX-Injected: 1",
    "[2001:db8::1]",
    "203.0.113.7:443",
    "localhost",
    "203.0.113.7 198.51.100.1",
  ]) {
    assert.equal(visitorAddress(value, null), null, JSON.stringify(value));
  }
  // A visitor's own X-Forwarded-For comes first; Traefik appends the real one last.
  assert.equal(visitorAddress("127.0.0.1, 10.0.0.1, 203.0.113.7", null), "203.0.113.7");
});

// --- The site's own answers -------------------------------------------------------------------

test("every page that holds a secret in its address is out of search results and sends no Referer", () => {
  const config = read("next.config.ts");
  for (const source of ["/kapi/:path*", "/bilet/:path*", "/sertifika/:path*", "/ekran/:path*"]) {
    const escaped = source.replace(/[/*:]/g, (c) => `\\${c}`);
    const rule = config.match(new RegExp(`source:\\s*"${escaped}",\\s*headers:\\s*\\[([^\\]]*)\\]`));
    assert.ok(rule, `a headers() rule for ${source}`);
    assert.match(rule[1], /\{ key: "Referrer-Policy", value: "no-referrer" \}/, source);
    assert.match(rule[1], /\{ key: "X-Robots-Tag", value: "noindex, nofollow" \}/, source);
  }
});

test("the pages' own routes are never cached, indexed or referred", () => {
  for (const route of ["src/app/bilet/[key]/iptal/route.ts", "src/app/bilet/[key]/girisler/route.ts", "src/app/ekran/simdi/route.ts"]) {
    const source = read(route);
    assert.match(source, /"Cache-Control": "no-store"/, route);
    assert.match(source, /"X-Robots-Tag": "noindex, nofollow"/, route);
    assert.match(source, /"Referrer-Policy": "no-referrer"/, route);
    assert.match(source, /export const dynamic = "force-dynamic"/, route);
  }
});

test("an SVG the image optimizer hands on cannot run script", () => {
  const config = read("next.config.ts");
  assert.match(config, /dangerouslyAllowSVG: true/);
  const csp = config.match(/contentSecurityPolicy:\s*"([^"]*)"/);
  assert.ok(csp, "images.contentSecurityPolicy is set beside dangerouslyAllowSVG");
  assert.match(csp[1], /script-src 'none'/);
  assert.match(csp[1], /(^|;\s*)sandbox;?/);
  assert.match(csp[1], /default-src 'self'/);
});

test("the image optimizer loads only from the club's media hosts", () => {
  const config = read("next.config.ts");
  const hosts = [...config.matchAll(/hostname: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hosts.sort(), ["cdn.yildizskylab.com", "sandbox-cdn.yildizskylab.com"]);
  // https only, and no query: each distinct address is resized and cached anew.
  const patterns = [...config.matchAll(/\{ protocol: "https", hostname: "([^"]+)", search: "" \}/g)];
  assert.equal(patterns.length, hosts.length);
  assert.match(config, /localPatterns: \[\{ pathname: "\/img\/\*\*", search: "" \}\]/);
});

test("no answer names the framework (X-Powered-By)", () => {
  assert.match(read("next.config.ts"), /poweredByHeader:\s*false/);
});

test("the middleware overwrites any x-pathname a visitor sends", () => {
  const source = read("src/middleware.ts");
  assert.match(source, /headers\.set\("x-pathname", req\.nextUrl\.pathname\)/);
  assert.doesNotMatch(source, /headers\.get\("x-pathname"\)/);
});

test("the CMS image bridge forwards only the editor's token and the upload to core", () => {
  const bridge = read("src/app/api/cms-media/route.ts");
  assert.deepEqual([...bridge.matchAll(/headers\.get\("([^"]+)"\)/g)].map(([, name]) => name), ["authorization"]);
  assert.doesNotMatch(bridge, /request\.headers(?!\.get\()/);
  const upload = read("src/lib/core-media.ts");
  assert.match(upload, /headers: authorization \? \{ authorization \} : \{\},/);
  assert.doesNotMatch(bridge + upload, /cookie/i);
});
