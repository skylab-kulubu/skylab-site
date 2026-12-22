import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import unrecognized from "next/dist/client/components/unrecognized-action-error.js";
import { isVersionSkew, recoverFromVersionSkew } from "../src/lib/version-skew.ts";

const { UnrecognizedActionError } = unrecognized;
const named = (name, message) => Object.assign(new Error(message), { name });
const GONE = named("ChunkLoadError", "Loading chunk 7 failed. (error: https://x/_next/static/chunks/7.js)");

/** A tab: its storage (`closed`: the browser refuses it) and its connection. */
function openTab(options = {}) {
  const { closed = false, onLine = true } = options;
  const kept = new Map();
  const sessionStorage = {
    getItem(key) {
      if (closed) throw new Error("closed");
      return kept.get(key) ?? null;
    },
    setItem(key, value) {
      kept.set(key, value);
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { sessionStorage, navigator: { onLine } },
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

test("a missing file of the page's own build and an unknown Server Action are version skew", () => {
  assert.equal(isVersionSkew(GONE), true);
  const css = Object.assign(new Error("Loading CSS chunk 7 failed. (/_next/static/css/7.css)"), { code: "CSS_CHUNK_LOAD_FAILED" });
  assert.equal(isVersionSkew(css), true);
  // Next's own class: its name is what the check reads.
  assert.equal(isVersionSkew(new UnrecognizedActionError("not found")), true);
  for (const other of [new Error("boom"), named("ChunkLoadError", "Loading chunk 7 failed."), null, "ChunkLoadError"]) {
    assert.equal(isVersionSkew(other), false);
  }
});

test("the page is loaded once; a failure right after is left to the error screen, one much later loads again", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  openTab();
  let loads = 0;
  const reload = () => {
    loads += 1;
  };
  assert.equal(recoverFromVersionSkew(GONE, reload), true);
  assert.equal(recoverFromVersionSkew(GONE, reload), false);
  t.mock.timers.tick(4 * 60_000);
  assert.equal(recoverFromVersionSkew(GONE, reload), false);
  assert.equal(loads, 1);
  t.mock.timers.tick(60_000);
  assert.equal(recoverFromVersionSkew(GONE, reload), true);
  assert.equal(loads, 2);
});

test("nothing is loaded again with storage closed, without a connection, or for another error", () => {
  const reload = () => assert.fail("loaded again");
  openTab({ closed: true });
  assert.equal(recoverFromVersionSkew(GONE, reload), false);
  openTab({ onLine: false });
  assert.equal(recoverFromVersionSkew(GONE, reload), false);
  openTab();
  assert.equal(recoverFromVersionSkew(new Error("boom"), reload), false);
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("both error pages hand their error to the scene; an editor's page is not loaded again unasked", () => {
  assert.match(read("src/components/skylcn/ErrorScene.tsx"), /recoverFromVersionSkew\(error, reload\)/);
  assert.match(read("src/app/global-error.tsx"), /<ErrorScene as="main" error=\{error\}/);
  assert.match(read("src/app/error.tsx"), /<ErrorScene error=\{canEdit \? undefined : error\}/);
});
