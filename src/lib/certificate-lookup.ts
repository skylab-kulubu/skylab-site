// Where /sertifika/[serial] looks a certificate up: core's public
// GET /v1/public/certificates/{serial}.
//
// Core's origin is CORE_API_ORIGIN, which next.config.ts writes into the
// build from API_BASE_URL (production api., sandbox sandbox-api.), so the
// sandbox site asks sandbox core. An image built without it falls back to
// production core, as the page did before.
import type { CertificateAttendance } from "./certificate-attendance.ts";
import { SERIAL_PATTERN } from "./certificate-serial.ts";
import { internalCoreOrigin } from "./ticket-page.ts";

const PRODUCTION_CORE = "https://api.yildizskylab.com";

export function certificateLookupUrl(coreApiOrigin: string | undefined, serial: string): string {
  const origin = new URL(coreApiOrigin || PRODUCTION_CORE).origin;
  return `${origin}/v1/public/certificates/${serial.toUpperCase()}`;
}

export type PublicCertificate = {
  serial: string;
  recipientName: string;
  eventName: string;
  ownerTeam: string;
  // Who organized it, as core names it (left out by an older core).
  organizerName?: string;
  // The Co-organizer teams it was issued with (left out for none, for an
  // older certificate and by an older core).
  coOrganizerNames?: string;
  status: "valid" | "revoked";
  verifyUrl: string;
  pdfUrl?: string;
  issuedAt: string;
  revokedAt?: string;
  // The attendance it was issued on (left out for an older certificate and
  // by an older core).
  attendance?: CertificateAttendance;
};

export type CertificateLookup =
  | { kind: "found"; certificate: PublicCertificate }
  | { kind: "not-found" }
  | { kind: "unavailable" };

// Asked as the ticket page asks (findTicket, src/lib/ticket-page.ts): over
// CORE_INTERNAL_URL when set, with the visitor's address as X-Forwarded-For,
// since core limits its public certificate routes per client. Without it every
// visitor would share this server's allowance.
export async function findCertificate(
  serial: string,
  coreApiOrigin: string | undefined,
  {
    fetchImpl = fetch,
    visitor = null,
    coreInternalUrl,
  }: { fetchImpl?: typeof fetch; visitor?: string | null; coreInternalUrl?: string } = {},
): Promise<CertificateLookup> {
  if (!SERIAL_PATTERN.test(serial)) return { kind: "not-found" };
  try {
    const response = await fetchImpl(
      certificateLookupUrl(internalCoreOrigin(coreInternalUrl) ?? coreApiOrigin, serial),
      {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
        ...(visitor ? { headers: { "X-Forwarded-For": visitor } } : {}),
      },
    );
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) return { kind: "unavailable" };
    return { kind: "found", certificate: (await response.json()) as PublicCertificate };
  } catch {
    return { kind: "unavailable" };
  }
}
