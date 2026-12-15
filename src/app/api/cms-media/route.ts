import { cmsConfig } from "@/lib/cms-config";
import { contentAddress, coreMediaUrl, uploadCmsImage } from "@/lib/core-media";

// CORE_API_ORIGIN is API_BASE_URL, written into the build by next.config.ts:
// the site's runtime environment does not carry API_BASE_URL.
const coreMedia = coreMediaUrl(process.env.CORE_API_ORIGIN, cmsConfig.baseUrl);

// The CMS image editor (inscribed 1.x) posts here and reads the uploaded
// image's address from `data.url`, the Java-era response envelope. Core's
// /v1/media answers with the media object itself, so forward the upload with
// the editor's token and wrap the answer in the shape the editor expects.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ detail: "Dosya okunamadı." }, { status: 400 });

  let answer: Awaited<ReturnType<typeof uploadCmsImage>>;
  try {
    answer = await uploadCmsImage(coreMedia, request.headers.get("authorization"), form);
  } catch {
    return Response.json(
      { detail: "Görsel yükleme servisine ulaşılamadı." },
      { status: 502 },
    );
  }

  const { status, statusText, body } = answer;
  if (status < 200 || status >= 300) {
    return Response.json(body ?? { detail: statusText }, { status });
  }
  return Response.json({ data: { ...body, url: contentAddress(body) } }, { status });
}
