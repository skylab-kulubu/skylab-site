// The "Ortak düzenleyen" line under the organizer, on the ticket and on a certificate's
// verification page: there when core sends coOrganizerNames, absent otherwise, and with
// several long names it wraps inside a phone's width.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const PAGES = [
  {
    name: "ticket",
    withNames: `/bilet/${fixtures.ticket.coOrganized}`,
    without: `/bilet/${fixtures.ticket.atDoor}`,
    ready: (page) => page.locator('img[alt="Bilet QR kodu"]').first(),
  },
  {
    name: "certificate",
    withNames: `/sertifika/${fixtures.certificate.coOrganized}`,
    without: `/sertifika/${fixtures.certificate.valid}`,
    ready: (page) => page.getByText("Geçerli sertifika"),
  },
];

test.use({ reducedMotion: "reduce", viewport: { width: 360, height: 780 } });

for (const { name, withNames, without, ready } of PAGES) {
  test(`${name}: the co-organizers are named and fit a phone`, async ({ page }) => {
    await page.goto(withNames);
    await expect(ready(page)).toBeVisible();
    // While the ticket streams in, React keeps a hidden copy outside <main> for a moment.
    const main = page.getByRole("main");
    await expect(main.getByText("Ortak düzenleyen")).toBeVisible();

    const names = main.getByText(fixtures.coOrganizerNames);
    await expect(names).toBeVisible();
    const box = await names.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test(`${name}: no line without co-organizers`, async ({ page }) => {
    await page.goto(without);
    await expect(ready(page)).toBeVisible();
    await expect(page.getByText("Ortak düzenleyen")).toHaveCount(0);
  });
}
