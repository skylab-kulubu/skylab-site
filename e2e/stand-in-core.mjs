// A stand-in for core and the CMS, for the browser tests (e2e/). The site is built with
// API_BASE_URL and CMS_URL pointing here, so its server reads the home page's rosters,
// tickets, certificates and the door's Session from this process, and the door page's
// browser posts its check-in here. Every person and event below is made up.
//
// It also records the Referer of each request the browser makes to it, so a test can
// check that a page whose address is a secret (a ticket key, a door token) never sends it.
//
//   node e2e/stand-in-core.mjs        (port: E2E_CORE_PORT, default 48711)

import { createServer } from "node:http";

import { fixtures } from "./fixtures.mjs";

const port = Number(process.env.E2E_CORE_PORT ?? 48711);
const siteOrigin = process.env.E2E_SITE_ORIGIN ?? "http://localhost:3100";

// The smallest PNG there is (1x1, transparent): the ticket's QR.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

// Each Session's day; a door in fixtures.doors has its own, named after it.
const DAYS = { [fixtures.session]: fixtures.eventDay, ...Object.fromEntries(Object.values(fixtures.doors).map((id) => [id, id])) };

// A Ticket QR as core signs it, without a real signature: the site only reads `evt`.
const QR_TOKEN = ["{}", JSON.stringify({ sub: fixtures.session, evt: fixtures.event, qv: 1 }), "not-signed"]
  .map((part) => Buffer.from(part).toString("base64url"))
  .join(".");

// What the attendance display's link answers now: a state, or "down", "limited",
// "unknown" (no such link), "off" (core without the feature). POST /__e2e/display?mode=… changes it.
let display = "active";
let drawings = 0;

function displayNow() {
  const next = { sessionTitle: "Panel", startsAt: new Date(Date.now() + 3_600_000).toISOString() };
  if (display === "between_sessions") return { state: display, ...next, refreshAfterSeconds: 5 };
  if (display !== "active") return { state: display, refreshAfterSeconds: 5 };
  drawings += 1; // not a real QR: a checkerboard, different each time
  const squares = Array.from({ length: 45 * 45 }, (_, i) => i)
    .filter((i) => (i * 7 + drawings * 13 + Math.floor(i / 45)) % 3 === 0)
    .map((i) => `M${4 + (i % 45)} ${4 + Math.floor(i / 45)}h1v1h-1z`)
    .join("");
  return {
    state: "active",
    sessionId: fixtures.session,
    sessionTitle: "Açılış oturumu",
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    url: `https://yildizskylab.com/kapi/${fixtures.session}?dq=${fixtures.doorToken}`,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 53 53" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h53v53H0z"/><path d="${squares}"/></svg>`,
    expiresAt: new Date(Date.now() + 12_000).toISOString(),
    refreshAfterSeconds: 5,
  };
}

// How the CMS answers: "up", "down" (503) or "hang" (never). POST /__e2e/cms?mode=… changes it.
let cms = "up";

const seen = [];

function json(res, status, body, extra = {}) {
  res.writeHead(status, { "content-type": status >= 400 ? "application/problem+json" : "application/json", ...extra });
  res.end(JSON.stringify(body));
}

const person = (firstName, lastName, extra = {}) => ({ firstName, lastName, ...extra });

function roster(team) {
  return { team, count: 12, members: [person("Can", "Örnekoğlu", { leader: true }), person("Su", "Taslak")] };
}

function ticket(key) {
  const hour = 60 * 60 * 1000;
  const now = Date.now();
  const base = {
    eventName: "Örnek Atölye",
    venue: "YTÜ Davutpaşa, Örnek Salonu",
    ownerTeam: "AILAB",
    organizerName: "AILAB",
    holderName: "Deniz Örnek",
    code: "K7M2-QX9F",
    qrToken: QR_TOKEN,
    qrUrl: `/v1/public/tickets/${key}/qr.png`,
    pdfUrl: `/v1/public/tickets/${key}/pdf`,
    cancellable: true,
    theme: { key: "kurumsal", accent: "#7C3AED" },
  };
  switch (key) {
    case fixtures.ticket.atDoor: // within the door's hours: the card opens on its QR
      return { ...base, state: "active", eventStart: new Date(now + hour).toISOString(), eventEnd: new Date(now + 4 * hour).toISOString() };
    case fixtures.ticket.coOrganized: // at the door too, with Co-organizer teams
      return { ...ticket(fixtures.ticket.atDoor), coOrganizerNames: fixtures.coOrganizerNames };
    case fixtures.ticket.later: // next month: the card opens on its cover side
      return { ...base, state: "active", eventStart: new Date(now + 30 * 24 * hour).toISOString(), eventEnd: new Date(now + 30 * 24 * hour + 3 * hour).toISOString() };
    case fixtures.ticket.cancelled:
      return { ...base, state: "ticket_cancelled", cancellable: false, qrToken: "", qrUrl: null, pdfUrl: null, eventStart: new Date(now + 48 * hour).toISOString(), eventEnd: null };
    default:
      return null;
  }
}

function certificate(serial) {
  const base = {
    serial,
    recipientName: "Deniz Örnek",
    eventName: "Örnek Atölye",
    ownerTeam: "AILAB",
    organizerName: "AILAB",
    verifyUrl: `https://yildizskylab.com/sertifika/${serial}`,
    issuedAt: "2026-11-02T10:00:00Z",
    attendance: { attended: 2, total: 2, programMinutes: 300 },
  };
  if (serial === fixtures.certificate.valid) return { ...base, status: "valid", pdfUrl: `/v1/certificates/verify/${serial}/pdf` };
  if (serial === fixtures.certificate.coOrganized) return { ...base, status: "valid", coOrganizerNames: fixtures.coOrganizerNames };
  if (serial === fixtures.certificate.revoked) return { ...base, status: "revoked", revokedAt: "2026-11-20T10:00:00Z" };
  return null;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const path = url.pathname;
  if (req.headers.referer || req.headers.origin) {
    seen.push({ path, referer: req.headers.referer ?? null, origin: req.headers.origin ?? null });
  }

  // The door's check-in comes from the page in the browser, across origins.
  const cors = { "access-control-allow-origin": siteOrigin, vary: "Origin" };
  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...cors, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type, accept" });
    return res.end();
  }

  if (path === "/__e2e/requests") return json(res, 200, seen);
  if (path === "/__e2e/display" && req.method === "POST") {
    display = url.searchParams.get("mode");
    return json(res, 200, { display });
  }
  if (path === "/__e2e/cms" && req.method === "POST") {
    cms = url.searchParams.get("mode");
    return json(res, 200, { cms });
  }
  if (path === `/v1/attendance-displays/${fixtures.display}/current`) {
    if (display === "unknown") return json(res, 404, { status: 404, code: "not_found" });
    if (display === "off") return json(res, 404, { status: 404, code: "route_not_found" });
    if (display === "down") return json(res, 503, { status: 503 });
    if (display === "limited") return json(res, 429, { status: 429, code: "attendance_display_rate_limited" }, { "retry-after": "17" });
    return json(res, 200, displayNow());
  }

  // The CMS (inscribed): nothing published, so every block shows its default.
  if (path.startsWith("/api/cms/")) {
    if (cms === "hang") return;
    if (cms === "down") return json(res, 503, { status: 503 });
    if (/^\/api\/cms\/public\/[^/]+\/content\/all$/.test(path)) return json(res, 200, { pages: [], global: [] });
    if (path.startsWith("/api/cms/collections/")) return json(res, 200, []);
    return json(res, 404, { status: 404 });
  }

  let match;
  if ((match = path.match(/^\/v1\/teams\/([A-Z0-9-]+)\/(members|leaders)$/))) {
    const body = roster(match[1]);
    return body ? json(res, 200, body) : json(res, 404, { status: 404, code: "not_found" });
  }
  if (path === "/v1/events" && url.searchParams.get("period") === "past") {
    return json(res, 200, {
      items: [
        { id: "e-1", name: "Örnek Söyleşi", startDate: "2026-11-14T15:00:00Z", endDate: "2026-11-14T17:00:00Z", location: "Örnek Salonu", organizerName: "SKY LAB", status: "published" },
        { id: "e-2", name: "Taslak Kampı", startDate: "2026-10-03T07:00:00Z", location: "Örnek Salonu", organizerName: "AILAB", status: "cancelled", cancelReason: "Salon" },
      ],
    });
  }
  if (path === "/v1/public/events.ics") {
    res.writeHead(200, { "content-type": "text/calendar" });
    return res.end("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n");
  }

  if ((match = path.match(/^\/v1\/public\/certificates\/([A-F0-9]+)$/))) {
    const body = certificate(match[1]);
    return body ? json(res, 200, body) : json(res, 404, { status: 404, code: "not_found" });
  }
  if ((match = path.match(/^\/v1\/certificates\/verify\/([A-F0-9]+)\/pdf$/))) {
    if (match[1] !== fixtures.certificate.valid) return json(res, 404, { status: 404 });
    res.writeHead(200, { "content-type": "application/pdf", "content-length": PDF.length });
    return res.end(PDF);
  }

  if ((match = path.match(/^\/v1\/public\/tickets\/([A-Z2-7]{26})(\/[a-z.-]+)?$/))) {
    const found = ticket(match[1]);
    if (!found) return json(res, 404, { status: 404, code: "not_found" });
    if (!match[2]) return json(res, 200, found);
    if (match[2] === "/check-ins") return json(res, 200, { checkIns: [] });
    if (match[2] === "/qr.png") {
      res.writeHead(200, { "content-type": "image/png", "content-length": PNG.length });
      return res.end(PNG);
    }
    if (match[2] === "/pdf") {
      res.writeHead(200, { "content-type": "application/pdf" });
      return res.end(PDF);
    }
  }

  if (path === `/v1/event-days/${fixtures.doors.dayFails}`) return json(res, 500, { status: 500 });
  if (path === `/v1/event-days/${fixtures.doors.otherEvent}`) {
    return json(res, 200, { id: fixtures.doors.otherEvent, eventId: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e" });
  }
  if (path === `/v1/event-days/${fixtures.doors.daySlow}`) {
    // The right Event, but after the page has stopped waiting for it.
    await new Promise((resolve) => setTimeout(resolve, 4000));
    return json(res, 200, { id: fixtures.doors.daySlow, eventId: fixtures.event });
  }
  if (path === `/v1/event-days/${fixtures.eventDay}`) return json(res, 200, { id: fixtures.eventDay, eventId: fixtures.event });

  if ((match = path.match(/^\/v1\/sessions\/([0-9a-f-]{36})(\/check-in\/guest)?$/))) {
    if (!DAYS[match[1]]) return json(res, 404, { status: 404, code: "not_found" }, cors);
    if (!match[2]) return json(res, 200, { id: match[1], title: "Açılış oturumu", eventDayId: DAYS[match[1]] });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const { email, ticketKey, doorToken } = JSON.parse(raw);
    if (doorToken !== fixtures.doorToken) return json(res, 403, { status: 403, code: "door_qr_invalid" }, cors);
    if (ticketKey === fixtures.ticket.atDoor || email === fixtures.guestEmail) return json(res, 201, {}, cors);
    // No registration for the e-mail or the ticket's key.
    const registrationUrl = "https://forms.example/ornek-atolye";
    return json(res, 404, { status: 404, code: "guest_ticket_not_found", title: "Not Found", registrationUrl }, cors);
  }

  json(res, 404, { status: 404 });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`stand-in core on http://127.0.0.1:${port}`);
});
