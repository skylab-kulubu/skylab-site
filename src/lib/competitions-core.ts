// The server's reads of core's public Competitions and Series (competitions.ts).
//
// However many people have a page open, core is asked once per table and time: the answer is
// kept in this process's memory for as long as core's Cache-Control says (ten seconds for a
// live table, a minute for the others), and requests that arrive together share one read.
// Next's `fetch(…, { next: { revalidate } })` is not used: it keeps only a 200, so it would go
// on showing a result core has withdrawn, and its first visitor after a quiet day would see
// yesterday's table. Here a 404 replaces the kept answer at once.
//
// Nothing is logged.

import {
  isSlug,
  parseSeries,
  parseSeriesRounds,
  parseSeriesRows,
  parseTable,
  type CompetitionTable,
  type Series,
  type SeriesChoice,
  type SeriesRound,
  type SeriesRow,
} from "./competitions.ts";
import { coreOrigin, internalCoreOrigin } from "./ticket-page.ts";

export type Answer<T> = { kind: "found"; value: T; readAt: number } | { kind: "not-found" } | { kind: "unavailable" };

const NOT_FOUND = { kind: "not-found" } as const;
const UNAVAILABLE = { kind: "unavailable" } as const;

type Kept = {
  answer: Answer<unknown>;
  // Given without asking core until then.
  freshUntil: number;
  // Given while core cannot be read, until then: core's stale-while-revalidate.
  usableUntil: number;
};

const SECOND = 1000;
// Core's 404 carries no Cache-Control: a table that opens is seen this soon.
const NOT_FOUND_MS = 10 * SECOND;
// A core that is down is asked this often, whoever is waiting.
const FAILED_MS = 5 * SECOND;
const MOST_KEPT = 200;

export type CoreOptions = {
  coreApiOrigin: string | undefined;
  coreInternalUrl?: string;
  // Core limits these reads per client address; see findTicket (ticket-page.ts).
  visitor?: string | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

// max-age and stale-while-revalidate, in milliseconds, held to between 5 seconds and core's
// longest (a minute, and five more).
export function keepingTimes(cacheControl: string | null): { fresh: number; usable: number } {
  const seconds = (name: string, none: number, low: number, high: number) => {
    const found = cacheControl?.match(new RegExp(`(?:^|[\\s,])${name}=(\\d+)`))?.[1];
    return Math.min(high, Math.max(low, found === undefined ? none : Number(found))) * SECOND;
  };
  const fresh = seconds("max-age", 10, 5, 60);
  return { fresh, usable: fresh + seconds("stale-while-revalidate", 0, 0, 300) };
}

export function competitionReads() {
  const kept = new Map<string, Kept>();
  const reading = new Map<string, Promise<Answer<unknown>>>();

  async function ask(path: string, parse: (body: unknown) => unknown, options: CoreOptions): Promise<Answer<unknown>> {
    const { coreApiOrigin, coreInternalUrl, visitor, fetchImpl = fetch, now = Date.now } = options;
    const keep = (answer: Answer<unknown>, fresh: number, usable = fresh) => {
      kept.delete(path);
      if (kept.size >= MOST_KEPT) kept.delete(kept.keys().next().value!);
      kept.set(path, { answer, freshUntil: now() + fresh, usableUntil: now() + usable });
      return answer;
    };
    let limited = false;
    try {
      const readAt = now();
      const response = await fetchImpl(`${coreOrigin(internalCoreOrigin(coreInternalUrl) ?? coreApiOrigin)}${path}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
        ...(visitor ? { headers: { "X-Forwarded-For": visitor } } : {}),
      });
      if (response.status === 404) {
        // Only core's own "not found" says there is nothing to show; a proxy's 404 (core
        // restarting) and one of a core without this read do not.
        const problem = (await response.json().catch(() => null)) as { code?: unknown } | null;
        if (problem?.code === "not_found" || problem?.code === "period_not_found") return keep(NOT_FOUND, NOT_FOUND_MS);
      }
      limited = response.status === 429;
      if (response.ok) {
        const { fresh, usable } = keepingTimes(response.headers.get("Cache-Control"));
        return keep({ kind: "found", value: parse(await response.json()), readAt }, fresh, usable);
      }
    } catch {
      // No answer in time, or one that is not core's: the same as a failure below.
    }
    const last = kept.get(path);
    const answer = last?.answer.kind === "found" && now() < last.usableUntil ? last.answer : UNAVAILABLE;
    // One visitor's spent budget does not hold the others back: the next one asks again.
    if (limited) return answer;
    if (answer === UNAVAILABLE || !last) return keep(UNAVAILABLE, FAILED_MS);
    const left = last.usableUntil - now();
    return keep(answer, Math.min(FAILED_MS, left), left);
  }

  function read<T>(path: string, parse: (body: unknown) => T, options: CoreOptions): Promise<Answer<T>> {
    const last = kept.get(path);
    if (last && (options.now ?? Date.now)() < last.freshUntil) return Promise.resolve(last.answer as Answer<T>);
    let answer = reading.get(path);
    if (!answer) {
      answer = ask(path, parse, options).finally(() => reading.delete(path));
      reading.set(path, answer);
    }
    return answer as Promise<Answer<T>>;
  }

  return {
    // The table while the organizers show one, and the published result after: one address.
    async table(slug: string, options: CoreOptions): Promise<Answer<CompetitionTable>> {
      if (!isSlug(slug)) return NOT_FOUND;
      return read(`/v1/public/competitions/${slug}/leaderboard`, parseTable, options);
    },
    async series(slug: string, options: CoreOptions): Promise<Answer<Series>> {
      if (!isSlug(slug)) return NOT_FOUND;
      return read(`/v1/public/series/${slug}`, parseSeries, options);
    },
    // `choice` is one of the Series' own (seriesChoice).
    async seriesRows(slug: string, choice: SeriesChoice, options: CoreOptions): Promise<Answer<SeriesRow[]>> {
      if (!isSlug(slug)) return NOT_FOUND;
      const query =
        choice.kind === "period" ? `?period=${encodeURIComponent(choice.slug)}` : choice.kind === "season" ? `?season=${encodeURIComponent(choice.id)}` : "";
      return read(`/v1/public/series/${slug}/leaderboard${query}`, parseSeriesRows, options);
    },
    // The rounds of a period, or of all of them; core has no list of a Season's.
    async seriesRounds(slug: string, choice: Exclude<SeriesChoice, { kind: "season" }>, options: CoreOptions): Promise<Answer<SeriesRound[]>> {
      if (!isSlug(slug)) return NOT_FOUND;
      const query = choice.kind === "period" ? `?period=${encodeURIComponent(choice.slug)}` : "";
      return read(`/v1/public/series/${slug}/competitions${query}`, parseSeriesRounds, options);
    },
  };
}

export const competitions = competitionReads();
