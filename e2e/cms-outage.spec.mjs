// The CMS hangs or is down: every page still opens. The root layout reads the CMS for all of
// them, and a hall full of people opens the door page and their tickets at the same time.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const CORE = `http://127.0.0.1:${process.env.E2E_CORE_PORT ?? 48711}`;
const cms = (request, mode) => request.post(`${CORE}/__e2e/cms?mode=${mode}`);

const PAGES = [
  ["the ticket", `/bilet/${fixtures.ticket.atDoor}`, (page) => page.locator('img[alt="Bilet QR kodu"]')],
  ["the door", `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`, (page) => page.getByLabel("E-posta adresiniz")],
  ["the certificate", `/sertifika/${fixtures.certificate.valid}`, (page) => page.getByText("Geçerli sertifika")],
  ["the attendance display", `/ekran/${fixtures.display}`, (page) => page.getByRole("img", { name: "Yoklama QR kodu" })],
  ["the home page", "/", (page) => page.getByRole("heading")],
];

test.beforeEach(({ request }) => request.post(`${CORE}/__e2e/display?mode=active`));
test.afterEach(({ request }) => cms(request, "up"));

for (const mode of ["hang", "down"]) {
  for (const [name, path, content] of PAGES) {
    test(`the CMS ${mode === "hang" ? "never answers" : "answers 503"}: ${name} opens`, async ({ page, request }) => {
      await cms(request, mode);
      // The site waits 3 seconds for the CMS (then not at all for 10 seconds); without a limit this would run into the timeout.
      const response = await page.goto(path, { waitUntil: "commit", timeout: 15_000 });
      expect(response.status()).toBe(200);
      await expect(content(page).first()).toBeVisible();
    });
  }
}
