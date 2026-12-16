"use client";

import { CalendarDays, CalendarPlus } from "lucide-react";
import type { PastEvent } from "@/lib/core-public";
import { cn } from "@/lib/utils";

const dayFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

function eventDay(event: PastEvent): string {
  const at = event.startDate ?? event.endDate;
  if (!at) return "";
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : dayFormat.format(date);
}

/**
 * Geçmiş etkinlikler and the calendar to subscribe to, from core (GET /v1/events?period=past,
 * /v1/public/events.ics): the newest ended Events, a cancelled one marked so.
 */
export function PastEvents({
  events,
  calendar,
  isVisible,
}: {
  /** null: core could not be read. */
  events: PastEvent[] | null;
  calendar: { subscribe: string; file: string };
  isVisible: boolean;
}) {
  return (
    <div
      className={cn(
        "mt-6 md:mt-10 transition-all duration-1000 ease-out",
        isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6",
      )}
      style={{ transitionDelay: "400ms" }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <h3 className="text-lg md:text-xl font-semibold text-white">Geçmiş etkinlikler</h3>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <a
            href={calendar.subscribe}
            className="liquid-glass inline-flex items-center gap-2 rounded-xl px-4 py-2 text-white transition-all duration-300 hover:scale-[1.03]"
            style={{ "--c-rgb": "168, 85, 247" } as React.CSSProperties}
          >
            <CalendarPlus className="w-4 h-4" aria-hidden />
            Takvime abone ol
          </a>
          <a href={calendar.file} className="text-purple-300 hover:underline">
            .ics dosyası
          </a>
        </div>
      </div>
      {events === null ? (
        <p className="text-sm text-white/60">Geçmiş etkinlikler şu an okunamıyor.</p>
      ) : events.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Geçmiş etkinlikler">
          {events.map((event) => {
            const cancelled = event.status === "cancelled";
            return (
              <li
                key={event.id}
                className="glass-panel rounded-2xl p-4 flex flex-col gap-1.5"
              >
                <span className="flex items-center gap-2 text-xs text-white/60">
                  <CalendarDays className="w-3.5 h-3.5" aria-hidden />
                  {eventDay(event)}
                  {cancelled ? (
                    <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-red-200">
                      İptal edildi
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "text-base font-semibold text-white",
                    cancelled && "line-through decoration-white/40",
                  )}
                >
                  {event.name}
                </span>
                {event.organizerName || event.location ? (
                  <span className="text-sm text-white/60">
                    {[event.organizerName, event.location].filter(Boolean).join(" · ")}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-white/60">Geçmiş etkinlik yok.</p>
      )}
    </div>
  );
}
