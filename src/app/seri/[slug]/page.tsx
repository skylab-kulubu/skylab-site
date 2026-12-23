import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ListItem, ListPanel, TabsNav, type TabsNavItem } from "@skylab-kulubu/skylcn-ui";
import { NothingToShow, ResultPage } from "@/components/competition/Page";
import SeriesTable from "@/components/competition/SeriesTable";
import { dayText, periodText, seriesChoice, type Series, type SeriesChoice } from "@/lib/competitions";
import { competitions, type CoreOptions } from "@/lib/competitions-core";
import { visitorAddress } from "@/lib/ticket-page";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ donem?: string | string[]; yil?: string | string[] }>;
};

async function coreOptions(): Promise<CoreOptions> {
  const request = await headers();
  return {
    // CORE_API_ORIGIN is API_BASE_URL, written into the build by next.config.ts.
    coreApiOrigin: process.env.CORE_API_ORIGIN,
    coreInternalUrl: process.env.CORE_INTERNAL_URL,
    visitor: visitorAddress(request.get("x-forwarded-for"), request.get("x-real-ip")),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const answer = await competitions.series((await params).slug, await coreOptions());
  const title = `${answer.kind === "found" ? `${answer.value.name} puan tablosu` : "Yarışma serisi"} | SKY LAB`;
  const description = "Yarışma serisinin dönem ve yıl puan tablosu.";
  return {
    title,
    description,
    openGraph: { title, description },
    twitter: { title, description },
    // People's names are on it: out of search results.
    robots: { index: false, follow: false },
  };
}

const periodHref = (slug: string) => `?donem=${encodeURIComponent(slug)}`;
const seasonHref = (id: string) => `?yil=${encodeURIComponent(id)}`;

// The latest period first, then the years.
function tabs(series: Series): TabsNavItem[] {
  return [
    ...series.periods.toReversed().map(({ slug, name }) => ({ href: periodHref(slug), label: name })),
    ...series.seasons.toReversed().map(({ id, name }) => ({ href: seasonHref(id), label: `${name} (tüm yıl)` })),
  ];
}

function chosen(series: Series, choice: SeriesChoice): { name: string; dates: string; href?: string } {
  if (choice.kind === "period") {
    const period = series.periods.find(({ slug }) => slug === choice.slug);
    return { name: period?.name ?? "", dates: period ? periodText(period) : "", href: periodHref(choice.slug) };
  }
  if (choice.kind === "season") {
    return { name: `${series.seasons.find(({ id }) => id === choice.id)?.name ?? ""} yılı`, dates: "", href: seasonHref(choice.id) };
  }
  return { name: "Bütün sonuçlar", dates: "" };
}

function Unavailable() {
  return (
    <NothingToShow
      unavailable
      title="Puan tablosu şu an okunamıyor"
      description="Sonuç servisine şu anda ulaşılamıyor. Biraz sonra yeniden deneyin."
    />
  );
}

export default async function SeriesPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const options = await coreOptions();
  const found = await competitions.series(slug, options);
  if (found.kind === "not-found") notFound();
  if (found.kind === "unavailable") return <Unavailable />;

  const series = found.value;
  const choice = seriesChoice(series, await searchParams);
  if (!choice) notFound();
  const [rows, rounds] = await Promise.all([
    competitions.seriesRows(slug, choice, options),
    choice.kind === "season" ? null : competitions.seriesRounds(slug, choice, options),
  ]);
  if (rows.kind === "not-found" || rounds?.kind === "not-found") notFound();
  if (rows.kind === "unavailable" || rounds?.kind === "unavailable") return <Unavailable />;

  const items = tabs(series);
  const { name, dates, href } = chosen(series, choice);
  return (
    <ResultPage>
      <h1 className="text-3xl leading-tight font-semibold text-balance wrap-anywhere text-foreground-strong">{series.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{series.organizer}</p>
      {items.length > 0 ? <TabsNav aria-label="Dönem ve yıl" items={items} activeHref={href} className="mt-6" /> : null}

      <h2 className="mt-8 text-lg font-semibold text-foreground-strong">{name}</h2>
      <p className="mt-1 text-sm leading-relaxed text-pretty text-muted-foreground">
        {dates ? `${dates}. ` : ""}Tabloda yalnız ilan edilmiş sonuçlar sayılır.
      </p>
      <div className="mt-6">
        <SeriesTable label={`${series.name}, ${name} puan tablosu`} rows={rows.value} />
      </div>

      {rounds && rounds.value.length > 0 ? (
        <>
          <h2 className="mt-10 mb-4 text-lg font-semibold text-foreground-strong">Yarışmalar</h2>
          <ListPanel status={{ kind: "ready" }}>
            {rounds.value.map((round) => (
              <ListItem
                key={round.slug}
                href={`/yarisma/${round.slug}`}
                title={round.name}
                subtitle={round.startsAt ? dayText(round.startsAt) : undefined}
              />
            ))}
          </ListPanel>
        </>
      ) : null}
    </ResultPage>
  );
}
