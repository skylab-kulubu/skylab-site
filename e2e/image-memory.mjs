// Holds the site's image to 320 MiB and asks the image optimizer for the widest copy of the
// heaviest pictures in public/img: one at a time, then all at once. Fails if the kernel
// kills the server, if a copy does not come back, or if an address that should be refused
// is not. Linux with Docker and cgroup v2 only (the PR's image-memory job):
//   node e2e/image-memory.mjs <image>

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const LIMIT = "320m";
const NAME = "skylab-site-image-memory";
const PORT = 3200;
const WIDEST = 1920;
const HEAVY = [
  "board/mzemer.png",
  "board/yacmaci.jpeg",
  "board/nytopus.jpeg",
  "board/sdincel.jpeg",
  "board/dkuru.jpg",
  "board/bckarabag.jpg",
  "board/sdemir.png",
  "sites/skysec.png",
];

const image = process.argv[2];
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const address = (url, width) =>
  `http://127.0.0.1:${PORT}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;

const id = docker(
  "run", "-d", "--name", NAME, "--memory", LIMIT, "--memory-swap", LIMIT, "-p", `${PORT}:3000`, image,
);
const cgroup = `/sys/fs/cgroup/system.slice/docker-${id}.scope`;
let peak = 0;
const sample = setInterval(() => {
  try {
    const stat = readFileSync(`${cgroup}/memory.stat`, "utf8");
    peak = Math.max(peak, Number(/^anon (\d+)/m.exec(stat)?.[1] ?? 0));
  } catch {
    // The container is gone; its state below says why.
  }
}, 10);
// Process memory only: the page cache also counts towards the limit but is given back.
const step = (name) => {
  console.log(`${name}: peak ${Math.round(peak / 2 ** 20)} MiB`);
  peak = 0;
};

const problems = [];
const ask = async (url, width, accept, expected = 200) => {
  const name = `${url} w=${width} ${accept}`;
  try {
    const response = await fetch(address(url, width), { headers: { accept }, signal: AbortSignal.timeout(60_000) });
    const bytes = (await response.arrayBuffer()).byteLength;
    if (response.status !== expected) problems.push(`${name}: ${response.status}, expected ${expected}`);
    return bytes;
  } catch (error) {
    problems.push(`${name}: ${error.cause?.code ?? error.message}`);
  }
};

try {
  for (let i = 0; ; i++) {
    const up = await fetch(`http://127.0.0.1:${PORT}/robots.txt`, { signal: AbortSignal.timeout(2_000) }).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    if (i === 60) throw new Error(`the site did not start:\n${docker("logs", NAME)}`);
    await sleep(500);
  }
  step("idle");

  // A crawler without WebP gets the picture's own type.
  for (const accept of ["image/webp", "*/*"]) {
    for (const path of HEAVY) {
      await ask(`/img/${path}`, WIDEST, accept);
      step(`${path} ${accept}`);
    }
  }
  await Promise.all(
    HEAVY.flatMap((path) => [1200, 1080, 828].map((width) => ask(`/img/${path}`, width, "image/webp"))),
  );
  step("all at once");

  await ask(`/img/${HEAVY[0]}`, 3840, "image/webp", 400);
  await ask(`/img/${HEAVY[0]}?again=1`, WIDEST, "image/webp", 400);
  await ask("/favicon.ico", WIDEST, "image/webp", 400);
  await ask("https://cdn.yildizskylab.com/files/x?again=1", WIDEST, "image/webp", 400);

  const [killed, running] = docker("inspect", "-f", "{{.State.OOMKilled}} {{.State.Running}}", NAME).split(" ");
  if (killed === "true") problems.push(`killed at the ${LIMIT} memory limit`);
  if (running !== "true") problems.push("the server is not running any more");
} finally {
  clearInterval(sample);
  docker("rm", "-f", "-v", NAME);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
