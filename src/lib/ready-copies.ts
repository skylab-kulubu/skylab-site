// Which small copy of a picture a visitor downloads, for pictures whose copies already exist:
// no request then makes the server resize an original (src/components/ui/ReadyImage.tsx).
//
// The site's own pictures (public/img) have theirs under public/img/hazir, made by
// scripts/ready-copies.mjs. A picture an editor uploads gets its copies from core, on the CDN
// (src/lib/core-media.ts). Any other picture has none and goes through next/image's optimizer
// as before.
import { READY_COPIES } from "./ready-copies-list.ts";

export type ReadyCopy = { width: number; url: string };

const CDN_FILES = /^https:\/\/cdn\.yildizskylab\.com\/((?:files|images)\/[0-9a-f-]{36})$/;

// The address of a picture's `page` copy; its `card` copy is next to it, with the same ending.
const CORE_PAGE_COPY =
  /^(https:\/\/(?:sandbox-)?cdn\.yildizskylab\.com\/images\/[0-9a-f-]{36})\/page(\.(?:jpg|png))$/;

// The first CMS content was filled with the site's own pictures, so these CDN originals are
// the files in public/img. A picture an editor uploads gets a new address and is not here.
const SAME_PICTURE: Record<string, string> = {
  "files/104df0ea-bc12-4154-aa84-a15aef8b992a": "teams/skysis.png",
  "files/1620886e-a4ed-41a2-a08c-b795e45a512b": "teams/mobilabrenkli.svg",
  "files/18241dc7-9c06-4f98-a131-d531092869fe": "board/nytopus.jpeg",
  "files/1cec6a71-66ad-4739-8211-77133e196037": "events/gecekodu.png",
  "files/21c11a81-c4d0-4c69-b2ec-4b1bfe407d08": "teams/gamelabrenkli.png",
  "files/24f340da-2b78-4dac-b006-bc9db12c94b7": "events/artlab.png",
  "files/279d20b0-7478-4bae-acef-0729d347774d": "teams/chainlabbeyaz.png",
  "files/2d39cf72-5188-40fd-80c6-61a0151b6a02": "teams/gamelabbeyaz.png",
  "files/47157bf1-f9df-49b2-bfe1-21db37876ccf": "teams/airrenkli.png",
  "files/49071685-e6f0-44dd-8e19-e059b2ebcdb2": "teams/skysisbeyaz.png",
  "files/50497d49-2880-4a4d-acb2-373414cf6bec": "teams/algolabbeyaz.png",
  "files/5525b877-48b0-45fc-b3c2-d4b5b166a325": "teams/weblablogobeyaz.svg",
  "files/5cbfd494-df30-47e3-909a-89e70ad80a21": "board/mzemer.png",
  "files/5d13d69e-7b32-4a17-b021-42cde9cebadc": "teams/algolab.png",
  "files/6597178e-804e-4714-a392-c85af5ab485a": "teams/mobilabbeyaz.svg",
  "files/69b5f0f4-6ef4-48d7-adf9-8b6f53bc8480": "events/skydays.png",
  "files/745cf326-2a90-4014-92a9-4afbf3cd628a": "teams/skysecbeyaz.png",
  "files/781c3acf-de61-48cc-a71e-cf40c94df316": "sites/skysec.png",
  "files/78e9450c-2f77-4b73-b23a-5fec7bc31aaa": "board/dgenc.jpg",
  "files/8c091210-1725-4c0b-be8c-90490c396baf": "board/dkuru.jpg",
  "files/91c55b7e-d7e2-4b07-bcd2-273095b7427f": "events/yildizjam.png",
  "files/9d2dbfb7-244d-44d3-88c6-7bfdf4ef7c2a": "board/bckarabag.jpg",
  "files/a936c6f7-467c-4c91-923e-1f640a70b990": "teams/chainlabrenkli.png",
  "files/a9e589f7-e6da-416c-ac03-59663ea737ef": "teams/gecekodubeyaz.png",
  "files/b0147645-1b9a-4331-988d-e2bdeb928133": "teams/airbeyaz.png",
  "files/cea7d2e3-a37c-4b65-b32f-03e24bdd3e18": "events/bizbize.png",
  "files/d4e15138-7dbb-4fb5-a8ff-da17d6d78510": "teams/skysecrenkli.png",
  "files/d9580f3b-c6c8-4066-8420-0c95a88e0681": "teams/gecekodurenkli.png",
  "files/d9764a00-e840-448b-ad4d-c06834a21ded": "teams/weblablogorenkli.svg",
  "images/f81fbf39-edcc-4f3b-9dd3-e2ad52223778": "sites/yildizplace.png",
};

/** The picture's ready copies, narrowest first; null when it has none. */
export function readyCopies(src: string): ReadyCopy[] | null {
  const core = CORE_PAGE_COPY.exec(src);
  // Core counts the longer side: an upright picture's copies are narrower than this.
  if (core) return [{ width: 400, url: `${core[1]}/card${core[2]}` }, { width: 1200, url: src }];
  const own = src.startsWith("/img/")
    ? src.slice("/img/".length)
    : SAME_PICTURE[CDN_FILES.exec(src)?.[1] ?? ""];
  if (!own) return null;
  // An SVG scales itself.
  if (own.endsWith(".svg")) return [{ width: Infinity, url: `/img/${own}` }];
  if (!Object.hasOwn(READY_COPIES, own)) return null;
  return READY_COPIES[own].map(([width, file]) => ({ width, url: `/img/hazir/${file}` }));
}

/** The narrowest copy that fills `width` pixels, or the widest there is. */
export function copyFor(copies: ReadyCopy[], width: number): string {
  return (copies.find((copy) => copy.width >= width) ?? copies[copies.length - 1]).url;
}
