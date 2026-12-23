// A Competition's table (/yarisma/[slug]) and a Series' (/seri/[slug]), as core shows them to
// anyone (core-backend docs/public-competitions.md): what is read of core's answers and the
// words on the pages. The reads themselves are in competitions-core.ts.
//
// Only the fields below are taken from core's answers; names are shown as core writes them
// ("Silinmiş kullanıcı" and "Gizli yarışmacı" included).
//
// No node: imports here: the browser runs this file too.

// Core's own rule for a slug (Competition, Series and a Series' period).
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSlug(value: string): boolean {
  return value.length <= 100 && SLUG.test(value);
}

const STATES = ["live", "frozen", "ended", "published"] as const;
export type TableState = (typeof STATES)[number];

export type TableRow = {
  rank: number;
  name: string;
  // Who is in the team; empty for a person.
  members: string[];
  score: number;
  awards: string[];
  // Only in a Competition scored by questions, else null and empty.
  solved: number | null;
  solvedKeys: string[];
  // "135 dk"; "" when the rules have no penalty time.
  penalty: string;
};

export type CompetitionTable = {
  name: string;
  eventName: string;
  startsAt: string | null;
  organizer: string;
  state: TableState;
  freezeAt: string | null;
  publishedAt: string | null;
  version: number;
  rows: TableRow[];
};

export type SeriesPeriod = { slug: string; name: string; startsOn: string; endsOn: string };

export type Series = {
  name: string;
  organizer: string;
  periods: SeriesPeriod[];
  seasons: { id: string; name: string }[];
  currentPeriod: string | null;
};

export type SeriesRow = { rank: number; name: string; total: number; rounds: number };
export type SeriesRound = { slug: string; name: string; startsAt: string | null };

type Raw = Record<string, unknown>;

// An answer that is not of the shape core promises is not shown in part: the readers below
// throw, and the page says it cannot be read.
function object(value: unknown): Raw {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("not an object");
  return value as Raw;
}
function list<T>(value: unknown, item: (value: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new TypeError("not a list");
  return value.map(item);
}
function text(value: unknown): string {
  if (typeof value !== "string") throw new TypeError("not a text");
  return value;
}
function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError("not a number");
  return value;
}
function moment(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}
const optional = <T>(value: unknown, read: (value: unknown) => T, none: T): T => (value == null ? none : read(value));

function penaltyText(row: Raw): string {
  if (row.penaltyTime != null) return `${number(row.penaltyTime)} dk`;
  if (row.penaltySeconds == null) return "";
  const seconds = number(row.penaltySeconds);
  return `${Math.floor(seconds / 60)} dk ${seconds % 60} sn`;
}

function tableRow(value: unknown): TableRow {
  const row = object(value);
  return {
    rank: number(row.rank),
    name: text(row.displayName),
    members: optional(row.members, (v) => list(v, text), []),
    score: number(row.score),
    awards: optional(row.awards, (v) => list(v, text), []),
    solved: optional<number | null>(row.solved, number, null),
    solvedKeys: optional(row.items, (v) => list(v, object), [])
      .filter((item) => item.solved === true)
      .map((item) => text(item.key)),
    penalty: penaltyText(row),
  };
}

export function parseTable(body: unknown): CompetitionTable {
  const raw = object(body);
  const event = object(raw.event);
  const state = STATES.find((known) => known === raw.state);
  if (!state) throw new TypeError("not a known state");
  return {
    name: text(raw.name),
    eventName: text(event.name),
    startsAt: moment(event.startsAt),
    organizer: text(object(raw.ownerTeam).displayName),
    state,
    freezeAt: moment(raw.freezeAt),
    publishedAt: moment(raw.publishedAt),
    version: optional(raw.version, number, 0),
    rows: list(raw.rows, tableRow),
  };
}

function period(value: unknown): SeriesPeriod {
  const raw = object(value);
  return { slug: text(raw.slug), name: text(raw.name), startsOn: text(raw.startsOn), endsOn: text(raw.endsOn) };
}

export function parseSeries(body: unknown): Series {
  const raw = object(body);
  return {
    name: text(raw.name),
    organizer: text(object(raw.ownerTeam).displayName),
    periods: list(raw.periods, period),
    seasons: list(raw.seasons, (value) => {
      const season = object(value);
      return { id: text(season.id), name: text(season.name) };
    }),
    currentPeriod: optional<string | null>(raw.currentPeriod, text, null),
  };
}

export function parseSeriesRows(body: unknown): SeriesRow[] {
  return list(object(body).rows, (value) => {
    const row = object(value);
    return { rank: number(row.rank), name: text(row.displayName), total: number(row.total), rounds: number(row.rounds) };
  });
}

export function parseSeriesRounds(body: unknown): SeriesRound[] {
  return list(object(body).items, (value) => {
    const round = object(value);
    return { slug: text(round.slug), name: text(round.name), startsAt: moment(object(round.event).startsAt) };
  });
}

// Which table of the Series the address asks for: ?donem= a period, ?yil= a Season, neither
// the one core picks (the current period, or everything while none has begun). null for one
// the Series does not have, so an address made up by hand never reaches core.
export type SeriesChoice = { kind: "period"; slug: string } | { kind: "season"; id: string } | { kind: "all" };

export function seriesChoice(series: Series, query: { donem?: string | string[]; yil?: string | string[] }): SeriesChoice | null {
  const { donem, yil } = query;
  if (donem !== undefined && yil !== undefined) return null;
  if (donem !== undefined) {
    const found = series.periods.find(({ slug }) => slug === donem);
    return found ? { kind: "period", slug: found.slug } : null;
  }
  if (yil !== undefined) {
    const found = series.seasons.find(({ id }) => id === yil);
    return found ? { kind: "season", id: found.id } : null;
  }
  return series.currentPeriod ? { kind: "period", slug: series.currentPeriod } : { kind: "all" };
}

const TIME_ZONE = "Europe/Istanbul";
const day = new Intl.DateTimeFormat("tr-TR", { timeZone: TIME_ZONE, dateStyle: "long" });
const plainDay = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", dateStyle: "long" });
const clock = new Intl.DateTimeFormat("tr-TR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fullClock = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const points = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });

// "24 Aralık 2026" (TDK writes the hour with a full stop: 17.30)
export const dayText = (iso: string) => day.format(new Date(iso));
export const momentText = (iso: string) => `${dayText(iso)} ${clock.format(new Date(iso)).replaceAll(":", ".")}`;
export const clockText = (ms: number) => fullClock.format(ms).replaceAll(":", ".");
export const pointsText = (value: number) => points.format(value);
// A period's days are dates without a time or a zone.
export const periodText = ({ startsOn, endsOn }: SeriesPeriod) =>
  `${plainDay.format(new Date(startsOn))} – ${plainDay.format(new Date(endsOn))}`;

export type StateWords = { label: string; tone: "success" | "info" | "warning" | "brand"; text: string };

// What the table is, in words, at the moment it was read.
//
// Core sends no moment of the closing: an ended table is of its freeze or of the closing,
// whichever came first, so the page only says what holds for both.
export function stateWords({ state, freezeAt, publishedAt, version }: CompetitionTable, readAt: number): StateWords {
  const frozen = freezeAt !== null && Date.parse(freezeAt) <= readAt;
  switch (state) {
    case "live":
      return {
        label: "Canlı",
        tone: "success",
        text: `${freezeAt && !frozen ? `Tablo ${momentText(freezeAt)} anında dondurulacak. ` : ""}Sonuç ilan edilene kadar sıralama değişebilir.`,
      };
    case "frozen":
      return {
        label: "Donmuş tablo",
        tone: "info",
        text: `${freezeAt ? `Tablonun ${momentText(freezeAt)} anındaki hâli. Bu andan` : "Tablo donduruldu. Bundan"} sonraki puanlar ilan edilen sonuçta görünür.`,
      };
    case "ended":
      return {
        label: "Sonuç bekleniyor",
        tone: "warning",
        text: `Yarışma bitti, sonuç henüz ilan edilmedi. Tablo en son görünen hâliyle duruyor${
          freezeAt && frozen ? `; ${momentText(freezeAt)} anından sonraki puanlar bu tabloda yok` : ""
        }.`,
      };
    case "published":
      return {
        label: "İlan edilen sonuç",
        tone: "brand",
        text: publishedAt
          ? `${dayText(publishedAt)} tarihinde ${version > 1 ? `yeniden ilan edildi (${version}. sürüm)` : "ilan edildi"}.`
          : "Sonuç ilan edildi.",
      };
  }
}

// How often an open page asks for the table again (core: every ten seconds while it is live,
// once a minute otherwise). A published result is final enough to wait for the next visit.
export function askAgainMs(state: TableState): number | null {
  if (state === "published") return null;
  return state === "live" ? 10_000 : 60_000;
}

// After failures in a row: 10, 20, 30… seconds, a minute at most.
export const retryMs = (failures: number) => Math.min(10_000 * failures, 60_000);

// When the table was read from core, in milliseconds: a header, so the answer's body and its
// ETag stay the same while the table does.
export const READ_AT_HEADER = "X-Read-At";

export type TableAnswer = { kind: "found"; table: CompetitionTable; readAt: number } | { kind: "gone" } | { kind: "failed" };

// The open page's question to this site (/yarisma/[slug]/tablo), never to core.
export async function askTable(slug: string, fetchImpl: typeof fetch = fetch): Promise<TableAnswer> {
  try {
    // The answer is `no-cache`: the browser asks with its ETag and an unchanged table is a 304.
    const response = await fetchImpl(`/yarisma/${slug}/tablo`, { signal: AbortSignal.timeout(8000) });
    if (response.status === 404) {
      // Only this site's own answer says the table is gone; a proxy's 404 passes.
      const problem = (await response.json().catch(() => null)) as { code?: unknown } | null;
      return { kind: problem?.code === "not_found" ? "gone" : "failed" };
    }
    if (!response.ok) return { kind: "failed" };
    const table = (await response.json()) as CompetitionTable;
    return { kind: "found", table, readAt: Number(response.headers.get(READ_AT_HEADER)) || Date.now() };
  } catch {
    return { kind: "failed" };
  }
}
