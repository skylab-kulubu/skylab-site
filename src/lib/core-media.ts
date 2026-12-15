// Where the site's CMS image bridge sends uploads: core's /v1/media.
//
// Core's origin comes from API_BASE_URL, which the image build sets for each
// environment (production api., sandbox sandbox-api.). An image built without
// it falls back to the CMS host's origin, which core shared until the CMS
// moved to its own domain.
export function coreMediaUrl(apiBaseUrl: string | undefined, cmsUrl: string): string {
  return `${new URL(apiBaseUrl || cmsUrl).origin}/v1/media`;
}

// The refusals after which the picture is sent again without a purpose: a core that does not
// take CMS images yet or cannot read now who edits the site, and a kind of picture (AVIF) it
// keeps only as it came. Not purpose_forbidden: that person edits no site.
const WITHOUT_PURPOSE = new Set(["purpose_not_available", "media_type_not_allowed"]);

/**
 * Sends a CMS picture to core as a `cms_image`: core stores it with two small copies, `card`
 * (400 px on its longer side) and `page` (1200 px), served by the CDN (core-backend
 * docs/media-lifecycle.md, Sizes).
 */
export async function uploadCmsImage(
  target: string,
  authorization: string | null,
  form: FormData,
): Promise<{ status: number; statusText: string; body: Record<string, any> | null }> {
  const send = async () => {
    const response = await fetch(target, {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: form,
      cache: "no-store",
    });
    const body = await response.json().catch(() => null);
    return { status: response.status, statusText: response.statusText, body };
  };
  form.set("purpose", "cms_image");
  const answer = await send();
  if (!WITHOUT_PURPOSE.has(answer.body?.code)) return answer;
  form.delete("purpose");
  return send();
}

/**
 * The address the content keeps: the `page` copy, which is the picture itself when it is no
 * larger than 1200 px. A `page` copy's address also tells the site where `card` is
 * (src/lib/ready-copies.ts). A GIF keeps its own address: its copies are its first frame,
 * still.
 */
export const contentAddress = (media: Record<string, any> | null): string | undefined =>
  media?.type === "image/gif" ? media.url : (media?.sizes?.page?.url ?? media?.url);
