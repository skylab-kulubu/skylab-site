// How long an answer may stand in for one that cannot be read. Past it a page shows what it
// shows without the answer, so what was taken off meanwhile does not stay for good.
export const LAST_GOOD_MS = 60 * 60_000;

export type LastGood<T> = { at: number; value: T };

export function stillGood<T>(last: LastGood<T> | undefined): last is LastGood<T> {
  return last !== undefined && Date.now() - last.at < LAST_GOOD_MS;
}
