// Makes the small WebP copies of the site's own pictures (public/img) that visitors download,
// so the running site never resizes them: public/img/hazir/<name>-<width>.<hash>.webp and their
// list, src/lib/ready-copies-list.ts. The quality is the one next/image uses (75). Run it after
// changing a picture below, and commit what it writes:
//   node scripts/ready-copies.mjs

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// 64 px: the card's colour (src/lib/color-extractor.ts); logo buttons are 64 px, 128 on a 2x screen.
// Logos are shown at most 192 px wide, photos and posters at most 800 px (both twice that on
// a 2x screen). A copy is never wider than the picture itself.
const LOGO = [64, 128, 384];
const PHOTO = [64, 640, 828, 1200, 1920];
const PICTURES = {
  "board/bckarabag.jpg": PHOTO,
  "board/dgenc.jpg": PHOTO,
  "board/dkuru.jpg": PHOTO,
  "board/mzemer.png": PHOTO,
  "board/nytopus.jpeg": PHOTO,
  "events/artlab.png": PHOTO,
  "events/bizbize.png": PHOTO,
  "events/gecekodu.png": PHOTO,
  "events/skydays.png": PHOTO,
  "events/yildizjam.png": PHOTO,
  "sites/skysec.png": LOGO,
  "sites/yildizplace.png": LOGO,
  "teams/airbeyaz.png": LOGO,
  "teams/airrenkli.png": LOGO,
  "teams/algolab.png": LOGO,
  "teams/algolabbeyaz.png": LOGO,
  "teams/chainlabbeyaz.png": LOGO,
  "teams/chainlabrenkli.png": LOGO,
  "teams/gamelabbeyaz.png": LOGO,
  "teams/gamelabrenkli.png": LOGO,
  "teams/gecekodubeyaz.png": LOGO,
  "teams/gecekodurenkli.png": LOGO,
  "teams/skysecbeyaz.png": LOGO,
  "teams/skysecrenkli.png": LOGO,
  "teams/skysis.png": LOGO,
  "teams/skysisbeyaz.png": LOGO,
  "ytulogo.png": [640],
};

const root = new URL("..", import.meta.url);
const out = new URL("public/img/hazir/", root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
sharp.concurrency(1);

const sha = (bytes, length) => createHash("sha256").update(bytes).digest("hex").slice(0, length);
const list = {};
const originals = {};
for (const [path, widths] of Object.entries(PICTURES)) {
  const original = readFileSync(new URL(`public/img/${path}`, root));
  const { width, height, orientation = 1 } = await sharp(original).metadata();
  const shown = orientation >= 5 ? height : width;
  const name = path.replace(/\.[a-z]+$/, "").replace("/", "-");
  list[path] = [];
  originals[path] = sha(original, 16);
  for (const wanted of new Set(widths.map((w) => Math.min(w, shown)))) {
    const copy = await sharp(original).rotate().resize({ width: wanted }).webp({ quality: 75 }).toBuffer();
    const file = `${name}-${wanted}.${sha(copy, 8)}.webp`;
    writeFileSync(new URL(file, out), copy);
    list[path].push([wanted, file]);
  }
}

const entries = Object.entries(list).map(
  ([path, copies]) =>
    `  ${JSON.stringify(path)}: [\n${copies.map((copy) => `    [${copy[0]}, ${JSON.stringify(copy[1])}],\n`).join("")}  ],\n`,
);
writeFileSync(
  new URL("src/lib/ready-copies-list.ts", root),
  `// Written by scripts/ready-copies.mjs. Do not edit by hand.\n\n/** Picture under public/img -> its copies under public/img/hazir, narrowest first. */\nexport const READY_COPIES: Record<string, Array<[width: number, file: string]>> = {\n${entries.join("")}};\n\n/** The picture each set of copies was made from (start of its SHA-256), for the unit test. */\nexport const ORIGINALS: Record<string, string> = ${JSON.stringify(originals, null, 2)};\n`,
);
