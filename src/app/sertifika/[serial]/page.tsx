import type { Metadata } from "next";
import {
  Badge,
  Card,
  DescriptionList,
  ErrorScene,
  StatusPage,
  pickErrorSceneVariant,
  statusSceneVariant,
  type DescriptionItem,
} from "@skylab-kulubu/skylcn-ui";
import { BadgeCheck, BadgeX, Download, House } from "lucide-react";
import LinkButton from "@/components/skylcn/LinkButton";
import { attendanceLine, type CertificateAttendance } from "@/lib/certificate-attendance";
import { certificateLookupUrl } from "@/lib/certificate-lookup";
import { certificatePdfPath } from "@/lib/certificate-pdf";
import { SERIAL_PATTERN } from "@/lib/certificate-serial";
import { coOrganizerNames, organizerName } from "@/lib/ticket-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sertifika Doğrulama | SKY LAB",
  description:
    "SKY LAB tarafından verilen bir sertifikanın geçerliliğini doğrulayın.",
  robots: {
    index: false,
    follow: false,
  },
};

type PublicCertificate = {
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

type LookupResult =
  | { kind: "found"; certificate: PublicCertificate }
  | { kind: "not-found" }
  | { kind: "unavailable" };

async function findCertificate(serial: string): Promise<LookupResult> {
  if (!SERIAL_PATTERN.test(serial)) return { kind: "not-found" };

  try {
    // CORE_API_ORIGIN is API_BASE_URL, written into the build by next.config.ts.
    const response = await fetch(
      certificateLookupUrl(process.env.CORE_API_ORIGIN, serial),
      { cache: "no-store" },
    );
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) return { kind: "unavailable" };
    return {
      kind: "found",
      certificate: (await response.json()) as PublicCertificate,
    };
  } catch {
    return { kind: "unavailable" };
  }
}

function formattedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long" }).format(date);
}

function HomeButton({ label }: { label: string }) {
  return (
    <LinkButton href="/">
      <House aria-hidden="true" />
      {label}
    </LinkButton>
  );
}

function EmptyState({
  result,
  serial,
}: {
  result: Exclude<LookupResult, { kind: "found" }>;
  serial: string;
}) {
  const unavailable = result.kind === "unavailable";

  return (
    <StatusPage
      as="div"
      className="min-h-0 flex-1 bg-transparent px-5 pt-10 pb-12"
      // The club's error scene above the page's own words: a random 404 drawing on each
      // visit; "kullanılamıyor" is a 503, which always draws the same one.
      scene={
        unavailable ? (
          <ErrorScene kind="unavailable" variant={statusSceneVariant("unavailable", 503)} />
        ) : (
          <ErrorScene kind="notFound" variant={pickErrorSceneVariant("notFound")} />
        )
      }
      title={unavailable ? "Doğrulama şu anda kullanılamıyor" : "Sertifika bulunamadı"}
      description={
        unavailable
          ? "Sertifika servisine şu anda ulaşılamıyor. Lütfen biraz sonra yeniden deneyin."
          : "Bu kod SKY LAB sertifika kayıtlarında bulunmuyor. Bağlantının tamamını kullandığınızdan emin olun."
      }
    >
      <p className="w-full rounded-lg border border-border bg-muted px-4 py-3 font-mono text-xs break-all text-muted-foreground">
        {serial}
      </p>
      <HomeButton label="Ana sayfaya dön" />
    </StatusPage>
  );
}

export default async function CertificateVerificationPage({
  params,
}: {
  params: Promise<{ serial: string }>;
}) {
  const { serial } = await params;
  const result = await findCertificate(serial);

  return result.kind !== "found" ? (
    <EmptyState result={result} serial={serial} />
  ) : (
    <CertificateDetails certificate={result.certificate} />
  );
}

function CertificateDetails({ certificate }: { certificate: PublicCertificate }) {
  const valid = certificate.status === "valid";
  // Core sends pdfUrl only for a valid certificate that has one; the button
  // opens the PDF on this site's address (/sertifika/{serial}.pdf), whichever
  // address core gives.
  const pdfUrl = valid && certificate.pdfUrl ? certificatePdfPath(certificate.serial) : null;
  const StatusIcon = valid ? BadgeCheck : BadgeX;
  const attendance = attendanceLine(certificate.attendance);
  const coOrganizers = coOrganizerNames(certificate.coOrganizerNames);
  const details: DescriptionItem[] = [
    { label: "Düzenleyen", value: organizerName(certificate.organizerName ?? "", certificate.ownerTeam ?? "") },
    ...(coOrganizers ? [{ label: "Ortak düzenleyen", value: coOrganizers }] : []),
    { label: "Verilme tarihi", value: formattedDate(certificate.issuedAt) },
    ...(!valid && certificate.revokedAt
      ? [{ label: "İptal tarihi", value: formattedDate(certificate.revokedAt) }]
      : []),
    ...(attendance ? [{ label: "Katılım", value: attendance }] : []),
    {
      label: "Sertifika kodu",
      value: <span className="font-mono text-xs break-all text-secondary-foreground">{certificate.serial}</span>,
    },
  ];

  return (
    <section className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-10 pb-12">
      <Badge tone={valid ? "success" : "danger"} size="md" className="self-start">
        <StatusIcon aria-hidden="true" />
        {valid ? "Geçerli sertifika" : "İptal edilmiş sertifika"}
      </Badge>
      <p className="mt-6 text-2xs font-medium tracking-label text-subtle-foreground uppercase">Sertifika sahibi</p>
      <h1 className="mt-2 text-3xl leading-tight font-semibold text-balance text-foreground-strong">
        {certificate.recipientName}
      </h1>
      <p className="mt-2 text-lg text-secondary-foreground">{certificate.eventName}</p>
      <p className="mt-3 text-sm leading-relaxed text-pretty text-muted-foreground">
        {valid
          ? "Bu sertifika SKY LAB kayıtlarıyla eşleşmektedir ve geçerlidir."
          : "Bu sertifika iptal edilmiştir ve artık geçerli bir belge olarak kullanılamaz."}
      </p>

      <Card className="mt-8 p-5">
        <DescriptionList items={details} />
      </Card>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {pdfUrl ? (
          <LinkButton href={pdfUrl} variant="primary">
            <Download aria-hidden="true" />
            PDF sertifikayı indir
          </LinkButton>
        ) : null}
        <HomeButton label="SKY LAB ana sayfası" />
      </div>
    </section>
  );
}
