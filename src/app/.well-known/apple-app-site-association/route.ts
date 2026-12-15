import { APP_LINK_HEADERS, appleAppSiteAssociation } from "@/lib/app-links";

// iOS reads this file to open /kapi, /bilet and /sertifika addresses in the
// club's app and to let the app use this site's passkeys (src/lib/app-links.ts).
// The file has no extension, so a route answers it: its type is application/json.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(appleAppSiteAssociation(), { headers: APP_LINK_HEADERS });
}
