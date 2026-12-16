// Starts the site's standalone build the way the image runs it (Dockerfile): public/ and
// .next/static/ beside .next/standalone/server.js, then `node server.js`. Build it first
// with API_BASE_URL and CMS_URL pointing at the stand-in core (see playwright.config.mjs).

import { spawn } from "node:child_process";
import { cpSync, existsSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const standalone = `${root}.next/standalone`;
if (!existsSync(`${standalone}/server.js`)) {
  console.error("No standalone build: run `npm run build` first (with the e2e environment).");
  process.exit(1);
}
cpSync(`${root}public`, `${standalone}/public`, { recursive: true });
cpSync(`${root}.next/static`, `${standalone}/.next/static`, { recursive: true });

const server = spawn(process.execPath, ["server.js"], { cwd: standalone, stdio: "inherit", env: process.env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
