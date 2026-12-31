<div align="center">
  <br />
  <img src="public/img/skylablogo.svg" alt="SKY LAB Logo" width="160" />
  
  <br />
  
  # SKY LAB
  **Yıldız Technical University Computer Science Club**

  <a href="https://yildizskylab.com" target="_blank">
    <img src="https://img.shields.io/badge/Visit_Official_Website-0A66C2?style=for-the-badge&logo=google-chrome&logoColor=white" alt="Official Website" />
  </a>

  <br />
  <br />

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-20232a?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white" alt="Tailwind CSS 4" />
  </p>

  ---

  <p align="center" style="max-width: 600px;">
    <i>The official SKY LAB website — presenting the club’s identity, teams, and projects with a modern, fast, and mobile-friendly experience.</i>
  </p>

  <br />

  <p align="center">
    <kbd>Developed by</kbd> <br />
    <br />
    <img src="public/img/teams/weblablogorenkli.svg" alt="WebLab Team Logo" width="120" />
  </p>
</div>

## Local development

```bash
npm install
npm run dev   # http://localhost:3000
```

Local development runs against the **sandbox**, never the production API or realm. `.env.local`:

```env
# The CMS through `npm run dev`'s proxy to the sandbox API (next.config.ts, `next dev` only):
# the editor in the browser only talks to localhost, since the edge does not let
# http://localhost:3000 call the club's hosts cross-origin. Change the port with the dev server's.
CMS_URL=http://localhost:3000/sandbox-api/api
# Core, for the CMS image bridge (server to server)
API_BASE_URL=https://sandbox-api.yildizskylab.com
KEYCLOAK_ISSUER=https://e.yildizskylab.com/realms/e-skylab-sandbox
KEYCLOAK_CLIENT_ID=frontend-main
KEYCLOAK_CLIENT_SECRET=
NEXTAUTH_URL=http://localhost:3000
# openssl rand -base64 32
NEXTAUTH_SECRET=
```

Without `CMS_URL` the server reads the sandbox CMS directly, which is enough for the public pages. The sandbox `frontend-main` client does not accept a localhost redirect URI, so the editor is tried on https://sandbox.yildizskylab.com. The deployed values come from the image build (`.github/workflows/ghcr.yml`) and Dokploy.

## Home page: what comes from core

The home page's server reads core without a sign-in (`src/lib/core-public.ts`; core-backend `docs/team-page-consent.md`, `docs/public-events.md`), from `CORE_API_ORIGIN` (the image's `API_BASE_URL`):

- **Teams:** each Ar-Ge team's leaders and member count from `GET /v1/teams/{CODE}/members` (`/leaders` for a team that lists only its leaders). A member who objects to the team pages (Account Center › Ekip sayfaları) is not in it, so not on the site either.
- **Past Events:** `GET /v1/events?period=past&limit=6`, under Etkinliklerimiz, with the calendar feed `/v1/public/events.ics` (webcal:// to subscribe, the file over https).

The Board cards (Yönetim / Denetim) are not read from core: each shows the name, duty, photo and links the editor entered in the CMS (`board.management`, `board.supervision`).

Core's public team routes share a budget of 120 requests a minute per client address and the site's server is one address: each roster and the past list are read at most once a minute (kept in memory) and every read gives up after 3 seconds; requests that arrive together share one read. After a failed read (no answer, a `429`, a `5xx`) core is asked again 10 seconds later; until it answers, the last good answer stands in for up to an hour, and with none the page shows what it shows without one.

## When the CMS does not answer

The root layout reads the site's published content from the CMS for every page, `/bilet`, `/kapi`, `/sertifika` and `/ekran` included, though those show none of it. The read gives up after 3 seconds (`src/lib/cms-content.ts`) and the page opens anyway: with the content this server last read, for up to an hour, else with each block's default. After a failure the CMS is asked again 10 seconds later, and the pages until then do not wait for it. Each failed read is one `[cms] content could not be read` line in the server's log. `e2e/cms-outage.spec.mjs` guards it.

## Door check-in (`/kapi/[sessionId]`)

A guest without an account checks in to an event Session at the door. The door screen shows a QR that core signs and replaces every 15 seconds; it opens `/kapi/<sessionId>?dq=<token>`. The page asks for the e-mail of the guest's registration, or offers the ticket this device keeps as one tap, and posts `{email, doorToken}` or `{ticketKey, doorToken}` from the browser to core's `POST /v1/sessions/{sessionId}/check-in/guest` (contract: core-backend `docs/guest-self-check-in.md`).

- Core's origin is `API_BASE_URL` from the image build (`CORE_API_ORIGIN`, next.config.ts); `npm run dev` sends the check-in through the `/sandbox-api` proxy instead.
- The call goes from the browser, not through this site's server, because core limits failed attempts per client address: through a server every guest would share one address. The edge's CORS (`cors-pub`) allows `https://yildizskylab.com` and `https://sandbox.yildizskylab.com`.
- The page is `noindex`, sends no Referer and takes `dq` out of the address bar after it loads.
- What the device remembers stays in its `localStorage`, for the next scan. `skylab.kapi.email.v1`: the e-mail of the last check-in core took, for 7 days (`src/lib/door-email-memory.ts`). `skylab.kapi.bilet.v1`: per Event, the access key and the shortened name ("Ayşe Y.") of the ticket last opened at `/bilet/[key]`, offered until 12 hours after the Event ends (`src/lib/door-ticket-memory.ts`). A record past its time is not offered again; it is deleted from the device the next time `/kapi` or a ticket opens there. The page finds the Session's Event through core's `GET /v1/sessions/{id}` and `GET /v1/event-days/{id}`; with a ticket of that Event it shows "Ayşe Y. olarak giriş yap", and "Başka biriyim" deletes the ticket and offers the remembered e-mail, or the form without one. The key alone checks nobody in: core asks for the door QR's token. A ticket core refuses (or an older core that does not know ticket keys) is deleted and the form comes. With storage blocked, the page is the plain form.
- Core builds the QR's address from `DOOR_QR_GUEST_URL` (core's environment): `https://yildizskylab.com/kapi/{sessionId}` in production, `https://sandbox.yildizskylab.com/kapi/{sessionId}` in the sandbox.

- A person without a ticket gets "Kayıt ol" when core sends `registrationUrl` with `guest_ticket_not_found` (while the Event takes registrations; https only), else is sent to the door staff.

## Attendance display (`/ekran/[key]`)

The rotating attendance QR on a projector or in OBS, without a sign-in. Door staff make the link in the panel; the key in the address is the right to read (contract: core-backend `docs/attendance-display.md`). `?tema=acik` is the light theme; it is dark otherwise.

- The page asks this site's `/ekran/simdi` with the key in the `X-Display-Key` header, and the server asks core's `GET /v1/attendance-displays/{key}/current` over `CORE_INTERNAL_URL` when set, with the visitor's address as `X-Forwarded-For`. Only opening the page puts the key in an address; the site logs none of it.
- It asks again after core's `refreshAfterSeconds` and replaces only the picture; the page never reloads. After a `429` it waits core's `Retry-After`; after a failure it asks again in 5, 10, then 15 seconds.
- When core or the network stops answering, the last QR stays until its `expiresAt`, then the screen says "Bağlantı bekleniyor" until the next good answer. How long the QR has left is counted by the server, so a projector computer with a wrong clock does not matter.
- A core that knows no such link (`404` with `code: not_found`) shows "Ekran bağlantısı geçerli değil". Any other `404` (a proxy while core restarts, a core without the feature) is a failure: the screen waits and asks again.
- It keeps the screen awake (Screen Wake Lock), hides the cursor, and is `noindex`, `no-referrer` and `no-store`. No page may frame it (`X-Frame-Options: DENY`, `frame-ancestors 'none'`); an OBS browser source opens it as a page of its own. OBS 31 or later: older ones carry a Chromium this site's build does not support (Next.js needs 111).
- Core makes the address from its `ATTENDANCE_DISPLAY_URL`: `https://yildizskylab.com/ekran/{key}`. Core's feature is off until that is set, so this page goes out first.
- Never put it in a live stream or a recording: whoever sees the QR can check in from anywhere.

## Ticket page (`/bilet/[key]`)

The ticket a person gets in the "Biletin hazır" mail (ADR 0082 in skylab-kulubu/e-skylab). It opens without a sign-in: the access key in the address is the right to read, since a guest has no account.

- The server reads core's `GET /v1/public/tickets/{key}` (contract: core-backend `docs/ticket-page.md`) with `cache: "no-store"`. A key that is not 26 characters of `A`–`Z` and `2`–`7` is "Bilet bulunamadı" without asking core. `404` → not found, `410 ticket_page_closed` (a week after the Event) → "Bu bilet artık açık değil.", anything else → "Bilet şu an açılamıyor".
- The card's front is the Event's cover (`coverImageUrl` when core sends it, else a plain card) with its name and date; a tap turns it to the back: organizer (with an "Ortak düzenleyen" line under it when core sends `coOrganizerNames`), name, date and hours, place, the holder, the QR (core's `qrUrl`), the code, "PDF’i indir" (`pdfUrl`) and "Haritada aç". A tap on the QR shows it full screen and keeps the screen awake. From three hours before the Event until its end the card opens on its back.
- The card's colour is `ticketAccentColor`, else core's `theme.accent`, else the cover's first colour (`coverColors[0]`), else the club's purple, darkened until white text reads at 4.5:1. The cover loads only from the club's media hosts (`cdn.`, `sandbox-cdn.yildizskylab.com`) or core; any other host leaves the card without one.
- Core limits the ticket's routes per client, and the page asks core from this site's server, so the request carries the visitor's address as `X-Forwarded-For`: the last entry of the `X-Forwarded-For` Traefik wrote (else `X-Real-Ip`), only when it is an IP address. `CF-Connecting-IP` is not read: the site is not behind Cloudflare, so a visitor could write it. Core believes the header only from the site's internal address, so the server asks core over the internal network when `CORE_INTERNAL_URL` is set (run time, server only, optional; e.g. `http://sky-lab-production-core-8qn0in:8080` in production, `http://sky-lab-sandbox-core-ljnbrl:8080` in the sandbox). Unset, it asks the public origin as before and the header has no effect. The QR and PDF links the browser follows stay on core's public origin.
- The card floats a few pixels while its front shows; it stands still whenever the QR is in view and never moves with reduced motion.
- `noindex` and no Referer (next.config.ts), the key never logged and never shown back on an error.
- After a turn, focus moves to the face in view and a polite live region says which face it is.
- Core's origin is `API_BASE_URL` from the image build (`CORE_API_ORIGIN`), as for `/sertifika`. Locally, point `API_BASE_URL` at a core of your own (or a stand-in) and open `/bilet/<key>`.

## Certificate verification (`/sertifika/[serial]`)

The server asks core's `GET /v1/public/certificates/{serial}` as it asks for a ticket (`/bilet`): over `CORE_INTERNAL_URL` when set, with the visitor's address as `X-Forwarded-For`, since core limits its public certificate routes per client, and for 5 seconds at most. `404` is "Sertifika bulunamadı", anything else but a certificate "Doğrulama şu anda kullanılamıyor".

## Certificate PDF (`/sertifika/[serial].pdf`)

A certificate's PDF opens on the club's address, `/sertifika/{serial}.pdf`, beside its verification page `/sertifika/{serial}` (the QR's target). The page's "PDF sertifikayı indir" links it, and core's `pdfUrl` points at it once core has `CERTIFICATE_PUBLIC_PAGE_ORIGIN` (core-backend `docs/certificate-pdf-address.md`).

- The middleware rewrites `/sertifika/{serial}.pdf` to the route `src/app/sertifika/[serial]/pdf/route.ts` (the App Router has no `[serial].pdf` beside the page's `[serial]`); only letters and digits are rewritten.
- The route asks core's `GET /v1/certificates/verify/{serial}/pdf` and streams it on: `application/pdf`, `inline` with the file name `SKYLAB-sertifika-{serial}.pdf`, `Cache-Control: no-store` unless core sends its own, `nosniff`, `noindex`, no Referer. Core decides every time, so a revoked certificate is `404` at once.
- A serial that is not 16 or 32 hex characters is `404` without asking core. Core's `404`, `410` and `429` pass through as they are; core gets 15 seconds (`504` past them), core down or anything else is `502`. A compressed answer is handed on without its `Content-Length` (fetch decodes the body).
- Core is asked as for `/bilet`: over `CORE_INTERNAL_URL` when set, with the visitor's address as `X-Forwarded-For`, since core limits its public certificate routes per client. Core's own PDF address keeps working for the links already sent.

## Competition tables (`/yarisma/[slug]`, `/seri/[slug]`)

A competition's table and a series' table, for anyone, without a sign-in. The site's server reads core's public routes (contract: core-backend `docs/public-competitions.md`); the browser never calls core for them.

- `/yarisma/{slug}` reads `GET /v1/public/competitions/{slug}/leaderboard`, which has the table while the organizers show one and the published result after. The page says which it is: "Canlı" (with when it was read), "Donmuş tablo" (with the moment it is of), "Sonuç bekleniyor" (ended, not published) or "İlan edilen sonuç". `?tema=acik` is the light theme, for a projector; it is dark otherwise.
- Core answers `404` alike for a competition that has not started, one whose table is not open to everyone, a cancelled one, a wrong slug and while `PUBLIC_COMPETITIONS` is off, so the page says "Gösterilecek bir sonuç yok" without a reason. Only core's own `404` (`code: not_found`) counts; any other answer, a proxy's `404` and a core without the route included, is "Sonuçlar şu an okunamıyor". A slug that is not `a-z`, digits and single dashes, at most 100 characters, is `404` without asking core.
- `/seri/{slug}` shows the current period; `?donem={period slug}` and `?yil={season id}` choose another. A period or a season the series does not have is `404` without asking core for its table. Core lists the competitions of a period, not of a year, so a year has no such list.
- Names are shown as core sends them, "Silinmiş kullanıcı" and "Gizli yarışmacı" included. The pages are `noindex` and log nothing.

**How core is spared** (`src/lib/competitions-core.ts`): each answer is kept in the server's memory for core's own `max-age` (ten seconds for a live table, a minute for the others; a `404` ten seconds), and requests that arrive together share one read. The build may give the page and `/yarisma/{slug}/tablo` a memory each, so a table is read from core once or twice in that time, however many people watch. When a shared read was refused for one visitor's spent budget (`429`), those who waited for it ask again with an address of their own. Answers without a table are kept apart, in a smaller number, so made-up addresses do not push real tables out. While core cannot be read the last answer stays for core's `stale-while-revalidate`, then the page says so; a `404` replaces it at once. An open page asks this site, not core, at `/yarisma/{slug}/tablo`: every ten seconds while the table is live, once a minute while it is frozen or its result is awaited, every five minutes once the result is published (a corrected version or a withdrawn result then shows), and when the reader comes back to the tab; not while the tab is hidden. The answer has an `ETag`, so an unchanged table is an empty `304`.

Core is asked as for `/bilet`: over `CORE_INTERNAL_URL` when set, with the visitor's address as `X-Forwarded-For`, since core limits these routes per client.

## Mobile app files (`/.well-known/`)

The club's mobile app (SkyApp) opens the door QR (`/kapi/…`), the ticket page (`/bilet/…`) and a certificate (`/sertifika/…`) when the person has it installed; every other address of the site, and the certificate's PDF, stays in the browser. The app may also use the passkeys made on this site. All values are in `src/lib/app-links.ts`; `test/app-links.test.mjs` and `e2e/app-links.spec.mjs` guard them.

- `/.well-known/apple-app-site-association` (iOS Universal Links and `webcredentials`): app ID `4XC9R339XQ.com.yildizskylab.skyapp`.
- `/.well-known/assetlinks.json` (Android App Links and passkeys, package `com.yildizskylab.app`): `404` until the two SHA-256 fingerprints, the upload key's and Google Play's app signing key's, are filled in `ANDROID_SIGNING_FINGERPRINTS`. A malformed one fails the unit tests.
- Both are answered by routes, `200` with `application/json` and no redirect, as the phones require. A change reaches phones within a day or so (Apple's CDN fetches the file again on its own schedule).
- On iPhone, Safari shows the app's banner on top of every page (`apple-itunes-app`, App Store number `6814198138`, set in `src/app/layout.tsx`); the app gets the page's address, without its query, when it is opened from there.

## skylcn-ui pages (`/kapi`, `/sertifika`, `/bilet`, `/ekran`, `/yarisma`, `/seri`)

The door check-in, the certificate check, the ticket, the attendance display and the competition tables are drawn with [skylcn-ui](https://github.com/skylab-kulubu/skylcn-ui), the club's design system (ADR 0055 in skylab-kulubu/e-skylab). The rest of the site is not, and stays exactly as it is:

- Only `src/components/skylcn/SkylcnScope.tsx` loads skylcn-ui's theme (`skylcn-scope.css`) and the Space Grotesk and Space Mono fonts; the routes' `layout.tsx` render it. `globals.css` does not import skylcn-ui, since its theme sets the same tokens (`--background`, `--border`, `--radius`…) and base styles on `:root`.
- These pages use no `next/link`: a stylesheet stays in the document after a client-side navigation, so leaving them is a full page load. `test/skylcn-scope.test.mjs` guards both rules.
- These pages are dark (only `/ekran?tema=acik` and `/yarisma?tema=acik` are light), like the rest of the site, which has no theme switch: `SkylcnScope` sets `data-theme` on its wrapper and renders no `ThemeScript`, so a light choice (`skylcn:theme`) made in another skylcn-ui product does not apply here.
