import { createHash } from "node:crypto";
import { READ_AT_HEADER, type CompetitionTable } from "@/lib/competitions";
import { competitions } from "@/lib/competitions-core";
import { visitorAddress } from "@/lib/ticket-page";

// The table as it is now, asked by an open /yarisma/[slug] every ten seconds or so. Answered
// from this process's copy (competitions-core.ts), so a hall that watches costs core one read.
export const dynamic = "force-dynamic";

const HEADERS = { "X-Robots-Tag": "noindex, nofollow" };

// Written once per copy, however many ask for it.
const written = new WeakMap<CompetitionTable, { body: string; etag: string }>();

function writtenOnce(table: CompetitionTable) {
  let answer = written.get(table);
  if (!answer) {
    const body = JSON.stringify(table);
    answer = { body, etag: `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"` };
    written.set(table, answer);
  }
  return answer;
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const answer = await competitions.table(slug, {
    coreApiOrigin: process.env.CORE_API_ORIGIN,
    coreInternalUrl: process.env.CORE_INTERNAL_URL,
    visitor: visitorAddress(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip")),
  });
  if (answer.kind === "not-found") {
    return Response.json({ code: "not_found" }, { status: 404, headers: { ...HEADERS, "Cache-Control": "no-store" } });
  }
  if (answer.kind === "unavailable") {
    return new Response(null, { status: 503, headers: { ...HEADERS, "Cache-Control": "no-store" } });
  }
  const { body, etag } = writtenOnce(answer.value);
  // no-cache: the browser keeps it and asks each time whether it still holds, so an unchanged
  // table is a 304 without a body.
  const headers = { ...HEADERS, "Cache-Control": "no-cache", ETag: etag, [READ_AT_HEADER]: String(answer.readAt) };
  const known = request.headers.get("if-none-match")?.split(",").some((tag) => tag.trim() === etag);
  if (known) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}
