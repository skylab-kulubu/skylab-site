import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  askAgainMs,
  askTable,
  clockText,
  isSlug,
  momentText,
  parseSeries,
  parseTable,
  periodText,
  pointsText,
  retryMs,
  seriesChoice,
  stateWords,
} from "../src/lib/competitions.ts";
import { competitionReads, keepingTimes } from "../src/lib/competitions-core.ts";

const CORE = "https://sandbox-api.yildizskylab.com";
const SLUG = "ornek-yarisma-1f9c2e";
// core-backend docs/public-competitions.md, with fields it does not promise.
const LIVE = {
  slug: SLUG,
  name: "Örnek Yarışma",
  event: { name: "Örnek Etkinlik", startsAt: "2026-12-24T14:00:00Z", id: "secret" },
  ownerTeam: { code: "AGC", displayName: "AGC" },
  state: "live",
  freezeAt: "2026-12-24T14:30:00Z",
  rows: [
    { rank: 1, displayName: "Kediler", teamName: "Kediler", members: ["Deniz Örnek", "Gizli yarışmacı"], score: 2, awards: [], solved: 2, penaltyTime: 50, items: [{ key: "A", solved: true }, { key: "B", solved: false }], email: "x@example.com" },
    { rank: 2, displayName: "Silinmiş kullanıcı", score: 1.5, awards: [], solved: 1, penaltyTime: 7 },
  ],
};
const answer = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
const live = () => answer(200, LIVE, { "Cache-Control": "public, max-age=10, stale-while-revalidate=10" });

// A core that answers from `next`, with a clock the test moves.
function stage(next = live) {
  const stage = { calls: [], next, at: Date.parse("2026-12-24T14:00:00Z") };
  stage.options = {
    coreApiOrigin: CORE,
    now: () => stage.at,
    fetchImpl: async (url, init) => {
      stage.calls.push({ url, init });
      return stage.next();
    },
  };
  return stage;
}

test("a slug is core's, and anything else never reaches core", async () => {
  for (const good of ["agc", "agc-hafta-1-1f9c2e", "a".repeat(100)]) assert.equal(isSlug(good), true, good);
  const bad = ["", "AGC", "a--b", "-a", "a-", "a/b", "../x", "a.b", "a b", "ağc", "a%2fb", "a\n", "a".repeat(101)];
  const core = stage();
  const reads = competitionReads();
  for (const slug of bad) {
    assert.equal(isSlug(slug), false, slug);
    assert.deepEqual(await reads.table(slug, core.options), { kind: "not-found" });
    assert.deepEqual(await reads.series(slug, core.options), { kind: "not-found" });
  }
  assert.equal(core.calls.length, 0);
});

test("only the promised fields of core's answer are kept, names as core writes them", () => {
  const table = parseTable(LIVE);
  assert.deepEqual(table, {
    name: "Örnek Yarışma",
    eventName: "Örnek Etkinlik",
    startsAt: "2026-12-24T14:00:00Z",
    organizer: "AGC",
    state: "live",
    freezeAt: "2026-12-24T14:30:00Z",
    publishedAt: null,
    version: 0,
    rows: [
      { rank: 1, name: "Kediler", members: ["Deniz Örnek", "Gizli yarışmacı"], score: 2, awards: [], solved: 2, solvedKeys: ["A"], penalty: "50 dk" },
      { rank: 2, name: "Silinmiş kullanıcı", members: [], score: 1.5, awards: [], solved: 1, solvedKeys: [], penalty: "7 dk" },
    ],
  });
  const atcoder = parseTable({ ...LIVE, rows: [{ rank: 1, displayName: "A", score: 3, awards: ["Birincilik"], penaltySeconds: 963 }] });
  assert.equal(atcoder.rows[0].penalty, "16 dk 3 sn");
  assert.deepEqual(atcoder.rows[0].awards, ["Birincilik"]);
  for (const broken of [null, [], {}, { ...LIVE, state: "draft" }, { ...LIVE, rows: [{ rank: 1 }] }, { ...LIVE, rows: null }]) {
    assert.throws(() => parseTable(broken));
  }
});

test("every state is named, and nothing core does not say is claimed", () => {
  const table = parseTable(LIVE);
  const at = Date.parse("2026-12-24T14:00:00Z");
  const words = (change, readAt = at) => stateWords({ ...table, ...change }, readAt);

  assert.deepEqual(words({}), {
    label: "Canlı",
    tone: "success",
    text: "Tablo 24 Aralık 2026 17.30 anında dondurulacak. Sonuç ilan edilene kadar sıralama değişebilir.",
  });
  assert.equal(words({ freezeAt: null }).text, "Sonuç ilan edilene kadar sıralama değişebilir.");

  assert.equal(words({ state: "frozen" }).label, "Donmuş tablo");
  assert.match(words({ state: "frozen" }).text, /^Tablonun 24 Aralık 2026 17\.30 anındaki hâli\./);

  // Core gives no closing time: a contest that closed before its freeze has the table of the closing.
  assert.equal(words({ state: "ended" }).label, "Sonuç bekleniyor");
  assert.equal(words({ state: "ended" }).text, "Yarışma bitti, sonuç henüz ilan edilmedi. Tablo en son görünen hâliyle duruyor.");
  assert.match(words({ state: "ended" }, at + 3_600_000).text, /24 Aralık 2026 17\.30 anından sonraki puanlar bu tabloda yok\.$/);

  const published = { state: "published", publishedAt: "2026-12-24T22:30:00Z", version: 1 };
  assert.deepEqual(words(published), { label: "İlan edilen sonuç", tone: "brand", text: "25 Aralık 2026 tarihinde ilan edildi." });
  assert.equal(words({ ...published, version: 2 }).text, "25 Aralık 2026 tarihinde yeniden ilan edildi (2. sürüm).");
});

test("times are Istanbul's, figures Turkish", () => {
  assert.equal(momentText("2026-12-24T14:30:00Z"), "24 Aralık 2026 17.30");
  assert.equal(clockText(Date.parse("2026-12-24T14:30:05Z")), "17.30.05");
  assert.equal(pointsText(1050.125), "1.050,125");
  assert.equal(periodText({ slug: "g", name: "Güz", startsOn: "2026-09-15", endsOn: "2027-01-31" }), "15 Eylül 2026 – 31 Ocak 2027");
});

test("a live table is asked again every ten seconds, a standing one every minute, a published one never", () => {
  assert.deepEqual(["live", "frozen", "ended", "published"].map(askAgainMs), [10_000, 60_000, 60_000, null]);
  assert.deepEqual([1, 2, 6, 50].map(retryMs), [10_000, 20_000, 60_000, 60_000]);
});

test("an answer is kept as long as core says, within bounds", () => {
  const minute = { fresh: 60_000, usable: 360_000 };
  assert.deepEqual(keepingTimes("public, max-age=60, stale-while-revalidate=300"), minute);
  assert.deepEqual(keepingTimes("public, max-age=10, stale-while-revalidate=10"), { fresh: 10_000, usable: 20_000 });
  assert.deepEqual(keepingTimes("max-age=86400, stale-while-revalidate=86400"), minute);
  assert.deepEqual(keepingTimes("max-age=0"), { fresh: 5000, usable: 5000 });
  assert.deepEqual(keepingTimes(null), { fresh: 10_000, usable: 10_000 });
});

test("a thousand visitors are one read of core until its time is up", async () => {
  const core = stage();
  const reads = competitionReads();
  const answers = await Promise.all(Array.from({ length: 1000 }, () => reads.table(SLUG, core.options)));
  assert.equal(core.calls.length, 1);
  assert.equal(core.calls[0].url, `${CORE}/v1/public/competitions/${SLUG}/leaderboard`);
  assert.equal(core.calls[0].init.cache, "no-store");
  assert.ok(answers.every((a) => a.kind === "found" && a.readAt === core.at));

  core.at += 9999;
  await reads.table(SLUG, core.options);
  assert.equal(core.calls.length, 1);
  core.at += 1;
  await Promise.all([reads.table(SLUG, core.options), reads.table(SLUG, core.options)]);
  assert.equal(core.calls.length, 2);
});

test("a table that is withdrawn goes at once; core's 404 is not a failure and a failure is not a 404", async () => {
  const core = stage();
  const reads = competitionReads();
  assert.equal((await reads.table(SLUG, core.options)).kind, "found");
  core.at += 10_000;
  core.next = () => answer(404, { code: "not_found" });
  assert.deepEqual(await reads.table(SLUG, core.options), { kind: "not-found" });
  // Kept too, so a wrong link does not reach core on every visit
  await reads.table(SLUG, core.options);
  assert.equal(core.calls.length, 2);

  const failures = [
    () => answer(404, { code: "route_not_found" }),
    () => new Response("404 page not found", { status: 404 }),
    () => answer(500, {}),
    () => answer(429, {}),
    () => answer(200, { state: "live" }),
    () => new Response("<html>", { status: 200 }),
    () => Promise.reject(new TypeError("fetch failed")),
  ];
  for (const next of failures) {
    assert.deepEqual(await competitionReads().table(SLUG, stage(next).options), { kind: "unavailable" }, String(next));
  }
});

test("while core is down the last table stays as long as core allows, with its own time", async () => {
  const core = stage();
  const reads = competitionReads();
  const first = await reads.table(SLUG, core.options);
  core.next = () => answer(503, {});
  core.at += 10_000;
  assert.deepEqual(await reads.table(SLUG, core.options), first);
  // Core is not asked on every visit while it is down
  await reads.table(SLUG, core.options);
  assert.equal(core.calls.length, 2);
  core.at += 10_000;
  assert.deepEqual(await reads.table(SLUG, core.options), { kind: "unavailable" });
  core.next = live;
  core.at += 5000;
  assert.equal((await reads.table(SLUG, core.options)).kind, "found");
});

test("one visitor's spent budget does not hold the next one back", async () => {
  const core = stage(() => answer(429, {}, { "Retry-After": "30" }));
  const reads = competitionReads();
  assert.equal((await reads.table(SLUG, core.options)).kind, "unavailable");
  core.next = live;
  assert.equal((await reads.table(SLUG, core.options)).kind, "found");
});

test("core is asked over the internal network with the visitor's address", async () => {
  const core = stage();
  await competitionReads().table(SLUG, { ...core.options, coreInternalUrl: "http://core:8080", visitor: "203.0.113.7" });
  assert.equal(core.calls[0].url, `http://core:8080/v1/public/competitions/${SLUG}/leaderboard`);
  assert.deepEqual(core.calls[0].init.headers, { "X-Forwarded-For": "203.0.113.7" });
});

test("a flood of made-up addresses does not grow the memory without end", async () => {
  const core = stage(() => answer(404, { code: "not_found" }));
  const reads = competitionReads();
  for (let i = 0; i < 300; i += 1) await reads.table(`yok-${i}`, core.options);
  // The oldest was dropped, the newest is kept
  await reads.table("yok-299", core.options);
  assert.equal(core.calls.length, 300);
  await reads.table("yok-0", core.options);
  assert.equal(core.calls.length, 301);
});

const SERIES = {
  name: "Örnek Seri",
  ownerTeam: { code: "AGC", displayName: "AGC" },
  periods: [
    { slug: "2026-bahar", name: "2026 Bahar", startsOn: "2026-02-15", endsOn: "2026-06-15" },
    { slug: "2026-guz", name: "2026 Güz", startsOn: "2026-09-15", endsOn: "2027-01-31" },
  ],
  seasons: [{ id: "7a0c6a52-5d0c-4c39-9d0a-0b6f5f0f7d11", name: "2026-2027" }],
  currentPeriod: "2026-guz",
};

test("a series shows the current period unless the address names one of its own", () => {
  const series = parseSeries(SERIES);
  assert.deepEqual(seriesChoice(series, {}), { kind: "period", slug: "2026-guz" });
  assert.deepEqual(seriesChoice(series, { donem: "2026-bahar" }), { kind: "period", slug: "2026-bahar" });
  assert.deepEqual(seriesChoice(series, { yil: SERIES.seasons[0].id }), { kind: "season", id: SERIES.seasons[0].id });
  assert.deepEqual(seriesChoice({ ...series, currentPeriod: null }, {}), { kind: "all" });
  for (const wrong of [{ donem: "yok" }, { donem: "" }, { yil: "2026" }, { donem: ["2026-guz", "2026-bahar"] }, { donem: "2026-guz", yil: SERIES.seasons[0].id }]) {
    assert.equal(seriesChoice(series, wrong), null, JSON.stringify(wrong));
  }
});

test("a series' table and rounds are asked of the chosen period or year", async () => {
  const core = stage(() => answer(200, { rows: [{ rank: 1, displayName: "Gizli yarışmacı", total: 40, rounds: 1, id: "x" }], items: [{ slug: "h1", name: "Hafta 1", event: { startsAt: null } }] }));
  const reads = competitionReads();
  const rows = await reads.seriesRows("agc", { kind: "season", id: SERIES.seasons[0].id }, core.options);
  assert.deepEqual(rows.value, [{ rank: 1, name: "Gizli yarışmacı", total: 40, rounds: 1 }]);
  await reads.seriesRows("agc", { kind: "all" }, core.options);
  const rounds = await reads.seriesRounds("agc", { kind: "period", slug: "2026-guz" }, core.options);
  assert.deepEqual(rounds.value, [{ slug: "h1", name: "Hafta 1", startsAt: null }]);
  assert.deepEqual(core.calls.map(({ url }) => url.slice(CORE.length)), [
    `/v1/public/series/agc/leaderboard?season=${SERIES.seasons[0].id}`,
    "/v1/public/series/agc/leaderboard",
    "/v1/public/series/agc/competitions?period=2026-guz",
  ]);
  const gone = await competitionReads().seriesRows("agc", { kind: "all" }, stage(() => answer(404, { code: "period_not_found" })).options);
  assert.deepEqual(gone, { kind: "not-found" });
});

test("the open page tells a closed table from a failure", async () => {
  const table = parseTable(LIVE);
  const ask = (response) => askTable(SLUG, async (url) => (assert.equal(url, `/yarisma/${SLUG}/tablo`), response));
  assert.deepEqual(await ask(answer(200, table, { "X-Read-At": "1234" })), { kind: "found", table, readAt: 1234 });
  assert.deepEqual(await ask(answer(404, { code: "not_found" })), { kind: "gone" });
  assert.deepEqual(await ask(new Response("404 page not found", { status: 404 })), { kind: "failed" });
  assert.deepEqual(await ask(answer(503, null)), { kind: "failed" });
  assert.deepEqual(await askTable(SLUG, () => Promise.reject(new TypeError("offline"))), { kind: "failed" });
});

// The names on these pages: nothing in their code writes to a log, and they stay out of search.
test("the pages log nothing and are not indexed", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  for (const path of [
    "src/lib/competitions.ts",
    "src/lib/competitions-core.ts",
    "src/app/yarisma/[slug]/page.tsx",
    "src/app/yarisma/[slug]/tablo/route.ts",
    "src/app/seri/[slug]/page.tsx",
  ]) {
    assert.doesNotMatch(read(path), /console\./, path);
  }
  for (const page of ["src/app/yarisma/[slug]/page.tsx", "src/app/seri/[slug]/page.tsx"]) {
    assert.match(read(page), /robots: \{ index: false, follow: false \}/);
  }
  assert.match(read("next.config.ts"), /\["\/yarisma\/:path\*", "\/seri\/:path\*"\][\s\S]{0,120}"X-Robots-Tag", value: "noindex, nofollow"/);
});
