// Temporary: where the ticket's second "Ortak düzenleyen" comes from while the CMS is not asked.
import { test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const CORE = `http://127.0.0.1:${process.env.E2E_CORE_PORT ?? 48711}`;

for (const mode of ["down", "up"]) {
  test(`copies of the ticket, CMS ${mode}`, async ({ page, request }) => {
    await request.post(`${CORE}/__e2e/cms?mode=${mode}`);
    if (mode === "up") await page.waitForTimeout(11_000);
    await page.addInitScript(() => {
      window.seenCopies = [];
      let before = "";
      const look = () => {
        const copies = [...document.querySelectorAll("span")]
          .filter((span) => span.textContent.startsWith("Ortak düzenleyen"))
          .map((span) => {
            const hidden = span.closest("[hidden]");
            return `${span.closest("main") ? "main" : "outside"} ${span.checkVisibility() ? "VISIBLE" : "not drawn"} ${hidden ? hidden.cloneNode(false).outerHTML : ""}`;
          });
        const now = JSON.stringify(copies);
        if (now !== before) window.seenCopies.push(`${Math.round(performance.now())} ms ${now}`);
        before = now;
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
    });
    for (let visit = 0; visit < 6; visit += 1) {
      await page.goto(`/bilet/${fixtures.ticket.coOrganized}`);
      await page.waitForTimeout(1_500);
      const seen = await page.evaluate(() => ({
        copies: window.seenCopies,
        session: performance.getEntriesByType("resource").filter((r) => r.name.includes("/api/auth/session")).map((r) => Math.round(r.responseEnd)),
        reveal: String(window.$RC),
        batch: String(window.$RV),
      }));
      console.log(`COPIES ${mode} ${visit} session=${seen.session} ${seen.copies.join(" | ")}`);
      if (visit === 0) console.log(`COPIES runtime ${seen.reveal} ${seen.batch}`);
    }
    await request.post(`${CORE}/__e2e/cms?mode=up`);
  });
}
