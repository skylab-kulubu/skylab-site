import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { certificateLookupUrl, findCertificate } from "../src/lib/certificate-lookup.ts";

test("the lookup goes to the core the image was built for", () => {
  assert.equal(
    certificateLookupUrl("https://sandbox-api.yildizskylab.com", "0123456789abcdef"),
    "https://sandbox-api.yildizskylab.com/v1/public/certificates/0123456789ABCDEF",
  );
  assert.equal(
    certificateLookupUrl("https://api.yildizskylab.com/v1/", "0123456789ABCDEF"),
    "https://api.yildizskylab.com/v1/public/certificates/0123456789ABCDEF",
  );
});

test("an image built without API_BASE_URL looks certificates up on production core", () => {
  for (const origin of [undefined, ""]) {
    assert.equal(
      certificateLookupUrl(origin, "0123456789abcdef0123456789abcdef"),
      "https://api.yildizskylab.com/v1/public/certificates/0123456789ABCDEF0123456789ABCDEF",
    );
  }
});

const CORE = "https://api.yildizskylab.com";
const SERIAL = "0123456789ABCDEF0123456789ABCDEF";

test("core is asked over the internal network with the visitor's address, for 5 seconds at most", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, cache: init.cache, forwardedFor: new Headers(init.headers).get("x-forwarded-for") });
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ serial: SERIAL });
  };
  const coreInternalUrl = "http://sky-lab-production-core-8qn0in:8080";
  assert.equal((await findCertificate(SERIAL, CORE, { fetchImpl, visitor: "203.0.113.7", coreInternalUrl })).kind, "found");
  await findCertificate(SERIAL, CORE, { fetchImpl });
  assert.deepEqual(seen, [
    { url: `${coreInternalUrl}/v1/public/certificates/${SERIAL}`, cache: "no-store", forwardedFor: "203.0.113.7" },
    { url: `${CORE}/v1/public/certificates/${SERIAL}`, cache: "no-store", forwardedFor: null },
  ]);
});

test("each answer of core has its outcome; a serial of the wrong shape is not asked for", async () => {
  const answering = (status) => async () => new Response("{}", { status });
  assert.deepEqual(await findCertificate(SERIAL, CORE, { fetchImpl: answering(404) }), { kind: "not-found" });
  for (const status of [429, 500, 503]) {
    assert.deepEqual(await findCertificate(SERIAL, CORE, { fetchImpl: answering(status) }), { kind: "unavailable" });
  }
  const silent = async () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  };
  assert.deepEqual(await findCertificate(SERIAL, CORE, { fetchImpl: silent }), { kind: "unavailable" });
  assert.deepEqual(await findCertificate("../tickets", CORE, { fetchImpl: () => assert.fail("asked") }), { kind: "not-found" });
});

test("the verification page takes the visitor's address as the ticket page does", () => {
  const page = readFileSync(new URL("../src/app/sertifika/[serial]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /visitorAddress\(request\.get\("x-forwarded-for"\), request\.get\("x-real-ip"\)\)/);
  assert.match(page, /coreInternalUrl: process\.env\.CORE_INTERNAL_URL/);
});

// next.config.ts imports next/constants, which Node's ESM loader cannot resolve
// outside Next, so the rule is read from the file.
test("/sertifika answers with no Referer and out of search results", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const rule = config.match(/source:\s*"\/sertifika\/:path\*",\s*headers:\s*\[([^\]]*)\]/);
  assert.ok(rule, "a headers() rule for /sertifika/:path*");
  assert.match(rule[1], /\{ key: "Referrer-Policy", value: "no-referrer" \}/);
  assert.match(rule[1], /\{ key: "X-Robots-Tag", value: "noindex, nofollow" \}/);
});
