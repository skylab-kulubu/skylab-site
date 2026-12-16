import StatsCards from "../components/sections/StatsCards";
import TeamsSection from "../components/sections/TeamsSection";
import BoardSection from "../components/sections/BoardSection";
import EventsSection from "../components/sections/EventsSection";
import SitesSection from "../components/sections/SitesSection";
import Header from "../components/layouts/Header";
import Footer from "../components/layouts/Footer";
import Hero from "../components/sections/Hero";
import IntroductionSection from "../components/sections/IntroductionSection";
import FeaturesSection from "../components/sections/FeaturesSection";
import Universe from "../components/ui/Universe";
import { ScrollReveal } from "../components/ui/ScrollReveal";
import {
  boardPeople,
  calendarUrls,
  coreOrigin,
  readPastEvents,
  readRoster,
  teamPeople,
  type TeamPeople,
} from "@/lib/core-public";
import { TEAM_CODES } from "../components/sections/teams/fromCollection";

export const dynamic = "force-dynamic";

export default async function Home() {
  // People come from core's public rosters, so a member's objection to the team pages
  // reaches the site too (core-backend docs/team-page-consent.md)
  const origin = coreOrigin(process.env.CORE_API_ORIGIN);
  const [yk, dk, pastEvents, ...teamRosters] = await Promise.all([
    readRoster(origin, "YK"),
    readRoster(origin, "DK"),
    readPastEvents(origin),
    ...TEAM_CODES.map((code) => readRoster(origin, code)),
  ]);
  const teams: Record<string, TeamPeople> = Object.fromEntries(
    TEAM_CODES.map((code, index) => [code, teamPeople(teamRosters[index])]),
  );

  return (
    <>
      <Universe
        speed={0.8}
        density={0.8}
        starSize={0.3}
        amplitude={1.0}
        revealDuration={2.5}
      />
      <Header />
        <div className="min-h-screen bg-transparent overflow-x-clip">
          <div className="relative z-10 w-full">
            <section
              id="home"
              className="relative min-h-svh w-full overflow-hidden flex flex-col"
            >
              <div className="h-16 md:h-20 shrink-0 w-full" />

              <div className="flex-1 flex flex-col items-center z-10 px-4">
                <div className="w-full flex flex-col items-center justify-center flex-1 space-y-10 md:space-y-16">
                  <Hero />
                  <div className="w-full max-w-7xl">
                    <StatsCards />
                  </div>
                </div>
              </div>

              <div className="w-full flex flex-col items-center justify-center pb-6 pt-4 md:pb-10 z-20 shrink-0">
                <ScrollReveal />
              </div>
            </section>

            <section className="relative flex flex-col min-h-screen">
              <div className="relative z-10 flex-1 px-4 md:px-8 py-12">
                <div className="max-w-7xl mx-auto">
                  <IntroductionSection />
                  <FeaturesSection />
                  <TeamsSection people={teams} />
                  <BoardSection
                    management={boardPeople(yk)}
                    supervision={boardPeople(dk)}
                  />
                  <EventsSection pastEvents={pastEvents} calendar={calendarUrls(origin)} />
                  <SitesSection />
                </div>
              </div>

              <div className="relative z-50 mt-auto">
                <Footer />
              </div>
            </section>
          </div>
        </div>
    </>
  );
}
