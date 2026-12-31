// Accessibility of the built site with axe-core: WCAG 2.0, 2.1 and 2.2 at levels A and AA,
// in Chromium, on every page a visitor reaches and the states that matter (a wrong serial,
// a guest with no registration at the door, a cancelled ticket, a 404).
//
// One theme: the site has no theme switch and is always dark, but for the light one of the
// two pages a projector shows (/ekran and /yarisma with ?tema=acik); the skylcn-ui pages
// (/kapi, /sertifika, /bilet) fix data-theme="dark" (README, test/skylcn-scope.test.mjs).
// Pages render with reduced motion, so content that animates in is all on screen when
// axe reads it.
//
// A violation the site cannot fix without a design decision is listed in KNOWN, one entry
// per page, rule and element, with the reason; anything else fails the test. No rule is
// switched off for the whole site.

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Each is the site's look (a colour, a size, the logo's name), so Kaan's to change; the
// entry goes when he does. An element is named by a piece of its HTML: axe's selector for
// it changes with the page around it (and CSS modules add a build hash).
/** @type {{ page: string, rule: string, html: string, reason: string }[]} */
const KNOWN = [
  {
    page: "home",
    rule: "color-contrast",
    html: ">Kaydır</span>",
    reason: "the hero's 'Kaydır' hint is white at 30 % on the dark hero",
  },
  {
    page: "home",
    rule: "label-content-name-mismatch",
    html: 'aria-label="SKY LAB ana sayfa"',
    reason: "the logo writes its letters one by one with a spacer, so its text reads 'SKYLAB', not the label's 'SKY LAB'",
  },
  {
    page: "ticket at the door (QR side)",
    rule: "color-contrast",
    html: 'class="TicketCard_venue__',
    reason: "the venue line is white at 82 % over the event's cover",
  },
  {
    page: "ticket at the door (QR side)",
    rule: "color-contrast",
    html: 'class="TicketCard_code__',
    reason: "the ticket code under the QR is white at 82 % over the event's cover",
  },
  {
    page: "ticket at the door (QR side)",
    rule: "target-size",
    html: ">PDF’i indir</a>",
    reason: "'PDF’i indir' is a text link under 24 px high",
  },
  {
    page: "ticket at the door (QR side)",
    rule: "target-size",
    html: ">Haritada aç</a>",
    reason: "'Haritada aç' is a text link under 24 px high",
  },
];

const visible = (locator) => locator.first().waitFor({ state: "visible" });

// Reduced motion does not stop every transition (a reveal on scroll, a fade-in after a
// state change), and axe reads colours mid-fade as they are at that instant. Before axe
// reads the page: fonts loaded, every finite transition and animation at its end, the
// endless ones (a glow, a marquee) paused where they are.
async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (let round = 0; round < 3; round += 1) {
      for (const animation of document.getAnimations()) {
        const { iterations } = animation.effect?.getComputedTiming() ?? {};
        if (iterations === Infinity) animation.pause();
        else animation.finish();
      }
      // Finishing one can start another (a reveal's children, a delayed step)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
  });
}

const PAGES = [
  {
    name: "home",
    path: "/",
    ready: async (page) => {
      await visible(page.locator("footer"));
      // Bring every section into view once, so what reveals itself on scroll is drawn.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        window.scrollTo(0, 0);
      });
    },
  },
  {
    name: "certificate lookup",
    path: "/sertifika",
    ready: (page) => visible(page.getByRole("heading", { name: "Sertifika doğrula" })),
  },
  {
    name: "certificate lookup, malformed serial",
    path: "/sertifika",
    ready: async (page) => {
      await page.getByLabel("Sertifika numarası").fill("SKY-26-1001");
      await page.getByRole("button", { name: "Doğrula" }).click();
      await visible(page.getByText("Geçerli bir sertifika numarası girin."));
    },
  },
  {
    name: "valid certificate",
    path: `/sertifika/${fixtures.certificate.valid}`,
    ready: (page) => visible(page.getByText("Geçerli sertifika")),
  },
  {
    name: "revoked certificate",
    path: `/sertifika/${fixtures.certificate.revoked}`,
    ready: (page) => visible(page.getByText("İptal edilmiş sertifika")),
  },
  {
    name: "unknown certificate",
    path: `/sertifika/${fixtures.certificate.unknown}`,
    ready: (page) => visible(page.getByText("Sertifika bulunamadı")),
  },
  {
    name: "ticket at the door (QR side)",
    path: `/bilet/${fixtures.ticket.atDoor}`,
    ready: (page) => visible(page.locator('img[alt="Bilet QR kodu"]')),
  },
  {
    name: "ticket before the event (cover side)",
    path: `/bilet/${fixtures.ticket.later}`,
    ready: (page) => visible(page.getByText("Örnek Atölye")),
  },
  {
    name: "cancelled ticket",
    path: `/bilet/${fixtures.ticket.cancelled}`,
    ready: (page) => visible(page.getByText("Örnek Atölye")),
  },
  {
    name: "unknown ticket",
    path: `/bilet/${fixtures.ticket.unknown}`,
    ready: (page) => visible(page.getByText("Bilet bulunamadı")),
  },
  {
    name: "door, e-mail form",
    path: `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`,
    ready: (page) => visible(page.getByLabel("E-posta adresiniz")),
  },
  {
    name: "door, ticket of this device",
    path: `/bilet/${fixtures.ticket.atDoor}`,
    ready: async (page) => {
      await page.waitForFunction(() => localStorage.getItem("skylab.kapi.bilet.v1"));
      await page.goto(`/kapi/${fixtures.session}?dq=${fixtures.doorToken}`);
      await visible(page.getByRole("button", { name: "Deniz Ö. olarak giriş yap" }));
    },
  },
  {
    name: "door, no registration for the e-mail",
    path: `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`,
    ready: async (page) => {
      await page.getByLabel("E-posta adresiniz").fill("misafir@gmial.com");
      await page.getByRole("button", { name: "Girişimi yap" }).click();
      await visible(page.getByText("Bu etkinlikte biletiniz yok"));
    },
  },
  {
    name: "door, opened without the QR",
    path: `/kapi/${fixtures.session}`,
    ready: (page) => visible(page.getByText("Ekrandaki QR kodu okutun")),
  },
  {
    name: "attendance display",
    path: `/ekran/${fixtures.display}`,
    ready: (page) => visible(page.getByRole("img", { name: "Yoklama QR kodu" })),
  },
  {
    name: "attendance display, light",
    path: `/ekran/${fixtures.display}?tema=acik`,
    ready: (page) => visible(page.getByRole("img", { name: "Yoklama QR kodu" })),
  },
  {
    name: "attendance display, unknown link",
    path: "/ekran/kisa",
    ready: (page) => visible(page.getByRole("heading", { name: "Ekran bağlantısı geçerli değil" })),
  },
  {
    name: "live table",
    path: `/yarisma/${fixtures.competition.live}`,
    ready: (page) => visible(page.getByText("Canlı", { exact: true })),
  },
  {
    name: "live table, light",
    path: `/yarisma/${fixtures.competition.live}?tema=acik`,
    ready: (page) => visible(page.getByText("Canlı", { exact: true })),
  },
  {
    name: "live table without a score",
    path: `/yarisma/${fixtures.competition.empty}`,
    ready: (page) => visible(page.getByText("Henüz puan yok")),
  },
  {
    name: "frozen table",
    path: `/yarisma/${fixtures.competition.frozen}`,
    ready: (page) => visible(page.getByText("Donmuş tablo")),
  },
  {
    name: "frozen table, light",
    path: `/yarisma/${fixtures.competition.frozen}?tema=acik`,
    ready: (page) => visible(page.getByText("Donmuş tablo")),
  },
  {
    name: "ended, result awaited",
    path: `/yarisma/${fixtures.competition.ended}`,
    ready: (page) => visible(page.getByText("Sonuç bekleniyor")),
  },
  {
    name: "ended, result awaited, light",
    path: `/yarisma/${fixtures.competition.ended}?tema=acik`,
    ready: (page) => visible(page.getByText("Sonuç bekleniyor")),
  },
  {
    name: "published result",
    path: `/yarisma/${fixtures.competition.published}`,
    ready: (page) => visible(page.getByText("İlan edilen sonuç")),
  },
  {
    name: "published result, light",
    path: `/yarisma/${fixtures.competition.published}?tema=acik`,
    ready: (page) => visible(page.getByText("İlan edilen sonuç")),
  },
  {
    name: "no table to show",
    path: `/yarisma/${fixtures.competition.unknown}`,
    ready: (page) => visible(page.getByRole("heading", { name: "Gösterilecek bir sonuç yok" })),
  },
  {
    name: "series",
    path: `/seri/${fixtures.series.slug}`,
    ready: (page) => visible(page.getByRole("heading", { name: "Örnek Haftalık Yarışmalar" })),
  },
  {
    name: "404",
    path: "/boyle-bir-sayfa-yok",
    ready: (page) => page.waitForLoadState("load"),
  },
];

test.use({ reducedMotion: "reduce" });

for (const { name, path, ready } of PAGES) {
  test(`${name}: no WCAG 2.2 AA violations`, async ({ page }, testInfo) => {
    await page.goto(path);
    await ready(page);
    await settle(page);

    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    const known = KNOWN.filter((entry) => entry.page === name);
    const unexpected = [];
    const matched = new Set();
    for (const violation of results.violations) {
      for (const node of violation.nodes) {
        const target = node.target.join(" ");
        const entry = known.find((k) => k.rule === violation.id && node.html.includes(k.html));
        if (entry) matched.add(entry);
        else unexpected.push(`${violation.id} [${violation.impact}] ${violation.help}\n    ${target}\n    ${node.html.slice(0, 200)}`);
      }
    }
    for (const entry of known.filter((k) => !matched.has(k))) {
      // Fixed, or the element changed: the entry can go.
      testInfo.annotations.push({ type: "known violation not seen", description: `${entry.rule} ${entry.html}` });
    }
    await testInfo.attach("axe.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
    expect(unexpected, `axe: ${path}\n  ${unexpected.join("\n  ")}`).toEqual([]);
  });
}
