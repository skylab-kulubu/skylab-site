import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { ORIGINALS, READY_COPIES } from "../src/lib/ready-copies-list.ts";
import { copyFor, readyCopies } from "../src/lib/ready-copies.ts";

const file = (url) => new URL(`../public${url}`, import.meta.url);
const source = readFileSync(new URL("../src/lib/ready-copies.ts", import.meta.url), "utf8");
const contentAddresses = [...source.matchAll(/^ {2}"((?:files|images)\/[0-9a-f-]{36})":/gm)].map(
  ([, key]) => `https://cdn.yildizskylab.com/${key}`,
);

test("every listed copy is in public, named after its content", () => {
  const listed = Object.keys(READY_COPIES).flatMap((path) => readyCopies(`/img/${path}`).map((copy) => copy.url));
  for (const url of listed) {
    const hash = createHash("sha256").update(readFileSync(file(url))).digest("hex").slice(0, 8);
    assert.ok(url.endsWith(`.${hash}.webp`), url);
  }
  assert.deepEqual(
    readdirSync(file("/img/hazir/")).map((name) => `/img/hazir/${name}`).sort(),
    listed.sort(),
  );
});

test("the copies were made from the pictures as they are now", () => {
  assert.deepEqual(Object.keys(ORIGINALS), Object.keys(READY_COPIES));
  for (const [path, made] of Object.entries(ORIGINALS)) {
    const now = createHash("sha256").update(readFileSync(file(`/img/${path}`))).digest("hex").slice(0, 16);
    assert.equal(now, made, `public/img/${path} changed: run node scripts/ready-copies.mjs`);
  }
});

test("every content address with a copy here leads to files that exist", () => {
  assert.equal(contentAddresses.length, 30);
  for (const address of contentAddresses) {
    const copies = readyCopies(address);
    assert.ok(copies?.length, address);
    for (const copy of copies) assert.ok(existsSync(file(copy.url)), copy.url);
  }
});

test("a visitor gets the narrowest copy that fills the place, else the widest", () => {
  const copies = readyCopies("/img/board/mzemer.png");
  assert.deepEqual(copies.map((copy) => copy.width), [64, 640, 828, 1200, 1920]);
  assert.equal(copyFor(copies, 64), copies[0].url);
  assert.equal(copyFor(copies, 828), copies[2].url);
  assert.equal(copyFor(copies, 3840), copies[4].url);
});

test("an SVG of the site is served as it is", () => {
  assert.deepEqual(readyCopies("/img/skylablogo.svg"), [{ width: Infinity, url: "/img/skylablogo.svg" }]);
});

test("any other picture has no copy here", () => {
  for (const src of [
    "https://cdn.yildizskylab.com/images/00000000-0000-4000-8000-000000000000",
    "https://cdn.yildizskylab.com.evil.example/files/5cbfd494-df30-47e3-909a-89e70ad80a21",
    "/img/events/skycampbg.png",
    "/img/constructor",
    "",
  ]) {
    assert.equal(readyCopies(src), null, src);
  }
});

test("a picture core made copies of is read from the CDN, small where it is shown small", () => {
  const image = "https://cdn.yildizskylab.com/images/0b7e4c1a-0000-4000-8000-000000000000";
  const copies = readyCopies(`${image}/page.png`);
  assert.equal(copyFor(copies, 64), `${image}/card.png`);
  assert.equal(copyFor(copies, 384), `${image}/card.png`);
  assert.equal(copyFor(copies, 828), `${image}/page.png`);
  assert.equal(copyFor(copies, 1920), `${image}/page.png`);
  assert.equal(readyCopies(`${image.replace("cdn.", "cdn.evil.")}/page.png`), null);
});
