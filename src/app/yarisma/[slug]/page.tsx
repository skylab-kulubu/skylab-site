import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import CompetitionResult from "@/components/competition/CompetitionResult";
import { NothingToShow, ResultPage } from "@/components/competition/Page";
import SkylcnScope from "@/components/skylcn/SkylcnScope";
import { competitions } from "@/lib/competitions-core";
import { visitorAddress } from "@/lib/ticket-page";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tema?: string | string[] }>;
};

// For the metadata and for the page: the second finds the first one's answer in memory, or
// shares its read (competitions-core.ts).
async function readTable(slug: string) {
  const request = await headers();
  return competitions.table(slug, {
    // CORE_API_ORIGIN is API_BASE_URL, written into the build by next.config.ts.
    coreApiOrigin: process.env.CORE_API_ORIGIN,
    coreInternalUrl: process.env.CORE_INTERNAL_URL,
    visitor: visitorAddress(request.get("x-forwarded-for"), request.get("x-real-ip")),
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const answer = await readTable((await params).slug);
  const title = `${answer.kind === "found" ? answer.value.name : "Yarışma sonucu"} | SKY LAB`;
  const description = "Yarışmanın puan tablosu ve ilan edilen sonucu.";
  return {
    title,
    description,
    openGraph: { title, description },
    twitter: { title, description },
    // People's names are on it: out of search results.
    robots: { index: false, follow: false },
  };
}

// `?tema=acik` for a projector in a light room, dark otherwise, as /ekran.
export default async function CompetitionPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { tema } = await searchParams;
  const answer = await readTable(slug);
  if (answer.kind === "not-found") notFound();
  return (
    <SkylcnScope wide theme={tema === "acik" ? "light" : "dark"}>
      {answer.kind === "found" ? (
        <ResultPage>
          <CompetitionResult slug={slug} first={{ table: answer.value, readAt: answer.readAt }} />
        </ResultPage>
      ) : (
        <NothingToShow
          unavailable
          title="Sonuçlar şu an okunamıyor"
          description="Sonuç servisine şu anda ulaşılamıyor. Biraz sonra yeniden deneyin."
        />
      )}
    </SkylcnScope>
  );
}
