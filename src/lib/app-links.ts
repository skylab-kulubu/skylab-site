// The files that tie this site to the club's mobile app (SkyApp), served under
// /.well-known/ (src/app/.well-known/*/route.ts):
//
//   apple-app-site-association  iOS: which addresses open in the app (Universal Links)
//                               and that the app may use this site's passkeys.
//   assetlinks.json             Android: the same for App Links and passkeys
//                               (Digital Asset Links).
//
// Only the door QR (/kapi/…), the ticket page (/bilet/…) and a certificate
// (/sertifika/…) open in the app; every other address of the site stays in the
// browser. The certificate's PDF stays in the browser too.
//
// The phones ask for these files without following a redirect and expect
// application/json: the routes answer 200 here, never a redirect.

// iOS: the Apple team that signs the App Store build, then the bundle id.
export const APPLE_APP_ID = "4XC9R339XQ.com.yildizskylab.skyapp";

// iOS: the app's number in the App Store, for Safari's banner.
export const APP_STORE_ID = "6814198138";

// Android: the app's package name.
export const ANDROID_PACKAGE = "com.yildizskylab.app";

// Android: the SHA-256 fingerprints of the certificates that sign the app, as
// "AB:CD:…" (32 pairs). Both are needed: the upload key the build is signed
// with, and Google Play's app signing key (Play Console → Test and release →
// App integrity). Until one is filled in, /.well-known/assetlinks.json
// answers 404 and no Android build is tied to this site.
export const ANDROID_SIGNING_FINGERPRINTS = {
  upload: "",
  playAppSigning: "",
} as const;

// The paths that open in the app, in the order iOS reads them (the first
// match decides).
export const APP_PATHS = ["/kapi/*", "/bilet/*", "/sertifika/*"] as const;

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function isFingerprint(value: string): boolean {
  return FINGERPRINT.test(value);
}

export function appleAppSiteAssociation() {
  return {
    applinks: {
      details: [
        {
          appIDs: [APPLE_APP_ID],
          components: [
            { "/": "/sertifika/*.pdf", exclude: true, comment: "The certificate's PDF opens in the browser." },
            ...APP_PATHS.map((path) => ({ "/": path })),
          ],
        },
      ],
    },
    webcredentials: { apps: [APPLE_APP_ID] },
  };
}

// The fingerprints that are filled in, or an error when one is malformed.
export function androidFingerprints(
  fingerprints: Record<string, string> = ANDROID_SIGNING_FINGERPRINTS,
): string[] {
  const filled = Object.values(fingerprints).filter((value) => value !== "");
  for (const value of filled) {
    if (!isFingerprint(value)) throw new Error(`not a SHA-256 fingerprint (AB:CD:… in capitals): ${value}`);
  }
  return filled;
}

// The Digital Asset Links statements, or null while no fingerprint is known.
export function assetLinks(fingerprints: Record<string, string> = ANDROID_SIGNING_FINGERPRINTS) {
  const sha256 = androidFingerprints(fingerprints);
  if (sha256.length === 0) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: sha256 },
    },
  ];
}

// The phones' verifiers fetch again now and then; an hour keeps a change quick
// to reach them.
export const APP_LINK_HEADERS = {
  "Cache-Control": "public, max-age=3600",
};

// Safari's Smart App Banner on iPhone, on every page (src/app/layout.tsx): the App
// Store number and the page's address, which the app gets when it is opened from the
// banner. The query is left out: the door page's carries a short-lived token that the
// page takes out of its address. Without the site's own address (NEXTAUTH_URL) only the number is given.
// The tag's fields are separated by commas, so a comma in the address is escaped.
export function smartAppBanner(siteUrl: string | undefined, pathname: string | null) {
  if (!siteUrl || !URL.canParse(siteUrl) || !pathname) return { appId: APP_STORE_ID };
  const address = `${new URL(siteUrl).origin}${pathname}`;
  return { appId: APP_STORE_ID, appArgument: address.replaceAll(",", "%2C") };
}
