// The built site's answers: the headers that keep a ticket key, a door token or a
// certificate serial out of Referers, caches and search results, and nothing that
// names the framework. HSTS and nosniff on pages come from the edge (Traefik), not
// from the site, so they are not asked for here.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const CORE = `http://127.0.0.1:${process.env.E2E_CORE_PORT ?? 48711}`;

const PAGES = {
  home: "/",
  certificateLookup: "/sertifika",
  certificate: `/sertifika/${fixtures.certificate.valid}`,
  ticket: `/bilet/${fixtures.ticket.later}`,
  door: `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`,
  display: `/ekran/${fixtures.display}`,
  notFound: "/boyle-bir-sayfa-yok",
};

// Pages whose address is a secret: the door token, the ticket key, the serial, the display's key.
const SECRET_ADDRESSES = [PAGES.door, PAGES.ticket, PAGES.certificate, PAGES.display];

test("no answer names the framework", async ({ request }) => {
  for (const path of [...Object.values(PAGES), `/sertifika/${fixtures.certificate.valid}.pdf`, "/robots.txt"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["x-powered-by"], path).toBeUndefined();
  }
});

test("a page whose address is a secret sends no Referer and stays out of search results", async ({ request }) => {
  for (const path of SECRET_ADDRESSES) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const headers = response.headers();
    expect(headers["referrer-policy"], path).toBe("no-referrer");
    expect(headers["x-robots-tag"], path).toBe("noindex, nofollow");
  }
});

test("the certificate's PDF is served as a PDF only, never stored or sniffed", async ({ request }) => {
  const response = await request.get(`/sertifika/${fixtures.certificate.valid}.pdf`);
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-type"]).toBe("application/pdf");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["content-disposition"]).toBe(`inline; filename="SKYLAB-sertifika-${fixtures.certificate.valid}.pdf"`);

  const unknown = await request.get(`/sertifika/${fixtures.certificate.unknown}.pdf`);
  expect(unknown.status()).toBe(404);
  // Not letters and digits: not rewritten to the PDF route, so never a PDF.
  const malformed = await request.get("/sertifika/..%2F..%2Fetc.pdf");
  expect(malformed.headers()["content-type"] ?? "").not.toContain("application/pdf");
});

test("the ticket's own routes are never stored and answer nothing of the person", async ({ request }) => {
  const checkIns = await request.get(`/bilet/${fixtures.ticket.atDoor}/girisler`);
  expect(checkIns.status()).toBe(200);
  expect(checkIns.headers()["cache-control"]).toBe("no-store");
  expect(checkIns.headers()["referrer-policy"]).toBe("no-referrer");
  expect(await checkIns.json()).toEqual({ checkIns: [] });

  const malformed = await request.get("/bilet/kisa/girisler");
  expect(malformed.status()).toBe(404);
  expect(malformed.headers()["cache-control"]).toBe("no-store");
});

test("the door page takes its token out of the address bar and the browser history", async ({ page }) => {
  await page.goto(PAGES.door);
  await expect(page.getByRole("heading", { name: "Açılış oturumu" })).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.has("dq")).toBe(false);
  expect(new URL(page.url()).pathname).toBe(`/kapi/${fixtures.session}`);
});

test("a ticket's key never leaves in a Referer, not even to core", async ({ page, request }) => {
  const qr = page.waitForRequest((r) => r.url().endsWith("/qr.png"));
  await page.goto(`/bilet/${fixtures.ticket.atDoor}`);
  await expect(page.locator('img[alt="Bilet QR kodu"]').first()).toBeVisible();
  // Chromium reports a referrer it held back as "" here; the stand-in below sees the wire.
  expect((await qr).headers()["referer"] ?? "").toBe("");
  const seen = await (await request.get(`${CORE}/__e2e/requests`)).json();
  const leaks = seen.filter((entry) => entry.referer?.includes(fixtures.ticket.atDoor));
  expect(leaks).toEqual([]);
});

test("the sign-in page writes a hostile callbackUrl back only as data", async ({ request }) => {
  const callbackUrl = '"</script><script>window.__pwned=1</script>';
  const response = await request.get(`/api/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const html = await response.text();
  expect(html).not.toContain("<script>window.__pwned=1</script>");
});

// (The attendance display refuses frames already: attendance-display.spec.mjs.)
// Known gaps, kept visible here rather than left out. Neither is the site's code alone to
// decide: the sector audit (7 Dec, 02 A5 / 05 T10) proposes a shared frame/referrer base at
// the edge and a CSP in the app, a design decision for Kaan and Yusuf.
test.fixme("no other site may frame the pages (frame-ancestors or X-Frame-Options)", async ({ request }) => {
  for (const path of Object.values(PAGES)) {
    const headers = (await request.get(path)).headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(/frame-ancestors\s+('none'|'self')/.test(csp) || /^(DENY|SAMEORIGIN)$/i.test(headers["x-frame-options"] ?? ""), path).toBe(true);
  }
});

test.fixme("every page carries a Content-Security-Policy", async ({ request }) => {
  for (const path of Object.values(PAGES)) {
    expect((await request.get(path)).headers()["content-security-policy"], path).toBeTruthy();
  }
});
