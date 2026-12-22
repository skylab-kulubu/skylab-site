import type { Metadata } from "next";
import GuestCheckIn from "@/components/door/GuestCheckIn";
import { doorTokenFrom, isSessionId } from "@/lib/door-check-in";

// The door QR opens this page with a fresh token each time: never cache it.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Oturum yoklaması | SKY LAB",
  description: "Ekrandaki QR kodla SKY LAB etkinliğinde yoklamaya katılın.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// CORE_API_ORIGIN is API_BASE_URL, written into the build by next.config.ts.
const coreApi = (process.env.CORE_API_ORIGIN ?? "").replace(/\/+$/, "");

type SessionLookup =
  | { kind: "found"; title: string | null; eventId: string | null }
  | { kind: "missing" }
  | { kind: "unknown" };

// The Session names its day and the day its Event: GET /v1/event-days/{id}, public
// too. It only picks the ticket saved on the guest's device (door-ticket-memory.ts);
// without it the page asks for the e-mail.
async function findEventId(eventDayId: unknown): Promise<string | null> {
  if (typeof eventDayId !== "string" || !isSessionId(eventDayId)) return null;
  try {
    const response = await fetch(`${coreApi}/v1/event-days/${eventDayId}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return null;
    const day = (await response.json()) as { eventId?: unknown };
    return typeof day.eventId === "string" ? day.eventId : null;
  } catch {
    return null;
  }
}

// The Session's title, shown so the guest sees they are at the right door.
// Core's GET /v1/sessions/{id} is public. A 404 means the QR names no Session
// (core would refuse the check-in too); any other failure leaves the form up.
async function findSession(sessionId: string): Promise<SessionLookup> {
  if (!coreApi) return { kind: "unknown" };
  try {
    const response = await fetch(`${coreApi}/v1/sessions/${sessionId}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (response.status === 404) return { kind: "missing" };
    if (!response.ok) return { kind: "unknown" };
    const session = (await response.json()) as { title?: unknown; eventDayId?: unknown };
    const title = typeof session.title === "string" ? session.title.trim() : "";
    return { kind: "found", title: title || null, eventId: await findEventId(session.eventDayId) };
  } catch {
    return { kind: "unknown" };
  }
}

export default async function DoorCheckInPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ dq?: string | string[] }>;
}) {
  const { sessionId } = await params;
  const { dq } = await searchParams;
  const validSession = isSessionId(sessionId);
  const doorToken = validSession ? doorTokenFrom(dq) : null;
  const session = validSession && doorToken ? await findSession(sessionId) : null;
  const title = session?.kind === "found" ? session.title : null;
  const eventId = session?.kind === "found" ? session.eventId : null;
  const missing = session?.kind === "missing";

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-10 pb-12 sm:justify-center sm:pt-6">
      {title ? (
        <p className="mb-2 text-2xs font-medium tracking-label text-subtle-foreground uppercase">Oturum yoklaması</p>
      ) : null}
      <h1 className="text-2xl leading-tight font-semibold text-balance text-foreground-strong">
        {title ?? "Oturum yoklaması"}
      </h1>
      <GuestCheckIn sessionId={sessionId} eventId={eventId} doorToken={doorToken} sessionMissing={missing} />
    </div>
  );
}
