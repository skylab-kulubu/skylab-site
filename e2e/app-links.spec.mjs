// The files that tie the site to the club's mobile app, as the built site serves
// them: the phones fetch them without following a redirect and expect JSON
// (src/lib/app-links.ts).

import { expect, test } from "@playwright/test";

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
