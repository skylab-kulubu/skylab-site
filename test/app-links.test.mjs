import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  ANDROID_PACKAGE,
  ANDROID_SIGNING_FINGERPRINTS,
  APPLE_APP_ID,
  androidFingerprints,
  appleAppSiteAssociation,
  assetLinks,
} from "../src/lib/app-links.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const FP_A = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0").toUpperCase()).join(":");
const FP_B = Array.from({ length: 32 }, () => "AB").join(":");

test("iOS opens only the door, ticket and certificate addresses in the app", () => {
  const aasa = appleAppSiteAssociation();
  assert.equal(APPLE_APP_ID, "4XC9R339XQ.com.yildizskylab.skyapp");
  assert.equal(aasa.applinks.details.length, 1);
  const [detail] = aasa.applinks.details;
  assert.deepEqual(detail.appIDs, [APPLE_APP_ID]);
  assert.deepEqual(
    detail.components.filter((c) => !c.exclude).map((c) => c["/"]),
    ["/kapi/*", "/bilet/*", "/sertifika/*"],
  );
  // iOS takes the first match: the PDF's exclusion comes before /sertifika/*.
  assert.deepEqual(detail.components[0], {
    "/": "/sertifika/*.pdf",
    exclude: true,
    comment: "The certificate's PDF opens in the browser.",
  });
  assert.ok(!detail.components.some((c) => c["/"] === "*" || c["/"] === "/*"), "the rest of the site stays in the browser");
});

test("iOS lets the app use the site's passkeys", () => {
  assert.deepEqual(appleAppSiteAssociation().webcredentials, { apps: [APPLE_APP_ID] });
});

test("Android's file waits for the signing fingerprints", () => {
  assert.equal(assetLinks({ upload: "", playAppSigning: "" }), null);
});

test("the fingerprints in the source are empty or well formed", () => {
  // A typo in a pasted fingerprint fails here, not on a phone.
  assert.doesNotThrow(() => androidFingerprints(ANDROID_SIGNING_FINGERPRINTS));
  assert.deepEqual(Object.keys(ANDROID_SIGNING_FINGERPRINTS).sort(), ["playAppSigning", "upload"]);
});

test("Android's file carries both fingerprints, app links and passkeys", () => {
  assert.deepEqual(assetLinks({ upload: FP_A, playAppSigning: FP_B }), [
    {
      relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [FP_A, FP_B] },
    },
  ]);
  assert.equal(ANDROID_PACKAGE, "com.yildizskylab.app");
});

test("a malformed fingerprint is refused", () => {
  assert.throws(() => assetLinks({ upload: FP_A.toLowerCase(), playAppSigning: "" }));
  assert.throws(() => assetLinks({ upload: "AB:CD", playAppSigning: "" }));
  assert.throws(() => assetLinks({ upload: FP_A.replaceAll(":", ""), playAppSigning: "" }));
});

test("the routes answer JSON from the lib, never a redirect", () => {
  const ios = read("src/app/.well-known/apple-app-site-association/route.ts");
  assert.match(ios, /Response\.json\(appleAppSiteAssociation\(\)/);
  const android = read("src/app/.well-known/assetlinks.json/route.ts");
  assert.match(android, /Response\.json\(statements/);
  assert.match(android, /status: 404/);
  for (const route of [ios, android]) assert.doesNotMatch(route, /redirect/i);
});
