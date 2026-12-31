import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";

import { siteContentReader } from "../src/lib/cms-content.ts";

const CMS = { baseUrl: "https://cms.test/api", clientKey: "frontend-main" };
const site = (value) => ({ pages: [{ slug: "/", blocks: [{ blockPath: "hero.title", value }] }], global: [] });

let logged;
const realError = console.error;
beforeEach(() => {
  logged = [];
  console.error = (...parts) => logged.push(parts);
});
afterEach(() => {
  console.error = realError;
});

test("the whole site is read as inscribed reads it, under its cache tags", async () => {
  const seen = [];
  const read = siteContentReader(CMS, {
    fetchImpl: async (url, init) => {
      seen.push([url, init.next]);
      return Response.json(site("Merhaba"));
    },
  });
  assert.deepEqual(await read({ cache: { revalidate: false, tags: ["cms-site"] } }), site("Merhaba"));
  assert.deepEqual(seen, [
    ["https://cms.test/api/cms/public/frontend-main/content/all", { revalidate: false, tags: ["cms-site"] }],
  ]);
  assert.deepEqual(logged, []);
});

test("a CMS that takes the request and never answers is given up on", async () => {
  const server = createServer(() => {}).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const read = siteContentReader(
      { ...CMS, baseUrl: `http://127.0.0.1:${server.address().port}/api` },
      { timeoutMs: 100 },
    );
    await assert.rejects(read(), { name: "TimeoutError" });
    assert.equal(logged.length, 1);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

// Runs body() with the clock in its hands.
async function withClock(body) {
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    await body((ms) => (now += ms));
  } finally {
    Date.now = realNow;
  }
}

test("after a failure the content last read stands in, for an hour, and the failure is logged", async () => {
  await withClock(async (later) => {
    const answers = [
      () => Response.json(site("Eski")),
      () => new Response("", { status: 503 }),
      () => Response.json({ pages: null }),
      () => Response.json(site("Yeni")),
      () => new Response("", { status: 503 }),
    ];
    const read = siteContentReader(CMS, { fetchImpl: async () => answers.shift()() });
    assert.deepEqual(await read(), site("Eski"));
    assert.deepEqual(await read(), site("Eski"));
    later(10_000);
    assert.deepEqual(await read(), site("Eski"));
    assert.equal(logged.length, 2);
    later(10_000);
    assert.deepEqual(await read(), site("Yeni"));
    later(61 * 60_000);
    await assert.rejects(read(), /answered 503/);
  });
});

test("for ten seconds after a failure no page waits for the CMS", async () => {
  await withClock(async (later) => {
    let asked = 0;
    const answers = [
      () => new Response("", { status: 503 }),
      () => Response.json(site("Merhaba")),
      () => new Response("", { status: 503 }),
    ];
    const read = siteContentReader(CMS, {
      fetchImpl: async () => {
        asked += 1;
        return answers.shift()();
      },
    });
    await assert.rejects(read(), /answered 503/);
    later(9_000);
    await assert.rejects(read(), /answered 503/);
    assert.equal(asked, 1);
    later(1_000);
    assert.deepEqual(await read(), site("Merhaba"));
    // The CMS fails again: the content just read, at once
    assert.deepEqual(await read(), site("Merhaba"));
    assert.equal(asked, 3);
    later(9_000);
    assert.deepEqual(await read(), site("Merhaba"));
    assert.equal(asked, 3);
    assert.equal(logged.length, 2);
  });
});

test("the root layout's content goes through that read", () => {
  const cms = readFileSync(new URL("../src/lib/cms.tsx", import.meta.url), "utf8");
  assert.match(cms, /transport: \{ getSiteContent: siteContentReader\(cmsConfig\) \}/);
});
