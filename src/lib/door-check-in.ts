// A guest's own check-in at the door (/kapi/[sessionId]).
//
// The door screen shows a QR that core signs and replaces every few seconds.
// It opens /kapi/<sessionId>?dq=<token>; the guest types the e-mail of their
// Ticket, or taps the ticket this device keeps (door-ticket-memory.ts), and the
// page posts it with the token to core: POST
// /v1/sessions/{sessionId}/check-in/guest {email | ticketKey, doorToken}.
// Core's docs/guest-self-check-in.md has the contract. The token is opaque:
// the page never reads, checks or trims it beyond the surrounding blanks.

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSessionId(value: string): boolean {
  return SESSION_ID.test(value);
}

// The `dq` query value, or null when the page was opened without one.
export function doorTokenFrom(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const token = raw?.trim();
  return token ? token : null;
}

// Where the browser sends the check-in. The image build writes core's origin
// into CORE_API_ORIGIN (next.config.ts). `next dev` goes through its own
// /sandbox-api proxy instead, since the edge does not let http://localhost
// call the club's hosts cross-origin.
export function coreApiBase(nodeEnv: string | undefined, coreApiOrigin: string | undefined): string {
  if (nodeEnv === "development") return "/sandbox-api";
  return (coreApiOrigin ?? "").replace(/\/+$/, "");
}

export function guestCheckInUrl(apiBase: string, sessionId: string): string {
  return `${apiBase}/v1/sessions/${encodeURIComponent(sessionId)}/check-in/guest`;
}

export type CheckInOutcome =
  | "checked-in"
  | "already-checked-in"
  | "invalid-email"
  | "no-ticket"
  | "session-closed"
  | "event-cancelled"
  | "event-not-published"
  | "ticket-cancelled"
  | "ticket-waitlisted"
  | "scan-required"
  | "qr-invalid"
  | "qr-expired"
  | "qr-used-up"
  | "rate-limited"
  | "unavailable"
  | "network";

// Core answers errors as RFC 9457 problems; the branch is chosen by `code`,
// never by the title text. A `session_closed` may carry `reason` with the
// Event's status (core's docs/event-cancel.md, docs/event-drafts.md); any
// other reason, or none, keeps the general "session closed" answer.
//
// The status is only a fallback, for an answer without a code of its own
// (a core from before the code, or one of core's generic codes that only
// name the status). A 409 is not always an earlier check-in: a cancelled or
// waitlisted Ticket is refused with 409 too, and an unknown code is no
// reason to say anything else than "not now".
const STATUS_ONLY_CODES = new Set(["bad_request", "unauthorized", "forbidden", "not_found"]);

export function outcomeFor(status: number, code?: string | null, reason?: string | null): CheckInOutcome {
  if (status === 201 || status === 200) return "checked-in";
  if (status === 429) return "rate-limited";
  switch (code) {
    case "already_checked_in":
    case "already_entered":
      return "already-checked-in";
    case "ticket_cancelled":
      return "ticket-cancelled";
    case "ticket_waitlisted":
      return "ticket-waitlisted";
    case "email_or_ticket_key_required":
      return "invalid-email";
    case "guest_ticket_not_found":
      return "no-ticket";
    case "session_closed":
      if (reason === "event_cancelled") return "event-cancelled";
      if (reason === "event_not_published") return "event-not-published";
      return "session-closed";
    case "door_qr_required":
      return "scan-required";
    case "door_qr_invalid":
      return "qr-invalid";
    case "door_qr_expired":
      return "qr-expired";
    case "door_qr_used_up":
      return "qr-used-up";
  }
  if (code && !STATUS_ONLY_CODES.has(code)) return "unavailable";
  if (status === 409) return "already-checked-in";
  if (status === 400) return "invalid-email";
  if (status === 404) return "no-ticket";
  return "unavailable";
}

// The QR the page was opened with can no longer check anybody in: the guest
// scans the door screen again.
export function needsNewScan(outcome: CheckInOutcome): boolean {
  return (
    outcome === "scan-required" ||
    outcome === "qr-invalid" ||
    outcome === "qr-expired" ||
    outcome === "qr-used-up"
  );
}

// Nothing more to do on this page: the form stays locked.
export function isFinal(outcome: CheckInOutcome): boolean {
  return (
    outcome === "checked-in" ||
    outcome === "already-checked-in" ||
    outcome === "session-closed" ||
    outcome === "event-cancelled" ||
    outcome === "event-not-published" ||
    outcome === "ticket-cancelled" ||
    outcome === "ticket-waitlisted" ||
    needsNewScan(outcome)
  );
}

// Retry-After in whole seconds, when core's answer carries a readable one.
// Cross-origin the browser only shows it if the edge exposes the header.
export function retryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.ceil(seconds);
}

// How the page draws an outcome with skylcn-ui. A final answer takes the
// form's place, drawn with `icon`; any other one sits above the form, which
// stays for a retry, as a skylcn-ui Notice that draws its tone's own icon.
// Every tone comes with an icon, so it is not told by colour alone.
export type OutcomePresentation = {
  tone: "success" | "info" | "warning" | "danger";
  icon: "check" | "info" | "scan" | "wait" | "offline" | "alert";
  replacesForm: boolean;
  // Core turned the address down: the e-mail field is marked invalid.
  blamesEmail: boolean;
};

export function presentationFor(outcome: CheckInOutcome): OutcomePresentation {
  const replacesForm = isFinal(outcome);
  const blamesEmail = outcome === "invalid-email" || outcome === "no-ticket";
  switch (outcome) {
    case "checked-in":
      return { tone: "success", icon: "check", replacesForm, blamesEmail };
    case "already-checked-in":
      return { tone: "info", icon: "info", replacesForm, blamesEmail };
    case "scan-required":
    case "qr-invalid":
    case "qr-expired":
    case "qr-used-up":
      return { tone: "warning", icon: "scan", replacesForm, blamesEmail };
    case "session-closed":
    case "event-cancelled":
    case "event-not-published":
    case "ticket-waitlisted":
    case "rate-limited":
      return { tone: "warning", icon: "wait", replacesForm, blamesEmail };
    case "network":
      return { tone: "danger", icon: "offline", replacesForm, blamesEmail };
    case "invalid-email":
    case "no-ticket":
    case "ticket-cancelled":
    case "unavailable":
      return { tone: "danger", icon: "alert", replacesForm, blamesEmail };
  }
}

// Where a person without a ticket signs up: core sends it with
// guest_ticket_not_found while the Event takes registrations. https only.
export function registrationUrlFrom(problem: unknown): string | null {
  const url = (problem as { registrationUrl?: unknown } | null)?.registrationUrl;
  if (typeof url !== "string" || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  return parsed.protocol === "https:" ? parsed.href : null;
}

export type OutcomeMessage = {
  tone: "success" | "info" | "error";
  title: string;
  detail: string;
};

// Core turned down the ticket saved on this device: the e-mail form takes over.
export const TICKET_REFUSED: OutcomeMessage = {
  tone: "error",
  title: "Bu biletle giriş alınamadı",
  detail: "Kayıt olurken kullandığınız e-posta adresini yazın.",
};

// `email` is the address the check-in was tried with; a "no ticket" answer
// repeats it, so the guest sees what they typed; `canRegister`: a sign-up link
// stands under it. `name` is the holder's on the
// ticket it was tried with, so a check-in with somebody else's is noticed.
export function messageFor(
  outcome: CheckInOutcome,
  retryAfter: number | null = null,
  email: string | null = null,
  name: string | null = null,
  canRegister = false,
): OutcomeMessage {
  switch (outcome) {
    case "checked-in":
      return {
        tone: "success",
        title: name ? `${name} olarak girişiniz alındı` : "Girişiniz alındı",
        detail: "Etkinliğe hoş geldiniz. Bu sayfayı kapatabilirsiniz.",
      };
    case "already-checked-in":
      return {
        tone: "info",
        title: name ? `${name} olarak girişiniz zaten alınmış` : "Girişiniz zaten alınmış",
        detail: "Bu oturuma girişiniz daha önce kaydedildi. Yeniden bir şey yapmanız gerekmiyor.",
      };
    case "invalid-email":
      return {
        tone: "error",
        title: "E-posta adresini kontrol edin",
        detail: "Kayıt olurken kullandığınız e-posta adresini eksiksiz yazıp yeniden deneyin.",
      };
    // Core's sign-up link (registrationUrlFrom) comes while the Event takes
    // registrations. A sign-up does not always bring a ticket (an external
    // registration link, tickets sent by hand), so both answers name the
    // door staff, who can register the guest.
    case "no-ticket":
      return {
        tone: "error",
        title: "Bu etkinlikte biletiniz yok",
        detail: `${email?.trim() || "Bu e-posta adresi"} ile bilet bulunamadı. ${
          canRegister
            ? "Kayıt olduktan sonra ekrandaki QR kodu yeniden okutun. Olmazsa görevliye adınızı söyleyin."
            : "Görevliye adınızı söyleyin; kaydınızı orada yapsın."
        }`,
      };
    case "session-closed":
      return {
        tone: "error",
        title: "Bu oturum şu an giriş almıyor",
        detail: "Oturumun giriş saati dışındasınız ya da oturum iptal edildi. Görevliye başvurun.",
      };
    case "event-cancelled":
      return {
        tone: "error",
        title: "Bu etkinlik iptal edildi",
        detail: "İptal edilen etkinliğe giriş alınmıyor. Sorunuz varsa görevliye başvurun.",
      };
    case "event-not-published":
      return {
        tone: "error",
        title: "Bu etkinlik henüz yayımlanmadı",
        detail: "Etkinlik yayımlanmadan giriş alınmıyor. Görevliye başvurun.",
      };
    case "ticket-cancelled":
      return {
        tone: "error",
        title: "Biletiniz iptal edilmiş",
        detail: "İptal edilen biletle giriş alınmıyor. Görevliye başvurun.",
      };
    case "ticket-waitlisted":
      return {
        tone: "error",
        title: "Kaydınız bekleme listesinde",
        detail: "Bekleme listesindeki kayıtla giriş alınmıyor. Görevliye başvurun.",
      };
    case "scan-required":
      return {
        tone: "error",
        title: "Ekrandaki QR kodu okutun",
        detail: "Bu sayfa etkinlikteki ekranda gösterilen QR kodla açılır. QR kodu telefonunuzun kamerasıyla okutun.",
      };
    case "qr-invalid":
      return {
        tone: "error",
        title: "Bu QR kod bu oturuma ait değil",
        detail: "Ekranda gösterilen QR kodu yeniden okutun.",
      };
    case "qr-expired":
      return {
        tone: "error",
        title: "QR kodun süresi doldu",
        detail: "Ekrandaki QR kod birkaç saniyede bir yenilenir. Şu an görüneni okutun.",
      };
    case "qr-used-up":
      return {
        tone: "error",
        title: "Bu QR kod çok kullanıldı",
        detail: "Ekranda gösterilen yeni QR kodu okutun.",
      };
    case "rate-limited":
      return {
        tone: "error",
        title: "Çok fazla hatalı deneme",
        detail: retryAfter
          ? `${retryAfter} saniye bekleyip yeniden deneyin.`
          : "Bir dakika kadar bekleyip yeniden deneyin.",
      };
    case "network":
      return {
        tone: "error",
        title: "Bağlantı kurulamadı",
        detail: "İnternet bağlantınızı kontrol edip yeniden deneyin.",
      };
    case "unavailable":
      return {
        tone: "error",
        title: "Giriş şu an alınamıyor",
        detail: "Biraz sonra yeniden deneyin ya da görevliye başvurun.",
      };
  }
}
