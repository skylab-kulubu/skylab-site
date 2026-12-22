// The ticket page (/bilet/[key]) leaves the opened ticket on the holder's own
// device, so the door page (/kapi/[sessionId]) of the same Event can offer
// "Ayşe Y. olarak giriş yap" instead of asking for an e-mail.
//
// Kept per Event, under one versioned key in localStorage: the ticket's access
// key, the holder's shortened name and when to drop it. The key leaves the
// device only in the check-in the guest taps, and checks nobody in without the
// door QR's token. A read that finds an old, broken or foreign value treats it
// as nothing saved.

import type { CheckInOutcome } from "./door-check-in.ts";
import type { EmailStorage as DeviceStorage } from "./door-email-memory.ts";

export const TICKET_MEMORY_KEY = "skylab.kapi.bilet.v1";

const HOUR = 60 * 60 * 1000;
// Core takes check-ins up to 12 hours after a Session ends (DOOR_QR_SESSION_GRACE).
const AFTER_END_MS = 12 * HOUR;
// An Event without a date never ends: its ticket is kept for a week.
const UNDATED_MS = 7 * 24 * HOUR;

const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TICKET_KEY = /^[A-Z2-7]{26}$/;

export type RememberedTicket = { key: string; name: string };
type Saved = RememberedTicket & { until: number };
type SavedTickets = Record<string, Saved>;

// "Ayşe Y." of "Ayşe Nur Yılmaz": enough to notice somebody else's ticket on a
// shared phone, without the whole name on the screen or the device.
export function shortName(holderName: string): string {
  const words = holderName.trim().split(/\s+/);
  if (words.length < 2) return words[0];
  const initial = Array.from(words[words.length - 1])[0];
  return `${words[0]} ${initial.toLocaleUpperCase("tr-TR")}.`;
}

// When the ticket is of no more use at the door: 12 hours after the Event's
// end (its end date, else a day after its start).
export function keepUntil(eventStart: string | null, eventEnd: string | null, now: number): number {
  const end = eventEnd ? Date.parse(eventEnd) : Number.NaN;
  if (Number.isFinite(end)) return end + AFTER_END_MS;
  const start = eventStart ? Date.parse(eventStart) : Number.NaN;
  if (Number.isFinite(start)) return start + 24 * HOUR + AFTER_END_MS;
  return now + UNDATED_MS;
}

// Core refused this ticket, so offering it again would only repeat that. An
// older core that does not know ticket keys answers "e-mail needed".
export function forgetsTicket(outcome: CheckInOutcome): boolean {
  return outcome === "no-ticket" || outcome === "invalid-email" || outcome === "ticket-cancelled";
}

function parse(raw: string | null, now: number): SavedTickets {
  const tickets: SavedTickets = {};
  if (!raw) return tickets;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return tickets;
    for (const [eventId, item] of Object.entries(value as Record<string, Partial<Saved> | null>)) {
      if (!EVENT_ID.test(eventId) || !item) continue;
      const { key, name, until } = item;
      if (typeof key !== "string" || !TICKET_KEY.test(key)) continue;
      if (typeof name !== "string" || !name) continue;
      if (typeof until !== "number" || !(until > now)) continue;
      tickets[eventId] = { key, name, until };
    }
  } catch {
    // Not ours, or cut short: nothing saved.
  }
  return tickets;
}

// Reads what is still good, lets `change` edit it and writes it back, so every
// write also drops the Events that are over. Blocked or full storage just
// keeps nothing.
function update(storage: DeviceStorage | null, now: number, change: (tickets: SavedTickets) => void): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(TICKET_MEMORY_KEY);
    const tickets = parse(raw, now);
    change(tickets);
    if (Object.keys(tickets).length > 0) {
      const next = JSON.stringify(tickets);
      if (next !== raw) storage.setItem(TICKET_MEMORY_KEY, next);
    } else if (raw !== null) {
      storage.removeItem(TICKET_MEMORY_KEY);
    }
  } catch {
    // Nothing to do: the door asks for the e-mail.
  }
}

export function readRememberedTicket(
  storage: DeviceStorage | null,
  eventId: string | null,
  now: number,
): RememberedTicket | null {
  if (!storage || !eventId) return null;
  try {
    const saved = parse(storage.getItem(TICKET_MEMORY_KEY), now)[eventId.toLowerCase()];
    return saved ? { key: saved.key, name: saved.name } : null;
  } catch {
    return null;
  }
}

// The last ticket opened for an Event takes the place of an earlier one.
export function rememberTicket(
  storage: DeviceStorage | null,
  eventId: string,
  ticket: RememberedTicket & { until: number },
  now: number,
): void {
  update(storage, now, (tickets) => {
    if (ticket.name) tickets[eventId.toLowerCase()] = { key: ticket.key, name: ticket.name, until: ticket.until };
  });
}

export function forgetTicket(storage: DeviceStorage | null, eventId: string, now: number): void {
  update(storage, now, (tickets) => {
    delete tickets[eventId.toLowerCase()];
  });
}

// A cancelled ticket's page names no Event: drop it by its key.
export function forgetTicketKey(storage: DeviceStorage | null, key: string, now: number): void {
  update(storage, now, (tickets) => {
    for (const [eventId, saved] of Object.entries(tickets)) if (saved.key === key) delete tickets[eventId];
  });
}

export function pruneRememberedTickets(storage: DeviceStorage | null, now: number): void {
  update(storage, now, () => {});
}
