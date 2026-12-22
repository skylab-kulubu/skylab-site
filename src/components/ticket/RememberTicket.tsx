"use client";

import { useEffect } from "react";
import { forgetTicketKey, keepUntil, pruneRememberedTickets, rememberTicket } from "@/lib/door-ticket-memory";

type Props = {
  ticketKey: string;
  eventId: string | null;
  // Already shortened ("Ayşe Y."): the whole name is not stored.
  name: string;
  active: boolean;
  // The ticket opens no door (cancelled, or on the waiting list).
  refused: boolean;
  eventStart: string | null;
  eventEnd: string | null;
};

// Leaves the opened ticket on this device for the door page (see
// door-ticket-memory.ts), and takes it back once it opens no door. Draws nothing.
export default function RememberTicket({ ticketKey, eventId, name, active, refused, eventStart, eventEnd }: Props) {
  useEffect(() => {
    let storage: Storage;
    try {
      storage = window.localStorage;
    } catch {
      return;
    }
    const now = Date.now();
    if (refused) forgetTicketKey(storage, ticketKey, now);
    else if (active && eventId) {
      rememberTicket(storage, eventId, { key: ticketKey, name, until: keepUntil(eventStart, eventEnd, now) }, now);
    } else pruneRememberedTickets(storage, now);
  }, [ticketKey, eventId, name, active, refused, eventStart, eventEnd]);
  return null;
}
