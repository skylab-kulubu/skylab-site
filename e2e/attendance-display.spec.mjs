// The attendance display (/ekran/[key]) as a projector opens it: a QR large enough for the
// back of the hall, replaced without a reload, gone once it expired, and a plain sentence
// for everything else. The stand-in core shows whatever `core()` last told it to.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const CORE = `http://127.0.0.1:${process.env.E2E_CORE_PORT ?? 48711}`;
const SCREEN = `/ekran/${fixtures.display}`;

const qr = (page) => page.getByRole("img", { name: "Yoklama QR kodu" });
const core = (request, mode) => request.post(`${CORE}/__e2e/display?mode=${mode}`);

test.beforeEach(({ request }) => core(request, "active"));

for (const [width, height, least] of [
  [1920, 1080, 648],
  [1280, 720, 432],
  [1024, 768, 461],
  [1080, 1920, 900],
]) {
  test(`${width}×${height}: the QR fills the screen's height and nothing is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(SCREEN);
    await expect(qr(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Açılış oturumu" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("Yoklama için telefonunun kamerasıyla okut")).toBeInViewport({ ratio: 1 });
    const box = await qr(page).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(least);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
    // Nothing to scroll, no cursor over the QR
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    expect(await qr(page).evaluate((node) => getComputedStyle(node).cursor)).toBe("none");
  });
}

test("a new QR takes the old one's place without a reload", async ({ page }) => {
  let loads = 0;
  page.on("load", () => (loads += 1));
  await page.goto(SCREEN);
  const first = await qr(page).getAttribute("src");
  await expect(qr(page)).not.toHaveAttribute("src", first, { timeout: 15_000 });
  expect(loads).toBe(1);
});

test("core stops answering: the last QR stays until it expires, then the screen waits and recovers", async ({ page, request }) => {
  await page.goto(SCREEN);
  await expect(qr(page)).toBeVisible();
  await core(request, "down");
  // The stand-in's QR lives 12 seconds; the question after 5 fails and leaves it there.
  await page.waitForResponse((r) => r.url().endsWith("/ekran/simdi") && r.status() === 503);
  await expect(qr(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bağlantı bekleniyor" })).toBeVisible({ timeout: 15_000 });
  await expect(qr(page)).toHaveCount(0);
  await core(request, "active");
  await expect(qr(page)).toBeVisible({ timeout: 20_000 });
});

test("an answer that is already old is not shown, and is asked again at once", async ({ page }) => {
  let asked = 0;
  await page.route("**/ekran/simdi", async (route) => {
    asked += 1;
    const response = await route.fetch();
    const body = await response.json();
    return route.fulfill({ response, json: asked === 1 ? { ...body, validMs: 0 } : body });
  });
  await page.goto(SCREEN);
  await expect(qr(page)).toBeVisible({ timeout: 4000 });
  expect(asked).toBe(2);
});

test("a picture the browser never draws does not stop the screen", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
  });
  await page.goto(SCREEN);
  const first = await qr(page).getAttribute("src");
  await expect(qr(page)).not.toHaveAttribute("src", first, { timeout: 15_000 });
});

test("after sleep an expired QR goes and a new one is asked for", async ({ page }) => {
  await page.goto(SCREEN);
  await expect(qr(page)).toBeVisible();
  // Only the wall clock went on; the page's timers and performance.now() stood still.
  await page.route("**/ekran/simdi", (route) => route.fulfill({ status: 503 }));
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 600_000;
  });
  await expect(page.getByRole("heading", { name: "Bağlantı bekleniyor" })).toBeVisible({ timeout: 2000 });
  await page.unroute("**/ekran/simdi");
  await expect(qr(page)).toBeVisible({ timeout: 15_000 });
});

for (const [mode, heading, text] of [
  ["between_sessions", "Panel", "Sıradaki oturum"],
  ["not_started", "Yoklama henüz başlamadı"],
  ["overlap_pick_needed", "Aynı anda birden çok oturum var"],
  ["ended", "Yoklama bitti"],
  ["revoked", "Bu ekran bağlantısı iptal edildi"],
  ["unknown", "Ekran bağlantısı geçerli değil"],
  ["off", "Bağlantı bekleniyor"],
]) {
  test(`${mode}: ${heading}`, async ({ page, request }) => {
    await core(request, mode);
    await page.goto(SCREEN);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    if (text) await expect(page.getByText(text)).toBeVisible();
    await expect(qr(page)).toHaveCount(0);
  });
}

test("a revoked link takes its QR off the screen at the next question", async ({ page, request }) => {
  await page.goto(SCREEN);
  await expect(qr(page)).toBeVisible();
  await core(request, "revoked");
  await expect(page.getByRole("heading", { name: "Bu ekran bağlantısı iptal edildi" })).toBeVisible({ timeout: 10_000 });
  await expect(qr(page)).toHaveCount(0);
});

test("a 404 that is not this site's own answer is a failure to try again", async ({ page }) => {
  let asked = 0;
  await page.route("**/ekran/simdi", (route) => {
    asked += 1;
    return asked === 1 ? route.fulfill({ status: 404, body: "404 page not found" }) : route.continue();
  });
  await page.goto(SCREEN);
  await expect(page.getByRole("heading", { name: "Bağlantı bekleniyor" })).toBeVisible();
  await expect(qr(page)).toBeVisible({ timeout: 15_000 });
});

test("an unknown key's 404 says so in its body", async ({ request }) => {
  await core(request, "unknown");
  const response = await request.get("/ekran/simdi", { headers: { "X-Display-Key": fixtures.display } });
  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ code: "not_found" });
});

test("a malformed key is no link, and core is not asked", async ({ page }) => {
  const asked = [];
  page.on("request", (r) => r.url().includes("/ekran/simdi") && asked.push(r.url()));
  await page.goto("/ekran/kisa");
  await expect(page.getByRole("heading", { name: "Ekran bağlantısı geçerli değil" })).toBeVisible();
  expect(asked).toEqual([]);
});

test("core's 429 reaches the page with its Retry-After", async ({ request }) => {
  await core(request, "limited");
  const response = await request.get("/ekran/simdi", { headers: { "X-Display-Key": fixtures.display } });
  expect(response.status()).toBe(429);
  expect(response.headers()["retry-after"]).toBe("17");
  expect(response.headers()["cache-control"]).toBe("no-store");
});

test("the key stays in the page's own address: no request, Referer, frame or banner carries it", async ({ page, request }) => {
  const others = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname !== SCREEN && (r.url().includes(fixtures.display) || r.headers().referer?.includes(fixtures.display))) {
      others.push(r.url());
    }
  });
  const response = await page.goto(SCREEN);
  await expect(qr(page)).toBeVisible();
  await page.waitForResponse((r) => r.url().endsWith("/ekran/simdi"), { timeout: 15_000 });
  expect(others).toEqual([]);
  await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveCount(0);
  const headers = response.headers();
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toBe("frame-ancestors 'none'");
  const answer = await request.get("/ekran/simdi", { headers: { "X-Display-Key": fixtures.display } });
  expect(await answer.text()).not.toContain("dq=");
});
