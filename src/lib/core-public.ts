// What the home page reads from core without a sign-in (core-backend
// docs/team-page-consent.md, docs/public-events.md):
//
// - the teams' public rosters, GET /v1/teams/{team}/members (leaders flagged)
//   or, for a team that lists only its leaders, /leaders. A member who
//   objects to the team pages is not in them; a Board (YK) member who
//   objects is on the Board's roster by name alone. The site shows people
//   only as core lists them, so an objection reaches the site too.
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

/** The Board's people as the cards need them; `full`: core shows more than the name. */
export type BoardPerson = { name: string; full: boolean };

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

/** One spelling for a name: Turkish lower case, no accents, single spaces. */
export function nameKey(name: string): string {
  return (name ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Whether a card's name is this person: the whole name, or its first and last word. */
export function sameName(cardName: string, person: string): boolean {
  const a = nameKey(cardName);
  const b = nameKey(person);
  if (!a || !b) return false;
  if (a === b) return true;
  const aw = a.split(" ");
  const bw = b.split(" ");
  return aw[0] === bw[0] && aw[aw.length - 1] === bw[bw.length - 1];
}

/** More than a name: the person does not object (a Board member who does is name only). */
export function showsInFull(person: PublicPerson): boolean {
  return Boolean(
    person.profilePictureUrl ||
      person.linkedin ||
      person.university ||
      person.faculty ||
      person.department,
  );
}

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

export function boardPeople(roster: Roster | null): BoardPerson[] | null {
  if (!roster) return null;
  return roster.members
    .map((person) => ({ name: fullName(person), full: showsInFull(person) }))
    .filter((person) => person.name);
}

/**
 * How a Board card (the CMS's name, duty, photo and links) may show: the photo and the links
 * only for a person core lists in full. Without core's roster, or for a name core does not
 * list in full, the card keeps its name and duty only; nothing is shown that core would hide.
 */
export function boardCardView(
  cardName: string,
  people: BoardPerson[] | null,
): { full: boolean; listed: boolean } {
  if (!people) return { full: false, listed: false };
  // The whole name first; failing that every name it could be, and in full only if all of
  // them are (two people sharing a first and last word must not lend one's photo to the other)
  const exact = people.filter((row) => nameKey(row.name) === nameKey(cardName));
  const matches = exact.length ? exact : people.filter((row) => sameName(cardName, row.name));
  return { full: matches.length > 0 && matches.every((row) => row.full), listed: matches.length > 0 };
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
