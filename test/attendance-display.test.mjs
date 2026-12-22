import assert from "node:assert/strict";
import { test } from "node:test";

import {
  askAgainMs,
  displayFromCore,
  isDisplayKey,
  messageOf,
  qrSource,
  retryAfterMs,
  startText,
  stopwatch,
} from "../src/lib/attendance-display.ts";
import { findDisplay } from "../src/lib/attendance-display-core.ts";

const KEY = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const CORE = "https://sandbox-api.yildizskylab.com";
const NOW = new Date("2026-12-23T15:00:10Z");
const ACTIVE = {
  state: "active",
  sessionId: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
  sessionTitle: " Açılış ",
  startsAt: "2026-12-23T15:00:00Z",
  url: "https://yildizskylab.com/kapi/3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b?dq=v1.token",
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 53 53"/>',
  expiresAt: "2026-12-23T15:01:00Z",
  refreshAfterSeconds: 15,
};

test("a key is the ticket key's shape and nothing else", () => {
  assert.equal(isDisplayKey(KEY), true);
  for (const bad of ["", KEY.toLowerCase(), `${KEY}A`, `${KEY.slice(1)}/`, `${KEY}\n`, "..", "simdi"]) {
    assert.equal(isDisplayKey(bad), false, JSON.stringify(bad));
  }
});

test("an active answer carries the QR and how long it lives, counted on the server's clock", () => {
  assert.deepEqual(displayFromCore(ACTIVE, NOW), {
    state: "active",
    title: "Açılış",
    startsAt: "18.00",
    svg: ACTIVE.svg,
    validMs: 50_000,
    refreshMs: 15_000,
  });
  // Neither the QR's address nor its token goes to the page beside the drawing.
  assert.doesNotMatch(JSON.stringify(displayFromCore(ACTIVE, NOW)), /dq=|v1\.token/);
});

test("an answer the screen cannot show is none", () => {
  for (const bad of [
    null,
    "x",
    {},
    { state: "paused" },
    { ...ACTIVE, svg: "" },
    { ...ACTIVE, svg: "<html>" },
    { ...ACTIVE, expiresAt: "2026-12-23T15:00:10Z" },
    { ...ACTIVE, expiresAt: undefined },
  ]) {
    assert.equal(displayFromCore(bad, NOW), null, JSON.stringify(bad));
  }
});

test("only an active answer has a QR, and the pace stays within core's budget", () => {
  const ended = displayFromCore({ ...ACTIVE, state: "ended", refreshAfterSeconds: 30 }, NOW);
  assert.equal(ended.svg, null);
  assert.equal(ended.refreshMs, 30_000);
  assert.equal(displayFromCore({ ...ACTIVE, refreshAfterSeconds: 0 }, NOW).refreshMs, 5000);
  assert.equal(displayFromCore({ ...ACTIVE, refreshAfterSeconds: 3600 }, NOW).refreshMs, 60_000);
  assert.equal(displayFromCore({ ...ACTIVE, expiresAt: "2027-01-01T00:00:00Z" }, NOW).validMs, 180_000);
});

test("when to ask again: core's pace, Retry-After, soon after a failure", () => {
  const now = displayFromCore(ACTIVE, NOW);
  assert.equal(askAgainMs({ kind: "now", now }, 0), 15_000);
  assert.equal(askAgainMs({ kind: "limited", retryMs: 42_000 }, 0), 42_000);
  assert.equal(askAgainMs({ kind: "unknown" }, 0), 60_000);
  assert.deepEqual([1, 2, 3, 9].map((n) => askAgainMs({ kind: "failed" }, n)), [5000, 10_000, 15_000, 15_000]);
  assert.equal(retryAfterMs("7"), 7000);
  assert.equal(retryAfterMs("999"), 120_000);
  for (const none of [null, "", "soon", "-1"]) assert.equal(retryAfterMs(none), 30_000, String(none));
});

test("the time since a question goes by the clock that ran further", () => {
  let [monotonic, wall] = [100, 5_000_000];
  const elapsed = stopwatch(
    () => monotonic,
    () => wall,
  );
  monotonic += 2000;
  wall += 90_000; // slept: only the wall clock went on
  assert.equal(elapsed(), 90_000);
  wall -= 3_600_000; // the clock was set back
  assert.equal(elapsed(), 2000);
});

test("what the screen says without a QR", () => {
  assert.equal(startText(new Date("2026-12-24T11:05:00Z"), NOW), "24 Aralık 14.05");
  const next = { title: "Panel", startsAt: "19.30" };
  assert.deepEqual(messageOf({ state: "between_sessions", ...next }), { above: "Sıradaki oturum", title: "Panel", below: "19.30" });
  assert.deepEqual(messageOf({ state: "not_started", ...next }), messageOf({ state: "between_sessions", ...next }));
  assert.deepEqual(messageOf({ state: "not_started", title: "", startsAt: "" }), { title: "Yoklama henüz başlamadı" });
  assert.equal(messageOf({ state: "overlap_pick_needed", title: "", startsAt: "" }).title, "Aynı anda birden çok oturum var");
  assert.equal(messageOf({ state: "ended", ...next }).title, "Yoklama bitti");
  assert.equal(messageOf({ state: "revoked", ...next }).title, "Bu ekran bağlantısı iptal edildi");
});

test("the QR is a picture's address, with nothing left to break out of it", () => {
  assert.match(qrSource('<svg a="b">#%</svg>'), /^data:image\/svg\+xml,[\w%.!~*'()-]+$/);
});

test("the site's server asks core inside the network with the screen's address, never a malformed key", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return Response.json(ACTIVE);
  };
  const options = { fetchImpl, visitor: "198.51.100.7", coreInternalUrl: "http://core:8080", now: () => NOW };
  assert.equal((await findDisplay(KEY, CORE, options)).kind, "now");
  assert.equal(calls[0].url, `http://core:8080/v1/attendance-displays/${KEY}/current`);
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.headers["X-Forwarded-For"], "198.51.100.7");

  assert.deepEqual(await findDisplay("../../users", CORE, options), { kind: "unknown" });
  assert.equal(calls.length, 1);

  const status = (code, headers) => async () => new Response(null, { status: code, headers });
  const notFound = async () => Response.json({ status: 404, code: "not_found" }, { status: 404 });
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: notFound }), { kind: "unknown" });
  // A proxy's 404, without core's code, is a failure to try again.
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: status(404) }), { kind: "failed" });
  const page = async () => new Response("404 page not found", { status: 404 });
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: page }), { kind: "failed" });
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: status(429, { "Retry-After": "12" }) }), { kind: "limited", retryMs: 12_000 });
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: status(500) }), { kind: "failed" });
  const down = async () => {
    throw new Error("down");
  };
  assert.deepEqual(await findDisplay(KEY, CORE, { fetchImpl: down }), { kind: "failed" });
});
