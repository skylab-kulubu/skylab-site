// The attendance display (/ekran/[key]): the page a projector or OBS shows the
// rotating attendance QR on, opened without a sign-in. The panel makes the link;
// the key in its address is the right to read (core-backend
// docs/attendance-display.md).
//
// The browser asks this site's /ekran/simdi with the key in a header, so only
// opening the page puts the key in an address; the site asks core. Core's times
// are turned into "how long from now" on the server: the computer behind the
// projector may have a wrong clock, and its QR must still go when it expires.
//
// No node: imports here: the browser runs this file too.

export const DISPLAY_KEY_HEADER = "X-Display-Key";

// 26 characters of A–Z and 2–7 (128 random bits, base32), as core makes them.
const DISPLAY_KEY = /^[A-Z2-7]{26}$/;

export function isDisplayKey(value: string): boolean {
  return DISPLAY_KEY.test(value);
}

const STATES = ["active", "between_sessions", "overlap_pick_needed", "not_started", "ended", "revoked"] as const;
export type DisplayState = (typeof STATES)[number];

export type DisplayNow = {
  state: DisplayState;
  title: string;
  // When the named Session starts, in words; "" when core names none.
  startsAt: string;
  // The QR's drawing, only while active.
  svg: string | null;
  // How long this answer may stay on the screen, and when to ask again.
  validMs: number;
  refreshMs: number;
};

const MINUTE = 60_000;
// Core's longest QR lifetime.
const LONGEST_QR_MS = 3 * MINUTE;
// An answer without a QR has no expiry: past this without a new one, the screen is not up to date.
const MESSAGE_MS = 2 * MINUTE;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const clock = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" });

// "14.00", or "24 Aralık 14.00" on another day (TDK writes the hour with a full stop).
export function startText(startsAt: Date, now: Date): string {
  const time = clock.format(startsAt).replace(":", ".");
  return day.format(startsAt) === day.format(now) ? time : `${day.format(startsAt)} ${time}`;
}

function dateOf(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Core's answer, read on the server; null for one the screen cannot show
// (an unknown state, an active one without a QR that still lives).
export function displayFromCore(body: unknown, now: Date): DisplayNow | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const state = STATES.find((known) => known === raw.state);
  if (!state) return null;
  const startsAt = dateOf(raw.startsAt);
  const refresh = typeof raw.refreshAfterSeconds === "number" ? raw.refreshAfterSeconds : 15;
  const answer: DisplayNow = {
    state,
    title: typeof raw.sessionTitle === "string" ? raw.sessionTitle.trim() : "",
    startsAt: startsAt ? startText(startsAt, now) : "",
    svg: null,
    validMs: MESSAGE_MS,
    // Never faster than core's budget for a link, never so slow that a revoked link stays up.
    refreshMs: clamp(refresh * 1000, 5000, MINUTE),
  };
  if (state !== "active") return answer;
  const validMs = (dateOf(raw.expiresAt)?.getTime() ?? 0) - now.getTime();
  if (typeof raw.svg !== "string" || !raw.svg.startsWith("<svg") || validMs <= 0) return null;
  return { ...answer, svg: raw.svg, validMs: Math.min(validMs, LONGEST_QR_MS) };
}

// What one question came to. `unknown`: core knows no such link.
export type DisplayAnswer =
  | { kind: "now"; now: DisplayNow }
  | { kind: "unknown" }
  | { kind: "limited"; retryMs: number }
  | { kind: "failed" };

// Retry-After in milliseconds: half a minute without a readable one, two at most.
export function retryAfterMs(header: string | null): number {
  const seconds = Number(header?.trim() || Number.NaN);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, 2 * MINUTE) : 30_000;
}

// When to ask again. A failure is retried soon, while the last QR still lives.
export function askAgainMs(answer: DisplayAnswer, failures: number): number {
  switch (answer.kind) {
    case "now":
      return answer.now.refreshMs;
    case "limited":
      return answer.retryMs;
    case "unknown":
      return MINUTE;
    case "failed":
      return Math.min(5000 * Math.max(1, failures), 15_000);
  }
}

// How long since now, by the clock that ran further: performance.now() stands still while
// some computers sleep, and Date.now() goes back when the clock is set.
export function stopwatch(
  monotonic: () => number = () => performance.now(),
  wall: () => number = () => Date.now(),
): () => number {
  const [monotonicStart, wallStart] = [monotonic(), wall()];
  return () => Math.max(monotonic() - monotonicStart, wall() - wallStart);
}

// The QR as an <img> address: a picture runs no script, whatever core drew.
export function qrSource(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export type DisplayMessage = { title: string; above?: string; below?: string };

export const WAITING: DisplayMessage = { title: "Bağlantı bekleniyor" };
export const UNKNOWN_LINK: DisplayMessage = { title: "Ekran bağlantısı geçerli değil" };

// What the screen says when it shows no QR.
export function messageOf({ state, title, startsAt }: Pick<DisplayNow, "state" | "title" | "startsAt">): DisplayMessage {
  switch (state) {
    case "between_sessions":
    case "not_started":
      if (!title && !startsAt) return { title: "Yoklama henüz başlamadı" };
      return { above: "Sıradaki oturum", title: title || startsAt, ...(title && startsAt ? { below: startsAt } : {}) };
    case "overlap_pick_needed":
      return { title: "Aynı anda birden çok oturum var", below: "Panelden bu salonun oturumuna ekran bağlantısı açın." };
    case "ended":
      return { title: "Yoklama bitti" };
    case "revoked":
      return { title: "Bu ekran bağlantısı iptal edildi" };
    case "active":
      return WAITING;
  }
}
