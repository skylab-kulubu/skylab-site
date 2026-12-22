import assert from "node:assert/strict";
import { test } from "node:test";

import {
  forgetsTicket,
  forgetTicket,
  forgetTicketKey,
  keepUntil,
  pruneRememberedTickets,
  readRememberedTicket,
  rememberTicket,
  shortName,
  TICKET_MEMORY_KEY,
} from "../src/lib/door-ticket-memory.ts";
import { eventIdFromQr } from "../src/lib/ticket-page.ts";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 22, 8, 0, 0);
const EVENT = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const OTHER = "11111111-2222-4333-8444-555555555555";
const KEY = "K7M2QXZFABCDEFGHJKLMNPQRST";
const KEY2 = "AAAAAAAAAAAAAAAAAAAAAAAAAA";

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
  };
}

const fail = () => {
  throw new Error("SecurityError");
};
const blockedStorage = { getItem: fail, setItem: fail, removeItem: fail };

const ayse = { key: KEY, name: "Ayşe Y.", until: NOW + HOUR };

test("the name is cut to the first name and the last name's initial", () => {
  assert.equal(shortName("Ayşe Yılmaz"), "Ayşe Y.");
  assert.equal(shortName("  Ayşe Nur   ince "), "Ayşe İ.");
  assert.equal(shortName("Ayşe"), "Ayşe");
  assert.equal(shortName("  "), "");
});

test("a ticket is read back for its own Event only", () => {
  const storage = memoryStorage();
  rememberTicket(storage, EVENT.toUpperCase(), ayse, NOW);
  assert.deepEqual(readRememberedTicket(storage, EVENT, NOW), { key: KEY, name: "Ayşe Y." });
  assert.equal(readRememberedTicket(storage, OTHER, NOW), null);
  assert.equal(readRememberedTicket(storage, null, NOW), null);
  assert.deepEqual(JSON.parse(storage.items.get(TICKET_MEMORY_KEY)), { [EVENT]: ayse });
});

test("the last ticket opened for an Event takes the place of the earlier one", () => {
  const storage = memoryStorage();
  rememberTicket(storage, EVENT, ayse, NOW);
  rememberTicket(storage, EVENT, { ...ayse, key: KEY2, name: "Can Ö." }, NOW);
  assert.deepEqual(readRememberedTicket(storage, EVENT, NOW), { key: KEY2, name: "Can Ö." });
});

test("a ticket without a holder's name is not kept: nobody could tell it is not theirs", () => {
  const storage = memoryStorage();
  rememberTicket(storage, EVENT, { ...ayse, name: "" }, NOW);
  assert.equal(storage.items.size, 0);
});

test("a ticket is kept until 12 hours after the Event, a week without a date", () => {
  assert.equal(keepUntil("2026-12-22T07:00:00Z", "2026-12-22T15:00:00Z", NOW), Date.parse("2026-12-23T03:00:00Z"));
  assert.equal(keepUntil("2026-12-22T07:00:00Z", null, NOW), Date.parse("2026-12-23T19:00:00Z"));
  assert.equal(keepUntil(null, null, NOW), NOW + 7 * 24 * HOUR);
});

test("an Event that is over is not offered, and is taken off the device", () => {
  const storage = memoryStorage();
  rememberTicket(storage, EVENT, ayse, NOW);
  rememberTicket(storage, OTHER, { ...ayse, key: KEY2, until: NOW + 5 * HOUR }, NOW);
  const later = NOW + 2 * HOUR;
  assert.equal(readRememberedTicket(storage, EVENT, later), null);
  pruneRememberedTickets(storage, later);
  assert.deepEqual(Object.keys(JSON.parse(storage.items.get(TICKET_MEMORY_KEY))), [OTHER]);
  pruneRememberedTickets(storage, NOW + 6 * HOUR);
  assert.equal(storage.items.size, 0);
});

test("Başka biriyim and a cancelled ticket's page delete the ticket, no other one", () => {
  const storage = memoryStorage();
  rememberTicket(storage, EVENT, ayse, NOW);
  rememberTicket(storage, OTHER, { ...ayse, key: KEY2 }, NOW);
  forgetTicket(storage, EVENT, NOW);
  assert.equal(readRememberedTicket(storage, EVENT, NOW), null);
  assert.equal(readRememberedTicket(storage, OTHER, NOW).key, KEY2);
  forgetTicketKey(storage, KEY2, NOW);
  assert.equal(storage.items.size, 0);
});

test("a broken or foreign value is nothing saved", () => {
  const values = [
    "{",
    "null",
    '"x"',
    "[1]",
    JSON.stringify({ [EVENT]: null }),
    JSON.stringify({ [EVENT]: { ...ayse, key: "short" } }),
    JSON.stringify({ [EVENT]: { ...ayse, name: 5 } }),
    JSON.stringify({ [EVENT]: { ...ayse, until: "later" } }),
    JSON.stringify({ "not-an-event": ayse }),
  ];
  for (const value of values) {
    const storage = memoryStorage({ [TICKET_MEMORY_KEY]: value });
    assert.equal(readRememberedTicket(storage, EVENT, NOW), null, value);
    pruneRememberedTickets(storage, NOW);
    assert.equal(storage.items.size, 0, value);
  }
});

test("blocked or missing storage never throws", () => {
  for (const storage of [null, blockedStorage]) {
    rememberTicket(storage, EVENT, ayse, NOW);
    forgetTicket(storage, EVENT, NOW);
    forgetTicketKey(storage, KEY, NOW);
    pruneRememberedTickets(storage, NOW);
    assert.equal(readRememberedTicket(storage, EVENT, NOW), null);
  }
});

test("only a ticket core refused is forgotten; a failed try keeps it", () => {
  for (const outcome of ["no-ticket", "invalid-email", "ticket-cancelled"]) assert.equal(forgetsTicket(outcome), true);
  for (const outcome of ["checked-in", "already-checked-in", "qr-expired", "rate-limited", "network", "unavailable"]) {
    assert.equal(forgetsTicket(outcome), false, outcome);
  }
});

test("the Event's id is read out of the Ticket QR, null from anything else", () => {
  const token = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
  assert.equal(eventIdFromQr(token({ sub: OTHER, evt: EVENT, qv: 1 })), EVENT);
  for (const bad of [undefined, null, "", "eyJ…", "a.b.c", token({ evt: "x" }), token({}), token(null)]) {
    assert.equal(eventIdFromQr(bad), null, String(bad));
  }
});
