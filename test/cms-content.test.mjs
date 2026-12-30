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

test("after a failure the content last read stands in, for an hour, and the failure is logged", async () => {
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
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
    assert.deepEqual(await read(), site("Eski"));
    assert.equal(logged.length, 2);
    assert.deepEqual(await read(), site("Yeni"));
    now += 61 * 60_000;
    await assert.rejects(read(), /answered 503/);
  } finally {
    Date.now = realNow;
  }
});

test("the root layout's content goes through that read", () => {
  const cms = readFileSync(new URL("../src/lib/cms.tsx", import.meta.url), "utf8");
  assert.match(cms, /transport: \{ getSiteContent: siteContentReader\(cmsConfig\) \}/);
});
