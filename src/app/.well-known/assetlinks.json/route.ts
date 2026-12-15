import { APP_LINK_HEADERS, assetLinks } from "@/lib/app-links";

// Android reads this file to open the site's addresses in the club's app and to
// let the app use this site's passkeys (src/lib/app-links.ts). 404 until the
// app's signing fingerprints are filled in.
export const dynamic = "force-dynamic";

export function GET() {
  const statements = assetLinks();
  if (!statements) return new Response(null, { status: 404, headers: APP_LINK_HEADERS });
  return Response.json(statements, { headers: APP_LINK_HEADERS });
}
