// What the home page reads from core without a sign-in (core-backend
// docs/team-page-consent.md, docs/public-events.md):
//
// - the Ar-Ge teams' public rosters, GET /v1/teams/{team}/members (leaders
//   flagged) or, for a team that lists only its leaders, /leaders. A member
//   who objects to the team pages is not in them, so not on the site either.
//   (The Board cards are the CMS's and are not read from core.)
// - the Events that have ended, GET /v1/events?period=past;
// - the calendar feed's address, /v1/public/events.ics.
//
// Core's origin is CORE_API_ORIGIN (next.config.ts, from API_BASE_URL at
// build time), production core when the image was built without it.
const PRODUCTION_CORE = "https://api.yildizskylab.com";

export function coreOrigin(configured: string | undefined): string {
  try {
    return new URL(configured || PRODUCTION_CORE).origin;
  } catch {
    return PRODUCTION_CORE;
  }
}

/** The feed to subscribe to: webcal:// opens the reader's calendar app. */
export function calendarUrls(origin: string): { subscribe: string; file: string } {
  const file = `${origin}/v1/public/events.ics`;
  return { subscribe: file.replace(/^https?:\/\//, "webcal://"), file };
}

export type PublicPerson = {
  firstName: string;
  lastName: string;
  profilePictureUrl?: string;
  linkedin?: string;
  university?: string;
  faculty?: string;
  department?: string;
  leader?: boolean;
};

export type Roster = {
  team: string;
  count: number;
  members: PublicPerson[];
  /** Read from /leaders: the team lists its leaders alone, `count` is theirs, not the members'. */
  leadersOnly?: boolean;
};

/** A team's leaders and how many members core lists: what the Teams section shows. */
export type TeamPeople = {
  count: number | null;
  leaders: Array<{ name: string; picture: string; linkedin: string }>;
};

export type PastEvent = {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  organizerName?: string;
  status?: string;
  cancelReason?: string;
};

export const fullName = (person: Pick<PublicPerson, "firstName" | "lastName">) =>
  `${person.firstName ?? ""} ${person.lastName ?? ""}`.replace(/\s+/g, " ").trim();

export function teamPeople(roster: Roster | null): TeamPeople {
  if (!roster) return { count: null, leaders: [] };
  return {
    count: roster.leadersOnly
      ? null
      : Number.isFinite(roster.count)
        ? roster.count
        : roster.members.length,
    leaders: roster.members
      .filter((person) => person.leader)
      .map((person) => ({
        name: fullName(person),
        picture: person.profilePictureUrl ?? "",
        linkedin: person.linkedin ?? "",
      }))
      .filter((person) => person.name),
  };
}

// The rosters are read at most once a minute per team (core's public team routes share a
// budget of 120 requests a minute per client address, and the site's server is one address).
const ROSTER_TTL_MS = 60_000;
// The read itself is kept, so requests that arrive together while it runs share it
const rosterCache = new Map<string, { at: number; value: Promise<Roster | null> }>();

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return { status: response.status, body: null };
  return { status: response.status, body: (await response.json()) as T };
}

/** A team's public roster: its members, or its leaders where only those are listed; null otherwise. */
export function readRoster(origin: string, team: string): Promise<Roster | null> {
  const key = `${origin}|${team}`;
  const kept = rosterCache.get(key);
  if (kept && Date.now() - kept.at < ROSTER_TTL_MS) return kept.value;
  const value = (async () => {
    try {
      const base = `${origin}/v1/teams/${encodeURIComponent(team)}`;
      const members = await getJson<Roster>(`${base}/members`);
      if (members.status !== 404) {
        return members.body && Array.isArray(members.body.members) ? members.body : null;
      }
      const leaders = await getJson<Roster>(`${base}/leaders`);
      return leaders.body && Array.isArray(leaders.body.members)
        ? { ...leaders.body, leadersOnly: true }
        : null;
    } catch {
      return null;
    }
  })();
  rosterCache.set(key, { at: Date.now(), value });
  return value;
}

const pastCache = new Map<string, { at: number; value: Promise<PastEvent[] | null> }>();

/** The newest ended Events (published and cancelled), as anyone may see them; null when core could not tell. */
export function readPastEvents(origin: string, limit = 6): Promise<PastEvent[] | null> {
  const key = `${origin}|${limit}`;
  const kept = pastCache.get(key);
  if (kept && Date.now() - kept.at < ROSTER_TTL_MS) return kept.value;
  const value = (async () => {
    try {
      const read = await getJson<{ items?: PastEvent[] }>(
        `${origin}/v1/events?period=past&limit=${limit}`,
      );
      if (!Array.isArray(read.body?.items)) return null;
      return read.body!.items.map((event) => ({
        id: event.id,
        name: event.name,
        startDate: event.startDate,
        endDate: event.endDate,
        location: event.location,
        organizerName: event.organizerName,
        status: event.status,
        cancelReason: event.cancelReason,
      }));
    } catch {
      return null;
    }
  })();
  pastCache.set(key, { at: Date.now(), value });
  return value;
}
