const MARK = "skylab:version-skew-reload";
/** A second failure this soon is not cured by a reload. */
const ONCE_IN_MS = 5 * 60_000;

/**
 * Whether the error is this page being older than the server: a file of its build is gone
 * (ChunkLoadError; CSS_CHUNK_LOAD_FAILED for a webpack stylesheet), or the server does not know its
 * Server Action any more (Next's UnrecognizedActionError, known by the name it sets itself).
 */
export function isVersionSkew(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name, code, message } = error as { name?: unknown; code?: unknown; message?: unknown };
  if (name === "UnrecognizedActionError") return true;
  if (name !== "ChunkLoadError" && code !== "CSS_CHUNK_LOAD_FAILED") return false;
  return typeof message === "string" && message.includes("/_next/static/");
}

/** Notes this tab's reload; false when one was just made or cannot be remembered. */
function markReload(): boolean {
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(MARK));
    if (last > 0 && now - last < ONCE_IN_MS) return false;
    window.sessionStorage.setItem(MARK, String(now));
    return window.sessionStorage.getItem(MARK) === String(now);
  } catch {
    return false;
  }
}

/**
 * Loads the page again, once, when it is older than the server; true when it does. Otherwise the
 * caller's error screen stays: a second failure within five minutes, storage closed (nothing would
 * stop a loop), no connection, any other error.
 * The error screen has already taken the place of what broke, a form in it included; only a form
 * mounted outside it can still have the browser ask (`beforeunload`).
 */
export function recoverFromVersionSkew(error: unknown, reload: () => void): boolean {
  if (!isVersionSkew(error) || window.navigator.onLine === false || !markReload()) return false;
  reload();
  return true;
}
