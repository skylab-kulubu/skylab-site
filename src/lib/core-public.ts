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

export type Roster = { team: string; count: number; members: PublicPerson[] };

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
    count: Number.isFinite(roster.count) ? roster.count : roster.members.length,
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
  const person = people.find((row) => sameName(cardName, row.name));
  return { full: Boolean(person?.full), listed: Boolean(person) };
}

// The rosters are read at most once a minute per team (core's public team routes share a
// budget of 120 requests a minute per client address, and the site's server is one address).
const ROSTER_TTL_MS = 60_000;
const rosterCache = new Map<string, { at: number; value: Roster | null }>();

async function getJson<T>(url: string): Promise<{ status: number; body: T | null }> {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return { status: response.status, body: null };
  return { status: response.status, body: (await response.json()) as T };
}

/** A team's public roster: its members, or its leaders where only those are listed; null otherwise. */
export async function readRoster(origin: string, team: string): Promise<Roster | null> {
  const key = `${origin}|${team}`;
  const kept = rosterCache.get(key);
  if (kept && Date.now() - kept.at < ROSTER_TTL_MS) return kept.value;
  let value: Roster | null = null;
  try {
    const base = `${origin}/v1/teams/${encodeURIComponent(team)}`;
    let read = await getJson<Roster>(`${base}/members`);
    if (read.status === 404) read = await getJson<Roster>(`${base}/leaders`);
    if (read.body && Array.isArray(read.body.members)) value = read.body;
  } catch {
    value = null;
  }
  rosterCache.set(key, { at: Date.now(), value });
  return value;
}

const pastCache = new Map<string, { at: number; value: PastEvent[] }>();

/** The newest ended Events (published and cancelled), as anyone may see them. */
export async function readPastEvents(origin: string, limit = 6): Promise<PastEvent[]> {
  const key = `${origin}|${limit}`;
  const kept = pastCache.get(key);
  if (kept && Date.now() - kept.at < ROSTER_TTL_MS) return kept.value;
  let value: PastEvent[] = [];
  try {
    const read = await getJson<{ items?: PastEvent[] }>(
      `${origin}/v1/events?period=past&limit=${limit}`,
    );
    value = Array.isArray(read.body?.items)
      ? read.body!.items.map((event) => ({
          id: event.id,
          name: event.name,
          startDate: event.startDate,
          endDate: event.endDate,
          location: event.location,
          organizerName: event.organizerName,
          status: event.status,
          cancelReason: event.cancelReason,
        }))
      : [];
  } catch {
    value = [];
  }
  pastCache.set(key, { at: Date.now(), value });
  return value;
}
