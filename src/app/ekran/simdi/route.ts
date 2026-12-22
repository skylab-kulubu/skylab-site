import { DISPLAY_KEY_HEADER } from "@/lib/attendance-display";
import { findDisplay } from "@/lib/attendance-display-core";
import { visitorAddress } from "@/lib/ticket-page";

// What the attendance display shows now, asked by the page (/ekran/[key]) every
// few seconds. The key comes in a header, not in the address, so these requests
// leave it out of access logs.
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

export async function GET(request: Request) {
  const visitor = visitorAddress(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const answer = await findDisplay(request.headers.get(DISPLAY_KEY_HEADER) ?? "", process.env.CORE_API_ORIGIN, {
    visitor,
    coreInternalUrl: process.env.CORE_INTERNAL_URL,
  });
  switch (answer.kind) {
    case "now":
      return Response.json(answer.now, { headers: HEADERS });
    case "unknown":
      return Response.json({ code: "not_found" }, { status: 404, headers: HEADERS });
    case "limited":
      return new Response(null, {
        status: 429,
        headers: { ...HEADERS, "Retry-After": String(Math.ceil(answer.retryMs / 1000)) },
      });
    case "failed":
      return new Response(null, { status: 503, headers: HEADERS });
  }
}
