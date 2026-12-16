// The site's own pictures come from their ready copies (src/lib/ready-copies.ts): the
// browser asks the server to resize none of them, and still gets the picture when a copy
// does not load.

import { expect, test } from "@playwright/test";

const footerLogo = (page) => page.getByAltText("Yıldız Teknik Üniversitesi");
const shown = (logo) => expect.poll(() => logo.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

test("the home page's footer logo is a ready copy, kept by the browser", async ({ page, request }) => {
  const resized = [];
  page.on("request", (req) => {
    if (req.url().includes("/_next/image") && req.url().includes("ytulogo")) resized.push(req.url());
  });
  await page.goto("/");
  await footerLogo(page).scrollIntoViewIfNeeded();
  await shown(footerLogo(page));
  const src = await footerLogo(page).evaluate((img) => new URL(img.currentSrc).pathname);
  expect(src).toMatch(/^\/img\/hazir\/ytulogo-640\.[0-9a-f]{8}\.webp$/);
  expect(resized).toEqual([]);

  const copy = await request.get(src);
  expect(copy.headers()["content-type"]).toBe("image/webp");
  expect(copy.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  // Image search may list a copy, not the original next to it.
  expect(copy.headers()["x-robots-tag"]).toBeUndefined();
  expect((await request.get("/img/ytulogo.png")).headers()["x-robots-tag"]).toBe("noindex");
});

test("a copy that does not load falls back to the image optimizer", async ({ page }) => {
  await page.route("**/img/hazir/**", (route) => route.abort());
  await page.goto("/");
  await footerLogo(page).scrollIntoViewIfNeeded();
  await expect(footerLogo(page)).toHaveAttribute("src", /\/_next\/image\?url=%2Fimg%2Fytulogo\.png/);
  await shown(footerLogo(page));
});
