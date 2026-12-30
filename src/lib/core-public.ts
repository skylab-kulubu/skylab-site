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
import { stillGood, type LastGood } from "./last-good.ts";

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
// After a failed read the answer before it stands in (LAST_GOOD_MS) and core is asked again
// this much later: a dozen reads every ten seconds stay within that budget.
const RETRY_MS = 10_000;

type Kept<T> = { until: number; value: Promise<T | null>; last?: LastGood<T | null> };

/**
 * read()'s answer, kept for a minute; the read itself is kept, so requests that arrive
 * together while it runs share it. A read that fails (it throws) is not kept: the answer
 * before it stands in, and with none it is null this once and the next request asks again.
 */
function keptMinute<T>(cache: Map<string, Kept<T>>, key: string, read: () => Promise<T | null>): Promise<T | null> {
  const kept = cache.get(key);
  if (kept && Date.now() < kept.until) return kept.value;
  const entry: Kept<T> = {
    until: Date.now() + ROSTER_TTL_MS,
    last: kept?.last,
    value: read().then(
      (value) => {
        entry.last = { at: Date.now(), value };
        return value;
      },
      () => {
        if (stillGood(entry.last)) {
          entry.until = Date.now() + RETRY_MS;
          return entry.last.value;
        }
        cache.delete(key);
        return null;
      },
    ),
  };
  cache.set(key, entry);
  return entry.value;
}

/** core's answer; null for a 404. Anything else that is not an answer (no reply, a 429, a 5xx) throws. */
async function getJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(3000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`core answered ${response.status}`);
  return (await response.json()) as T;
}

const rosterCache = new Map<string, Kept<Roster>>();

/** A team's public roster: its members, or its leaders where only those are listed; null otherwise. */
export function readRoster(origin: string, team: string): Promise<Roster | null> {
  return keptMinute(rosterCache, `${origin}|${team}`, async () => {
    const base = `${origin}/v1/teams/${encodeURIComponent(team)}`;
    const members = await getJson<Roster>(`${base}/members`);
    const roster = members ?? (await getJson<Roster>(`${base}/leaders`));
    if (!roster) return null;
    if (!Array.isArray(roster.members)) throw new Error("core answered without a list");
    return members ? roster : { ...roster, leadersOnly: true };
  });
}

const pastCache = new Map<string, Kept<PastEvent[]>>();

/** The newest ended Events (published and cancelled), as anyone may see them; null when core could not tell. */
export function readPastEvents(origin: string, limit = 6): Promise<PastEvent[] | null> {
  return keptMinute(pastCache, `${origin}|${limit}`, async () => {
    const read = await getJson<{ items?: PastEvent[] }>(`${origin}/v1/events?period=past&limit=${limit}`);
    if (!Array.isArray(read?.items)) throw new Error("core answered without a list");
    return read.items.map((event) => ({
      id: event.id,
      name: event.name,
      startDate: event.startDate,
      endDate: event.endDate,
      location: event.location,
      organizerName: event.organizerName,
      status: event.status,
      cancelReason: event.cancelReason,
    }));
  });
}
