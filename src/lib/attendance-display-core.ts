// The server's question to core for the attendance display (/ekran/simdi).

import { displayFromCore, isDisplayKey, retryAfterMs, type DisplayAnswer } from "./attendance-display.ts";
import { coreOrigin, internalCoreOrigin } from "./ticket-page.ts";

// Asked as the ticket page asks (findCheckIns): over CORE_INTERNAL_URL when
// set, with the visitor's address, since core also counts per client address.
// Nothing is logged: the address holds the key.
export async function findDisplay(
  key: string,
  coreApiOrigin: string | undefined,
  {
    fetchImpl = fetch,
    visitor = null,
    coreInternalUrl,
    now = () => new Date(),
  }: { fetchImpl?: typeof fetch; visitor?: string | null; coreInternalUrl?: string; now?: () => Date } = {},
): Promise<DisplayAnswer> {
  if (!isDisplayKey(key)) return { kind: "unknown" };
  try {
    const origin = coreOrigin(internalCoreOrigin(coreInternalUrl) ?? coreApiOrigin);
    const response = await fetchImpl(`${origin}/v1/attendance-displays/${key}/current`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      ...(visitor ? { headers: { "X-Forwarded-For": visitor } } : {}),
    });
    if (response.status === 404) {
      // Only core's own "not found" names the link; a proxy's 404 (core restarting) passes.
      const problem = (await response.json().catch(() => null)) as { code?: unknown } | null;
      return { kind: problem?.code === "not_found" ? "unknown" : "failed" };
    }
    if (response.status === 429) return { kind: "limited", retryMs: retryAfterMs(response.headers.get("Retry-After")) };
    if (!response.ok) return { kind: "failed" };
    const answer = displayFromCore(await response.json(), now());
    return answer ? { kind: "now", now: answer } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
