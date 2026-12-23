// A competition's table (/yarisma/[slug]) and a series' (/seri/[slug]) in each state core
// shows them, against the stand-in core: what the page says, that an open page follows the
// table, that core is spared, and that nothing leaves a phone's width.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const CORE = `http://127.0.0.1:${process.env.E2E_CORE_PORT ?? 48711}`;
const { competition, series } = fixtures;

// Sets the changing competition and answers how often core was asked for it before.
async function setTable(request, mode) {
  return (await (await request.post(`${CORE}/__e2e/table?mode=${mode}`)).json()).reads;
}

const STATES = [
  { slug: competition.live, label: "Canlı", text: /anında dondurulacak/, refreshed: true, rows: 6 },
  { slug: competition.frozen, label: "Donmuş tablo", text: /^Tablonun \d+ \S+ \d{4} \d\d\.\d\d anındaki hâli/, rows: 6 },
  { slug: competition.ended, label: "Sonuç bekleniyor", text: /sonuç henüz ilan edilmedi/, rows: 6 },
  { slug: competition.published, label: "İlan edilen sonuç", text: /tarihinde ilan edildi/, rows: 5 },
];

for (const { slug, label, text, refreshed = false, rows } of STATES) {
  test(`${label}: the page says what the table is`, async ({ page }) => {
    const response = await page.goto(`/yarisma/${slug}`);
    expect(response.status()).toBe(200);
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();
    // A table that stands still shows no time of reading: it would suggest something changed
    await expect(page.getByText(/^Son yenileme \d\d\.\d\d\.\d\d$/)).toHaveCount(refreshed ? 1 : 0);
    const table = page.getByRole("table", { name: "Örnek Algoritma Yarışması puan tablosu" });
    await expect(table.getByRole("row")).toHaveCount(rows + 1);
    await expect(table.getByText("Gizli yarışmacı", { exact: true })).toBeVisible();
    await expect(table.getByText("Silinmiş kullanıcı")).toBeVisible();
  });
}

test("nothing to show is a 404, core out of reach is not", async ({ page }) => {
  for (const slug of [competition.unknown, "Buyuk-Harf", "a--b"]) {
    const response = await page.goto(`/yarisma/${slug}`);
    expect(response.status(), slug).toBe(404);
    await expect(page.getByRole("heading", { name: "Gösterilecek bir sonuç yok" })).toBeVisible();
  }
  await page.goto(`/yarisma/${competition.down}`);
  await expect(page.getByRole("heading", { name: "Sonuçlar şu an okunamıyor" })).toBeVisible();
  await page.goto(`/seri/${series.down}`);
  await expect(page.getByRole("heading", { name: "Puan tablosu şu an okunamıyor" })).toBeVisible();
  for (const path of ["/seri/ornek-yok", `/seri/${series.slug}?donem=yok`, `/seri/${series.slug}?yil=2026`]) {
    expect((await page.goto(path)).status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "Gösterilecek bir seri yok" })).toBeVisible();
  }
});

test("an open page follows the table without a reload, and leaves it when it is closed", async ({ page, request }) => {
  await setTable(request, "live");
  await page.clock.install();
  await page.goto(`/yarisma/${competition.changing}`);
  await expect(page.getByText("Canlı", { exact: true })).toBeVisible();
  await page.evaluate(() => (window.sameDocument = true));
  // The page's timers run ahead; the site's copy of the table is five real seconds old at most.
  const comes = (locator) =>
    expect(async () => {
      await page.clock.runFor(60_000);
      await expect(locator).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });

  await setTable(request, "frozen");
  await comes(page.getByText("Donmuş tablo"));
  // Core out of reach: the table on the screen stays, and the page says it is not current
  await setTable(request, "ended");
  await comes(page.getByText("Sonuç bekleniyor"));
  await setTable(request, "down");
  await comes(page.getByText("Tablo şu an yenilenemiyor"));
  await expect(page.getByRole("table").getByText("Deniz Örnek")).toBeVisible();
  await setTable(request, "ended");
  await expect(async () => {
    await page.clock.runFor(60_000);
    await expect(page.getByText("Tablo şu an yenilenemiyor")).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  expect(await page.evaluate(() => window.sameDocument)).toBe(true);

  await setTable(request, "gone");
  await comes(page.getByRole("heading", { name: "Gösterilecek bir sonuç yok" }));
});

test("a published result on the screen is corrected, and goes when it is withdrawn", async ({ page, request }) => {
  await setTable(request, "published");
  await page.clock.install();
  // What the test before left in the site's memory is a few seconds old at most
  await expect(async () => {
    await page.goto(`/yarisma/${competition.changing}`);
    await expect(page.getByText(/tarihinde ilan edildi\.$/)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.evaluate(() => (window.sameDocument = true));

  await setTable(request, "corrected");
  await expect(async () => {
    await page.clock.runFor(300_000);
    await expect(page.getByText(/yeniden ilan edildi \(2\. sürüm\)/)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  expect(await page.evaluate(() => window.sameDocument)).toBe(true);

  // Withdrawn: back at the tab the reader does not wait for the five minutes
  await setTable(request, "gone");
  await expect(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("heading", { name: "Gösterilecek bir sonuç yok" })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
});

test("many readers are a read of core or two, and an unchanged table is an empty 304", async ({ request }) => {
  await setTable(request, "live");
  // Longer than the stand-in's max-age and a kept failure, whatever the test before left
  await new Promise((resolve) => setTimeout(resolve, 10_500));
  await setTable(request, "live");
  const path = `/yarisma/${competition.changing}/tablo`;
  const answers = await Promise.all(Array.from({ length: 60 }, () => request.get(path)));
  expect(answers.map((answer) => answer.status())).toEqual(Array(60).fill(200));
  expect(await setTable(request, "live")).toBeLessThanOrEqual(2);

  const { etag, "cache-control": caching, "x-read-at": readAt } = answers[0].headers();
  expect(caching).toBe("no-cache");
  expect(Math.abs(Date.now() - Number(readAt))).toBeLessThan(30_000);
  const frozen = await request.get(`/yarisma/${competition.published}/tablo`);
  const again = await request.get(`/yarisma/${competition.published}/tablo`, { headers: { "if-none-match": frozen.headers().etag } });
  expect(etag).toBeTruthy();
  expect(again.status()).toBe(304);
  expect((await request.get(`/yarisma/${competition.unknown}/tablo`)).status()).toBe(404);
  expect((await request.get(`/yarisma/${competition.down}/tablo`)).status()).toBe(503);
});

test("the tables stay out of search results", async ({ request }) => {
  for (const path of [`/yarisma/${competition.published}`, `/yarisma/${competition.published}/tablo`, `/yarisma/${competition.unknown}`, `/seri/${series.slug}`]) {
    expect((await request.get(path)).headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
});

test("a series: the keyboard picks a period and opens a round", async ({ page }) => {
  await page.goto(`/seri/${series.slug}`);
  const tabs = page.getByRole("navigation", { name: "Dönem ve yıl" });
  await expect(tabs.getByRole("link", { name: "2026 Güz" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("15 Eylül 2026 – 31 Ocak 2027.")).toBeVisible();

  await tabs.getByRole("link", { name: "2026 Güz" }).focus();
  await page.keyboard.press("Tab");
  await expect(tabs.getByRole("link", { name: "2026 Bahar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "2026 Bahar" })).toBeVisible();
  await expect(page.getByRole("table").getByText("Ece Deneme")).toBeVisible();

  // Core has no list of a year's rounds, so the page has none either
  await page.goto(`/seri/${series.slug}?yil=${series.season}`);
  await expect(page.getByRole("heading", { name: "2026-2027 yılı" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Yarışmalar", exact: true })).toHaveCount(0);

  await page.goto(`/seri/${series.slug}`);
  await page.getByRole("link", { name: "Örnek Hafta 2" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("İlan edilen sonuç")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });
  for (const path of [
    ...Object.values(competition).filter((slug) => slug !== competition.changing).map((slug) => `/yarisma/${slug}`),
    `/seri/${series.slug}`,
    `/seri/${series.empty}`,
  ]) {
    test(`${path} fits the width`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll('[role="table"] *')].filter((el) => el.getBoundingClientRect().right > 375 || el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map((el) => el.outerHTML.slice(0, 120)),
      );
      expect(outside).toEqual([]);
    });
  }
});
