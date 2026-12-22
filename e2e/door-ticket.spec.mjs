// The door page with the ticket this device opened before: one tap instead of the e-mail,
// and the plain e-mail form whenever there is no such ticket.

import { expect, test } from "@playwright/test";

import { fixtures } from "./fixtures.mjs";

const DOOR = `/kapi/${fixtures.session}?dq=${fixtures.doorToken}`;
const TICKET_MEMORY = "skylab.kapi.bilet.v1";

const oneTap = (page) => page.getByRole("button", { name: "Deniz Ö. olarak giriş yap" });
const emailField = (page) => page.getByLabel("E-posta adresiniz");
const saved = (page) => page.evaluate((key) => localStorage.getItem(key), TICKET_MEMORY);

async function openTicket(page, key = fixtures.ticket.atDoor) {
  await page.goto(`/bilet/${key}`);
  await expect.poll(() => saved(page)).toContain(key);
}

// The bodies the page posts to core's check-in.
function checkIns(page) {
  const bodies = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/check-in/guest")) bodies.push(request.postDataJSON());
  });
  return bodies;
}

test.use({ reducedMotion: "reduce", viewport: { width: 375, height: 812 } });

test("the ticket opened on this device checks in with one tap", async ({ page }) => {
  const bodies = checkIns(page);
  await openTicket(page);
  expect(await saved(page)).not.toContain("Örnek"); // the shortened name only
  await page.goto(DOOR);
  await expect(oneTap(page)).toBeVisible();
  await expect(emailField(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(new RegExp(`dq=|${fixtures.ticket.atDoor}`));
  await oneTap(page).click();
  await expect(page.getByText("Deniz Ö. olarak girişiniz alındı")).toBeVisible();
  expect(bodies).toEqual([{ ticketKey: fixtures.ticket.atDoor, doorToken: fixtures.doorToken }]);
});

test("Başka biriyim deletes the ticket and shows the e-mail form", async ({ page }) => {
  await openTicket(page);
  await page.goto(DOOR);
  await page.getByRole("button", { name: "Başka biriyim" }).click();
  await expect(emailField(page)).toBeFocused();
  expect(await saved(page)).toBeNull();
  await page.goto(DOOR);
  await expect(emailField(page)).toBeVisible();
  await expect(oneTap(page)).toHaveCount(0);
});

test("Başka biriyim offers the remembered e-mail when there is one", async ({ page }) => {
  await page.goto(DOOR);
  await emailField(page).fill(fixtures.guestEmail);
  await page.getByRole("button", { name: "Girişimi yap" }).click();
  await expect(page.getByText("Girişiniz alındı")).toBeVisible();
  await openTicket(page);
  await page.goto(DOOR);
  await page.getByRole("button", { name: "Başka biriyim" }).click();
  await expect(page.getByRole("button", { name: `${fixtures.guestEmail} ile katıl` })).toBeFocused();
  await expect(emailField(page)).toHaveCount(0);
  expect(await saved(page)).toBeNull();
});

for (const [name, session] of [
  ["core fails to name the Event", fixtures.doors.dayFails],
  ["core names the Event too late", fixtures.doors.daySlow],
  ["the door is another Event's", fixtures.doors.otherEvent],
]) {
  test(`${name}: the e-mail form comes, and the ticket stays on the device`, async ({ page }) => {
    await openTicket(page);
    await page.goto(`/kapi/${session}?dq=${fixtures.doorToken}`);
    await expect(page.getByRole("heading", { name: "Açılış oturumu" })).toBeVisible();
    await expect(emailField(page)).toBeVisible();
    await expect(oneTap(page)).toHaveCount(0);
    expect(await saved(page)).toContain(fixtures.ticket.atDoor);
  });
}

test("a ticket core refuses is deleted and the e-mail form takes over", async ({ page }) => {
  await openTicket(page, fixtures.ticket.coOrganized); // the stand-in's door does not take it
  await page.goto(DOOR);
  await oneTap(page).click();
  await expect(page.getByText("Bu biletle giriş alınamadı")).toBeVisible();
  await expect(emailField(page)).not.toHaveAttribute("aria-invalid", "true");
  expect(await saved(page)).toBeNull();
});

test("without the door QR's token the ticket is neither offered nor sent", async ({ page }) => {
  const bodies = checkIns(page);
  await openTicket(page);
  await page.goto(`/kapi/${fixtures.session}`);
  await expect(page.getByText("Ekrandaki QR kodu okutun")).toBeVisible();
  await expect(oneTap(page)).toHaveCount(0);
  expect(bodies).toEqual([]);
});

test("a cancelled ticket's page takes the ticket off the device", async ({ page }) => {
  await openTicket(page);
  await page.evaluate(
    ([memory, from, to]) => localStorage.setItem(memory, localStorage.getItem(memory).replace(from, to)),
    [TICKET_MEMORY, fixtures.ticket.atDoor, fixtures.ticket.cancelled],
  );
  await page.goto(`/bilet/${fixtures.ticket.cancelled}`);
  await expect.poll(() => saved(page)).toBeNull();
});

test("an e-mail check-in is still offered as one tap, and Bu cihazda unut deletes it", async ({ page }) => {
  const bodies = checkIns(page);
  await page.goto(DOOR);
  await emailField(page).fill(fixtures.guestEmail);
  await page.getByRole("button", { name: "Girişimi yap" }).click();
  await expect(page.getByText("Girişiniz alındı")).toBeVisible();
  expect(bodies).toEqual([{ email: fixtures.guestEmail, doorToken: fixtures.doorToken }]);
  await page.goto(DOOR);
  await expect(page.getByRole("button", { name: `${fixtures.guestEmail} ile katıl` })).toBeVisible();
  await page.getByRole("button", { name: "Bu cihazda unut" }).click();
  await expect(emailField(page)).toBeVisible();
});

test("with storage blocked both pages work and the door shows the form", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto(`/bilet/${fixtures.ticket.atDoor}`);
  await expect(page.locator('img[alt="Bilet QR kodu"]').first()).toBeVisible();
  await page.goto(DOOR);
  await emailField(page).fill(fixtures.guestEmail);
  await page.getByRole("button", { name: "Girişimi yap" }).click();
  await expect(page.getByText("Girişiniz alındı")).toBeVisible();
  expect(errors).toEqual([]);
});

test("without a ticket the page says so and links the sign-up core names", async ({ page }) => {
  await page.goto(DOOR);
  await emailField(page).fill("misafir@example.com");
  await page.getByRole("button", { name: "Girişimi yap" }).click();
  await expect(page.getByText("Bu etkinlikte biletiniz yok")).toBeVisible();
  const signUp = page.getByRole("link", { name: "Kayıt ol" });
  await expect(signUp).toHaveAttribute("href", "https://forms.example/ornek-atolye");
  await expect(signUp).toHaveAttribute("rel", "noopener noreferrer");
});
