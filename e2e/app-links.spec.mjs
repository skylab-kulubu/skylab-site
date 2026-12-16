// The files that tie the site to the club's mobile app, as the built site serves
// them: the phones fetch them without following a redirect and expect JSON
// (src/lib/app-links.ts).

import { expect, test } from "@playwright/test";
import { fixtures } from "./fixtures.mjs";

const APPLE_APP_ID = "4XC9R339XQ.com.yildizskylab.skyapp";

test("iOS's file is JSON on its own address, with the app's paths and passkeys", async ({ request }) => {
  const response = await request.get("/.well-known/apple-app-site-association", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^application\/json\b/);
  expect(response.headers()["x-powered-by"]).toBeUndefined();
  const body = await response.json();
  const [detail] = body.applinks.details;
  expect(detail.appIDs).toEqual([APPLE_APP_ID]);
  expect(detail.components.filter((c) => !c.exclude).map((c) => c["/"])).toEqual([
    "/kapi/*",
    "/bilet/*",
    "/sertifika/*",
  ]);
  expect(body.webcredentials.apps).toEqual([APPLE_APP_ID]);
});

test("Android's file is JSON when it has fingerprints and 404 before", async ({ request }) => {
  const response = await request.get("/.well-known/assetlinks.json", { maxRedirects: 0 });
  expect([200, 404]).toContain(response.status());
  if (response.status() === 404) return;
  expect(response.headers()["content-type"]).toMatch(/^application\/json\b/);
  const [statement] = await response.json();
  expect(statement.target.package_name).toBe("com.yildizskylab.app");
  expect(statement.relation).toContain("delegate_permission/common.get_login_creds");
});

// Safari reads the banner's tag from the page's own HTML, so it must be in the <head>
// the server sends, not added later by a script.
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

for (const path of [
  "/",
  "/sertifika",
  `/sertifika/${fixtures.certificate.valid}`,
  `/bilet/${fixtures.ticket.later}`,
  `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`,
]) {
  test(`Safari's app banner is in the head of ${path.split("?")[0]}, without the query`, async ({ request, baseURL }) => {
    const response = await request.get(path, { headers: { "User-Agent": IPHONE } });
    expect(response.status()).toBe(200);
    const html = await response.text();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head.match(/<meta name="apple-itunes-app"[^>]*>/g)).toEqual([
      `<meta name="apple-itunes-app" content="app-id=6814198138, app-argument=${baseURL}${path.split("?")[0]}"/>`,
    ]);
  });
}
