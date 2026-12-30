import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calendarUrls,
  coreOrigin,
  readPastEvents,
  readRoster,
  teamPeople,
} from "../src/lib/core-public.ts";
import { TEAM_CODES, teamCode } from "../src/components/sections/teams/fromCollection.js";

test("core's origin is the image's, production's without one", () => {
  assert.equal(coreOrigin("https://sandbox-api.yildizskylab.com/"), "https://sandbox-api.yildizskylab.com");
  assert.equal(coreOrigin(""), "https://api.yildizskylab.com");
  assert.equal(coreOrigin(undefined), "https://api.yildizskylab.com");
});

test("the calendar is subscribed to over webcal and downloaded over https", () => {
  assert.deepEqual(calendarUrls("https://api.yildizskylab.com"), {
    subscribe: "webcal://api.yildizskylab.com/v1/public/events.ics",
    file: "https://api.yildizskylab.com/v1/public/events.ics",
  });
});

const roster = {
  team: "WEBLAB",
  count: 3,
  members: [
    { firstName: "Ada", lastName: "Lovelace", linkedin: "https://linkedin.com/in/ada", leader: true },
    { firstName: "Grace", lastName: "Hopper" },
    { firstName: "Alan", lastName: "Turing", profilePictureUrl: "https://cdn.example/a.jpg" },
  ],
};

test("a team listed by its leaders alone shows no member count", () => {
  assert.equal(teamPeople({ ...roster, leadersOnly: true }).count, null);
});

test("a team shows its leaders and how many core lists", () => {
  assert.deepEqual(teamPeople(roster), {
    count: 3,
    leaders: [{ name: "Ada Lovelace", picture: "", linkedin: "https://linkedin.com/in/ada" }],
  });
  assert.deepEqual(teamPeople(null), { count: null, leaders: [] });
});

test("the teams' codes are core's", () => {
  assert.ok(TEAM_CODES.includes("WEBLAB"));
  assert.ok(TEAM_CODES.includes("SKYSEC"));
  assert.equal(teamCode("airlab"), "AIRLAB");
});

test("a team that lists only its leaders is read from /leaders; an error is no roster", async () => {
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (String(url).endsWith("/X1/members")) return new Response("", { status: 404 });
    if (String(url).endsWith("/X1/leaders")) {
      return Response.json({ team: "X1", count: 1, members: [{ firstName: "A", lastName: "B", leader: true }] });
    }
    return new Response("", { status: 503 });
  };
  try {
    const leaders = await readRoster("https://core.test", "X1");
    assert.equal(leaders?.count, 1);
    assert.deepEqual(asked, ["https://core.test/v1/teams/X1/members", "https://core.test/v1/teams/X1/leaders"]);
    assert.equal(await readRoster("https://core.test", "X2"), null);
    // Read once a minute: a second ask is answered from memory
    await readRoster("https://core.test", "X1");
    assert.equal(asked.filter((url) => url.endsWith("/X1/members")).length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Runs read() against `answers`, one fetch each (a function throws), with the clock at `now`.
async function withCore(answers, body) {
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  let now = realNow();
  let asked = 0;
  Date.now = () => now;
  globalThis.fetch = async () => {
    asked += 1;
    const answer = answers.shift();
    if (typeof answer === "function") return answer();
    return answer;
  };
  try {
    await body({ later: (ms) => (now += ms), asked: () => asked });
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}

const offline = () => {
  throw new TypeError("fetch failed");
};
const past = (name) => Response.json({ items: [{ id: name, name }] });

test("with no good answer yet, a failure is kept for ten seconds only", async () => {
  for (const [origin, failure] of [
    ["https://down.test", offline],
    ["https://busy.test", new Response("", { status: 503 })],
    ["https://limited.test", new Response("", { status: 429 })],
    ["https://odd.test", Response.json({})],
  ]) {
    await withCore([failure, past("Söyleşi")], async ({ later, asked }) => {
      assert.equal(await readPastEvents(origin), null);
      later(9_000);
      assert.equal(await readPastEvents(origin), null);
      assert.equal(asked(), 1, "core is not asked by every visitor while it fails");
      later(1_000);
      assert.equal((await readPastEvents(origin))?.[0].name, "Söyleşi", origin);
      assert.equal(asked(), 2);
    });
  }
});

test("one failure leaves the last good answer on the page and core is asked again soon", async () => {
  const origin = "https://hiccup.test";
  await withCore([past("Eski"), offline, past("Yeni")], async ({ later, asked }) => {
    assert.equal((await readPastEvents(origin))?.[0].name, "Eski");
    later(61_000);
    assert.equal((await readPastEvents(origin))?.[0].name, "Eski");
    assert.equal((await readPastEvents(origin))?.[0].name, "Eski");
    assert.equal(asked(), 2, "core is not asked by every visitor while it fails");
    later(11_000);
    assert.equal((await readPastEvents(origin))?.[0].name, "Yeni");
  });
});

test("a roster core no longer lists is gone at once, and a last good one does not stay for good", async () => {
  const members = () => Response.json({ team: "X", count: 1, members: [{ firstName: "A", lastName: "B" }] });
  const none = () => new Response("", { status: 404 });
  await withCore([members(), none, none], async ({ later }) => {
    assert.equal((await readRoster("https://gone.test", "X"))?.count, 1);
    later(61_000);
    assert.equal(await readRoster("https://gone.test", "X"), null);
  });
  await withCore([members(), offline, offline], async ({ later }) => {
    assert.equal((await readRoster("https://long.test", "X"))?.count, 1);
    later(30 * 60_000);
    assert.equal((await readRoster("https://long.test", "X"))?.count, 1);
    later(31 * 60_000);
    assert.equal(await readRoster("https://long.test", "X"), null);
  });
});
