"use client";

import { useEffect, useState } from "react";
import { SkylabMark } from "@skylab-kulubu/skylcn-ui";
import {
  askAgainMs,
  DISPLAY_KEY_HEADER,
  messageOf,
  qrSource,
  retryAfterMs,
  UNKNOWN_LINK,
  WAITING,
  type DisplayAnswer,
  type DisplayMessage,
  type DisplayNow,
} from "@/lib/attendance-display";
import styles from "./AttendanceDisplay.module.css";

type Shown = { kind: "nothing" } | { kind: "qr"; src: string; title: string } | { kind: "message"; message: DisplayMessage };

async function ask(displayKey: string): Promise<DisplayAnswer> {
  try {
    const response = await fetch("/ekran/simdi", {
      cache: "no-store",
      headers: { [DISPLAY_KEY_HEADER]: displayKey },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return { kind: "unknown" };
    if (response.status === 429) return { kind: "limited", retryMs: retryAfterMs(response.headers.get("Retry-After")) };
    if (!response.ok) return { kind: "failed" };
    return { kind: "now", now: (await response.json()) as DisplayNow };
  } catch {
    return { kind: "failed" };
  }
}

// The new QR is drawn before it takes the old one's place, so the screen never blinks.
async function drawn(src: string): Promise<void> {
  const image = new Image();
  image.src = src;
  await image.decode().catch(() => {});
}

// The screen in the room. It asks what to show and replaces only that: the page
// never reloads. When the answers stop, the last QR stays until it expires, then
// the screen says it is waiting; the first good answer brings the QR back.
export default function AttendanceDisplay({ displayKey }: { displayKey: string | null }) {
  const [shown, setShown] = useState<Shown>(
    displayKey ? { kind: "nothing" } : { kind: "message", message: UNKNOWN_LINK },
  );

  useEffect(() => {
    if (!displayKey) return;
    let stopped = false;
    let busy = false;
    let failures = 0;
    // A page woken early (below) still keeps to core's budget and its Retry-After.
    let notBefore = 0;
    let next: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (stopped || busy) return;
      busy = true;
      clearTimeout(next);
      const askedAt = performance.now();
      const answer = await ask(displayKey);
      const src = answer.kind === "now" && answer.now.svg ? qrSource(answer.now.svg) : null;
      if (src) await drawn(src);
      busy = false;
      if (stopped) return;

      failures = answer.kind === "failed" ? failures + 1 : 0;
      if (answer.kind === "now") {
        clearTimeout(expiry);
        setShown(
          src
            ? { kind: "qr", src, title: answer.now.title }
            : { kind: "message", message: messageOf(answer.now) },
        );
        // Counted from the question, so the QR goes a moment early rather than late.
        expiry = setTimeout(
          () => setShown({ kind: "message", message: WAITING }),
          askedAt + answer.now.validMs - performance.now(),
        );
      } else if (answer.kind === "unknown") {
        clearTimeout(expiry);
        setShown({ kind: "message", message: UNKNOWN_LINK });
      } else {
        setShown((current) => (current.kind === "nothing" ? { kind: "message", message: WAITING } : current));
      }
      const wait = askAgainMs(answer, failures);
      notBefore = performance.now() + (answer.kind === "limited" ? wait : 5000);
      next = setTimeout(() => void tick(), wait);
    };

    // The computer woke up or its network came back: do not wait for the timer.
    const wake = () => {
      if (document.visibilityState === "visible" && performance.now() >= notBefore) void tick();
    };

    void tick();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stopped = true;
      clearTimeout(next);
      clearTimeout(expiry);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [displayKey]);

  // The screen does not go to sleep. The browser lets the lock go when the page is hidden.
  useEffect(() => {
    let closed = false;
    let held: WakeLockSentinel | null = null;
    const keepAwake = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      if (held && !held.released) return;
      navigator.wakeLock
        .request("screen")
        .then((lock) => {
          if (closed || (held && !held.released)) {
            lock.release().catch(() => {});
            return;
          }
          held = lock;
        })
        .catch(() => {});
    };
    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", keepAwake);
      held?.release().catch(() => {});
    };
  }, []);

  const qr = shown.kind === "qr" ? shown : null;
  const message = shown.kind === "message" ? shown.message : null;

  return (
    <div className={styles.screen} data-qr={qr ? "" : undefined}>
      {qr ? (
        <div className={styles.qr}>
          {/* A data: address, already the right size: nothing for next/image to do. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr.src} alt="Yoklama QR kodu" />
        </div>
      ) : null}
      <div className={styles.text}>
        <p className={styles.brand}>
          <SkylabMark size={32} />
          SKY LAB
        </p>
        <div className={styles.words} aria-live="polite">
          {qr ? (
            <>
              <h1 className={styles.title}>{qr.title || "Oturum yoklaması"}</h1>
              <p className={styles.hint}>Yoklama için telefonunun kamerasıyla okut</p>
            </>
          ) : message ? (
            <>
              {message.above ? <p className={styles.hint}>{message.above}</p> : null}
              <h1 className={styles.title}>{message.title}</h1>
              {message.below ? <p className={styles.hint}>{message.below}</p> : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
