import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  output: "standalone",
  // No X-Powered-By: Next.js on any answer (it tells a scanner what to try).
  poweredByHeader: false,
  // Core's API host for the CMS image bridge (src/app/api/cms-media). The
  // image build sets API_BASE_URL per environment; the running site has no
  // API_BASE_URL of its own, so the value is fixed at build time.
  env: { CORE_API_ORIGIN: process.env.API_BASE_URL ?? "" },
  reactCompiler: true,
  // Uploaded images are served by the club's CDN as the originals the editors dropped in
  // (several MB each), so the image optimizer resizes them to what the page shows.
  // SVG logos have no file extension on the CDN, so they pass through the optimizer unchanged.
  images: {
    // No query on either kind of address: each distinct one is resized and cached anew.
    remotePatterns: [
      { protocol: "https", hostname: "cdn.yildizskylab.com", search: "" },
      { protocol: "https", hostname: "sandbox-cdn.yildizskylab.com", search: "" },
    ],
    localPatterns: [{ pathname: "/img/**", search: "" }],
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    qualities: [50, 75],
    minimumCacheTTL: 60 * 60 * 24 * 7,
    // The widest copy is also every <img>'s plain `src`, the one crawlers ask for. No image
    // is shown wider than 800px on a desktop, so 1920 also covers 2x screens. Next.js's
    // default goes up to 3840, and one copy that wide could take the server's whole memory.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    // A larger original is refused (413) instead of read into memory.
    maximumResponseBody: 20_000_000,
  },
  // What resizing one image may cost the server. An image with more pixels (a 24 MP phone
  // photo still fits) is served as it is. One libvips thread per image, no operation cache.
  experimental: {
    imgOptMaxInputPixels: 25_000_000,
    imgOptConcurrency: 1,
    imgOptOperationCache: false,
  },
  async headers() {
    return [
      {
        // Not the ready copies (below): they are what the pages show, so image search may
        // list them, as it could the image optimizer's copies.
        source: "/img/:path((?!hazir/).*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        // Ready copies (scripts/ready-copies.mjs): a file's name changes with its content.
        source: "/img/hazir/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The door check-in page carries a short-lived door token in its address:
        // keep it out of search results and out of the Referer of anything it loads.
        source: "/kapi/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // The ticket page's address is its access key (ADR 0082): the link is the
        // right to read. Keep it out of search results, caches' indexes and the
        // Referer of the QR, the PDF and the map it links to.
        source: "/bilet/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // The attendance display's address is its key too, and the page shows a live
        // check-in QR: no other page may frame it. An OBS browser source opens it as a
        // page of its own, not in a frame.
        source: "/ekran/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      // A competition's and a series' table name people: public, but not for search results.
      ...["/yarisma/:path*", "/seri/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
      {
        // Anyone who knows the serial sees the holder's name and attendance (ADR 0040
        // addendum): keep the page out of search results and its address out of the Referer.
        source: "/sertifika/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  webpack: (config, { dev }) => {
    if (dev) {
      const orig = config.watchOptions?.ignored;
      let newIgnored;

      if (orig instanceof RegExp) {
        newIgnored = new RegExp(orig.source + "|cms-blocks\\.json");
      } else if (typeof orig === "string") {
        newIgnored = [orig, "**/cms-blocks.json"];
      } else if (Array.isArray(orig)) {
        newIgnored = [
          ...orig.filter((x) => typeof x === "string"),
          "**/cms-blocks.json",
        ];
      } else {
        newIgnored = "**/cms-blocks.json";
      }

      config.watchOptions = {
        ...config.watchOptions,
        ignored: newIgnored,
      };
    }
    return config;
  },
};

// Local development only (`next dev`). The club's edge does not let a page on
// http://localhost:3000 call its hosts cross-origin, so the CMS editor in the browser calls
// this dev server on its own origin and the server forwards /sandbox-api/* to the sandbox API,
// never to production. Locally CMS_URL=http://localhost:3000/sandbox-api/api (README).
// `next build` never adds this rewrite, so the image forwards nothing.
const sandboxApi = {
  source: "/sandbox-api/:path*",
  destination: "https://sandbox-api.yildizskylab.com/:path*",
};

export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig;
  const cms = process.env.CMS_URL ?? "";
  if (/^https:\/\/([\w-]+\.)*yildizskylab\.com(\/|$)/.test(cms)) {
    console.warn(
      `⚠ CMS_URL=${cms}: the editor's browser would call that host from http://localhost:3000, which the edge does not allow. Use http://localhost:3000/sandbox-api/api (README).`,
    );
  } else if (cms.startsWith("http://localhost") && !process.env.API_BASE_URL) {
    console.warn(
      "⚠ API_BASE_URL is not set: CMS image uploads would go to this dev server instead of core. Set API_BASE_URL=https://sandbox-api.yildizskylab.com (README).",
    );
  }
  return { ...nextConfig, rewrites: async () => [sandboxApi] };
}
