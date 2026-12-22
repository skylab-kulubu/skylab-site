"use client";

import { useEffect, useState } from "react";
import { SkylabMark } from "@skylab-kulubu/skylcn-ui";
import {
  askAgainMs,
  DISPLAY_KEY_HEADER,
  messageOf,
  qrSource,
  retryAfterMs,
  stopwatch,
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
    if (response.status === 404) {
      // Only this site's own answer names the link; a proxy's 404 or an older version's passes.
      const problem = (await response.json().catch(() => null)) as { code?: unknown } | null;
      return { kind: problem?.code === "not_found" ? "unknown" : "failed" };
    }
    if (response.status === 429) return { kind: "limited", retryMs: retryAfterMs(response.headers.get("Retry-After")) };
    if (!response.ok) return { kind: "failed" };
    return { kind: "now", now: (await response.json()) as DisplayNow };
  } catch {
    return { kind: "failed" };
  }
}

// The new QR is drawn before it takes the old one's place, so the screen never blinks. A
// second at most: while the tab or the OBS scene is hidden the browser may put drawing off.
async function drawn(src: string): Promise<void> {
  const image = new Image();
  image.src = src;
  await Promise.race([image.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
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
    let stale = 0;
    // A page woken early (below) still keeps to core's budget and its Retry-After.
    let sinceAnswer = stopwatch();
    let pause = 0;
    // How long what the screen shows still holds.
    let expiresIn = () => Infinity;
    let next: ReturnType<typeof setTimeout> | undefined;

    const askAgain = (wait: number, earliest: number) => {
      sinceAnswer = stopwatch();
      pause = earliest;
      next = setTimeout(() => void tick(), wait);
    };

    const tick = async () => {
      if (stopped || busy) return;
      busy = true;
      clearTimeout(next);
      const elapsed = stopwatch();
      const answer = await ask(displayKey);
      const src = answer.kind === "now" && answer.now.svg ? qrSource(answer.now.svg) : null;
      if (src) await drawn(src);
      busy = false;
      if (stopped) return;

      failures = answer.kind === "failed" ? failures + 1 : 0;
      if (answer.kind === "now") {
        // Counted from the question, so the QR goes a moment early rather than late.
        expiresIn = () => answer.now.validMs - elapsed();
        if (expiresIn() <= 0) {
          // The computer slept, or the tab stood still, while the answer came: it is old
          // already. Asked again at once, then every few seconds should that repeat.
          expiresIn = () => Infinity;
          setShown({ kind: "message", message: WAITING });
          stale += 1;
          const wait = stale > 1 ? 5000 : 0;
          askAgain(wait, wait);
          return;
        }
        stale = 0;
        setShown(
          src
            ? { kind: "qr", src, title: answer.now.title }
            : { kind: "message", message: messageOf(answer.now) },
        );
      } else if (answer.kind === "unknown") {
        expiresIn = () => Infinity;
        setShown({ kind: "message", message: UNKNOWN_LINK });
      } else {
        setShown((current) => (current.kind === "nothing" ? { kind: "message", message: WAITING } : current));
      }
      const wait = askAgainMs(answer, failures);
      askAgain(wait, answer.kind === "limited" ? wait : 5000);
    };

    // The computer woke up or its network came back: do not wait for the timer.
    const wake = () => {
      if (document.visibilityState === "visible" && sinceAnswer() >= pause) void tick();
    };

    // Looked at often instead of one long timer, which would stand still in sleep and
    // leave an old QR on the screen after it.
    const expire = () => {
      if (expiresIn() > 0) return;
      expiresIn = () => Infinity;
      setShown({ kind: "message", message: WAITING });
      wake();
    };
    const expiry = setInterval(expire, 500);
    const woken = () => {
      expire();
      wake();
    };

    void tick();
    document.addEventListener("visibilitychange", woken);
    window.addEventListener("online", woken);
    return () => {
      stopped = true;
      clearTimeout(next);
      clearInterval(expiry);
      document.removeEventListener("visibilitychange", woken);
      window.removeEventListener("online", woken);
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
