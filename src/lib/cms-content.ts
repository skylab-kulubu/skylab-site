// The site's published content, read by the root layout for every page, the ticket, the door,
// the certificate and the attendance display too, which show none of it. inscribed's own read
// has no time limit, so a CMS that hangs would keep all of them blank.
import type { createCmsPage } from "inscribed/page";
import { RETRY_MS, stillGood, type LastGood } from "./last-good.ts";

export type CmsTransport = NonNullable<Parameters<typeof createCmsPage>[0]["transport"]>;
type ReadSite = NonNullable<CmsTransport["getSiteContent"]>;
type SiteContent = Awaited<ReturnType<ReadSite>>;

// How long the CMS has to answer; past it the page goes out without it.
const CMS_TIMEOUT_MS = 3000;

/**
 * inscribed's tokenless read of the whole site (GET /cms/public/{clientKey}/content/all) with
 * a time limit. When it fails, the content last read stands in (LAST_GOOD_MS); without one the
 * error goes to inscribed, which renders every block's default. The CMS is asked again
 * RETRY_MS later; the pages until then get the same without waiting for it.
 */
export function siteContentReader(
  { baseUrl, clientKey }: { baseUrl: string; clientKey: string | null },
  { fetchImpl = fetch, timeoutMs = CMS_TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): ReadSite {
  const address = `${baseUrl}/cms/public/${encodeURIComponent(clientKey ?? "")}/content/all`;
  let last: LastGood<SiteContent> | undefined;
  let failed: { at: number; error: unknown } | undefined;
  return async ({ cache } = {}) => {
    if (failed && Date.now() - failed.at < RETRY_MS) {
      if (stillGood(last)) return last.value;
      throw failed.error;
    }
    try {
      const response = await fetchImpl(address, {
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        // inscribed's cache tags, as its own transport passes them on
        ...(cache ? { next: { revalidate: cache.revalidate ?? false, tags: cache.tags ?? [] } } : {}),
      });
      if (!response.ok) throw new Error(`the CMS answered ${response.status}`);
      const site = (await response.json()) as SiteContent;
      if (!Array.isArray(site?.pages) || !Array.isArray(site.global)) {
        throw new Error("the CMS answered with something else than the site's content");
      }
      last = { at: Date.now(), value: site };
      failed = undefined;
      return site;
    } catch (error) {
      failed = { at: Date.now(), error };
      const kept = stillGood(last);
      console.error(`[cms] content could not be read, rendering ${kept ? "the last one read" : "without it"}`, error);
      if (kept) return last!.value;
      throw error;
    }
  };
}
