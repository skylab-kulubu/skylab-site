"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useCmsBlock, EditableList } from "inscribed";
import { useCmsContext } from "@/hooks/use-cms-context";
import { teams as defaultTeams } from "@/lib/data";
import { useScrollReveal } from "@/hooks/use-scroll-reveal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { cn } from "@/lib/utils";
import { richTextHtml } from "@/lib/rich-text";
import TeamsCollection from "./teams/TeamsCollection";
import { teamCode } from "./teams/fromCollection";
import type { TeamPeople } from "@/lib/core-public";
import { extractDominantColor } from "@/lib/color-extractor";
import { ReadyImage } from "@/components/ui/ReadyImage";
import type { RGB } from "@/lib/data/types";

const extractionCache = new Map<string, RGB>();

const getImgSrc = (logo: any): string | null => {
  if (!logo) return null;
  const src = typeof logo === "string" ? logo : logo.src;
  return src || null;
};

const isArgeCat = (cat: any): boolean =>
  String(cat ?? "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase() === "arge";

const normalizeListTeam = (team: any, index: number, active: string) => {
  const fallbackId =
    team.id ||
    (team.name
      ? `team-${team.name
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, "-")}`
      : `new-team-${index}`);

  const fallbackCategory =
    (team.category || "").trim() === "" ? active : team.category;

  return { ...team, id: fallbackId, category: fallbackCategory };
};

function TeamLogoButton({
  team,
  isActive,
  isHovered,
  showAnimations,
  onSelect,
  onHoverStart,
  onHoverEnd,
  teamColor = { r: 168, g: 85, b: 247 },
}: {
  team: any;
  isActive: boolean;
  isHovered: boolean;
  showAnimations: boolean;
  onSelect: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  teamColor?: RGB;
}) {
  const showColor = isActive || isHovered;
  const rgb = `${teamColor.r}, ${teamColor.g}, ${teamColor.b}`;
  const brighten = (val: number) => Math.min(255, val + 80);
  const brightRgb = `${brighten(teamColor.r)}, ${brighten(teamColor.g)}, ${brighten(teamColor.b)}`;

  return (
    <button
      onClick={onSelect}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      aria-label={team.name}
      aria-pressed={isActive}
      className={cn(
        "relative group transition-all duration-700 cursor-pointer ease-out flex-none flex justify-center items-center",
        showAnimations ? "opacity-100 scale-100" : "opacity-0 scale-75",
      )}
      style={{
        width: "clamp(48px, 4vw, 64px)",
        aspectRatio: "1",
      }}
    >
      <div
        className="absolute inset-0 rounded-full transition-all duration-500 ease-out pointer-events-none"
        style={{
          background:
            isActive || isHovered
              ? `radial-gradient(circle, rgba(${rgb}, 0.5) 0%, rgba(${rgb}, 0.2) 50%, transparent 100%)`
              : "transparent",
          filter: "blur(18px)",
          opacity: isActive ? 1 : isHovered ? 0.7 : 0,
          transform: isActive ? "scale(1.5)" : "scale(1.3)",
          zIndex: 0,
        }}
      />

      <div className="relative w-full h-full z-10 flex items-center justify-center pointer-events-none">
        {getImgSrc(team.logoWhite) ? (
          <ReadyImage
            key={`${team.id}-white`}
            src={getImgSrc(team.logoWhite)!}
            alt=""
            loading="lazy"
            fill
            sizes="64px"
            className={cn(
              "object-contain transition-all duration-500 ease-out",
              showColor ? "opacity-0 invisible" : "opacity-100 visible",
            )}
          />
        ) : (
          <span className="text-white/20 text-[10px] font-bold uppercase truncate">
            {team.name ? team.name.slice(0, 3) : "NEW"}
          </span>
        )}

        {getImgSrc(team.logoColor) && (
          <ReadyImage
            key={`${team.id}-color`}
            src={getImgSrc(team.logoColor)!}
            alt=""
            loading="lazy"
            fill
            sizes="64px"
            className={cn(
              "object-contain transition-all duration-500 ease-out absolute inset-0",
              showColor ? "opacity-100 visible" : "opacity-0 invisible",
            )}
          />
        )}
      </div>

      <div
        className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-full transition-all duration-500 pointer-events-none z-20"
        style={{
          width: isActive ? "6px" : "0px",
          height: isActive ? "6px" : "0px",
          background: `linear-gradient(135deg, rgba(${brightRgb}, 0.9) 0%, rgba(${rgb}, 1) 100%)`,
          boxShadow: isActive ? `0 0 24px rgba(${rgb}, 0.9)` : "none",
        }}
      />
    </button>
  );
}

export default function TeamsSection({
  people = {},
}: {
  /** Each team's leaders and member count from core's public roster, by code. */
  people?: Record<string, TeamPeople>;
}) {
  return (
    <TeamsCollection>
      {(argeTeams: any[]) => <TeamsSectionInner argeTeams={argeTeams} people={people} />}
    </TeamsCollection>
  );
}

/** "Lider: Ada Lovelace, Grace Hopper · 24 üye": who leads the team and how many are in it. */
function TeamPeopleLine({ people }: { people?: TeamPeople }) {
  if (!people || (people.count === null && people.leaders.length === 0)) return null;
  const parts: string[] = [];
  if (people.leaders.length) {
    parts.push(
      `${people.leaders.length > 1 ? "Liderler" : "Lider"}: ${people.leaders
        .map((leader) => leader.name)
        .join(", ")}`,
    );
  }
  if (people.count) parts.push(`${people.count} üye`);
  if (!parts.length) return null;
  return (
    <p className="mt-4 text-sm md:text-base text-white/60" data-testid="team-people">
      {parts.join(" · ")}
    </p>
  );
}

function TeamsSectionInner({
  argeTeams,
  people,
}: {
  argeTeams: any[];
  people: Record<string, TeamPeople>;
}) {
  const [isMounted, setIsMounted] = useState(false);
  const [hoveredTeam, setHoveredTeam] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isButtonHovering, setIsButtonHovering] = useState(false);
  const transitionTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const userPickedCategory = useRef(false);
  const { isAdmin, setActiveBlock } = useCmsContext();

  const { ref: sectionRef, isVisible } = useScrollReveal(0.15);

  const teamsBlock = useCmsBlock("teams.list", {
    blockType: "ObjectArray",
    defaultValue: [],
  });
  const listRaw: any[] = Array.isArray(teamsBlock.value)
    ? teamsBlock.value
    : defaultTeams;

  const categories = useMemo(() => {
    const fromArge = argeTeams.map((t) => t.category).filter(Boolean);
    const fromList = listRaw
      .map((t: any) => (t.category || "").trim())
      .filter((c: string) => c.length > 0 && !isArgeCat(c));
    const cats = Array.from(new Set([...fromArge, ...fromList]));
    if (isAdmin && !cats.some((c) => c.trim().toLowerCase() === "sosyal")) {
      cats.push("Sosyal");
    }
    return cats.length > 0 ? cats : ["Ar-Ge", "Sosyal"];
  }, [argeTeams, listRaw, isAdmin]);

  const [activeCategory, setActiveCategory] = useState<string>(() => {
    return categories.find(isArgeCat) ?? categories[0] ?? "Ar-Ge";
  });

  const listOthers = useMemo(() => {
    return listRaw
      .map((t: any, i: number) => ({
        team: normalizeListTeam(t, i, activeCategory),
        rawCategory: t.category,
      }))
      .filter((x) => !isArgeCat(x.rawCategory))
      .map((x) => x.team);
  }, [listRaw, activeCategory]);

  const teamsList = useMemo(
    () => [...argeTeams, ...listOthers],
    [argeTeams, listOthers],
  );

  const [teamColors, setTeamColors] = useState<Record<string, RGB>>({});

  const teamsImageCacheKey = teamsList
    .map((team) => `${team.id || team.name}:${getImgSrc(team.logoColor) || ""}`)
    .join("|");

  useEffect(() => {
    let isActive = true;
    const loadColors = async () => {
      const newColors: Record<string, RGB> = {};
      await Promise.all(
        teamsList.map(async (team) => {
          const key = team.id || team.name;
          const imgSrc = getImgSrc(team.logoColor);
          if (!imgSrc) {
            newColors[key] = { r: 168, g: 85, b: 247 };
            return;
          }
          if (extractionCache.has(imgSrc)) {
            newColors[key] = extractionCache.get(imgSrc)!;
            return;
          }
          try {
            const color = await extractDominantColor(imgSrc);
            extractionCache.set(imgSrc, color);
            newColors[key] = color;
          } catch {
            newColors[key] = { r: 168, g: 85, b: 247 };
          }
        }),
      );
      if (isActive) {
        setTeamColors(newColors);
      }
    };
    loadColors();
    return () => {
      isActive = false;
    };
  }, [teamsImageCacheKey]);

  const filteredTeams = useMemo(() => {
    return teamsList.filter(
      (t: any) => (t.category || "Diğer") === activeCategory,
    );
  }, [teamsList, activeCategory]);

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(() => {
    return filteredTeams[0]?.id || null;
  });

  const selectedTeam =
    filteredTeams.find((t) => t.id === selectedTeamId) ||
    filteredTeams[0] ||
    null;

  const selectedTeamColor = selectedTeam
    ? teamColors[selectedTeam.id || selectedTeam.name] || { r: 168, g: 85, b: 247 }
    : { r: 168, g: 85, b: 247 };
  const teamRgbVars = `${selectedTeamColor.r}, ${selectedTeamColor.g}, ${selectedTeamColor.b}`;

  const isArgeSelected =
    !!selectedTeam && argeTeams.some((t) => t.id === selectedTeam.id);

  const isListTab = !isArgeCat(activeCategory);

  useEffect(() => {
    if (categories.length === 0) {
      setActiveCategory("");
      return;
    }
    if (userPickedCategory.current && categories.includes(activeCategory)) {
      return;
    }
    const preferred = categories.find(isArgeCat) ?? categories[0];
    if (activeCategory !== preferred) {
      setActiveCategory(preferred);
    }
  }, [categories, activeCategory]);

  useEffect(() => {
    if (filteredTeams.length > 0) {
      const exists = filteredTeams.some((t) => t.id === selectedTeamId);
      if (!exists) {
        setSelectedTeamId(filteredTeams[0].id);
      }
    } else {
      setSelectedTeamId(null);
    }
  }, [filteredTeams, selectedTeamId]);

  useEffect(() => {
    setIsMounted(true);
    return () => {
      transitionTimers.current.forEach(clearTimeout);
    };
  }, []);

  const handleCategoryChange = (category: string) => {
    if (category === activeCategory) return;
    userPickedCategory.current = true;
    setActiveCategory(category);
    const newTeams = teamsList.filter(
      (t: any) => (t.category || "Diğer") === category,
    );
    if (newTeams.length > 0) {
      setIsTransitioning(true);
      const t1 = setTimeout(() => {
        setSelectedTeamId(newTeams[0].id);
        const t2 = setTimeout(() => setIsTransitioning(false), 50);
        transitionTimers.current.push(t2);
      }, 200);
      transitionTimers.current.push(t1);
    } else {
      setSelectedTeamId(null);
    }
  };

  const handleTeamSelect = (team: any) => {
    if (!team.id) return;
    if (team.id !== selectedTeamId) {
      setIsTransitioning(true);
      const t1 = setTimeout(() => {
        setSelectedTeamId(team.id);
        const t2 = setTimeout(() => setIsTransitioning(false), 50);
        transitionTimers.current.push(t2);
      }, 200);
      transitionTimers.current.push(t1);
    }
  };

  const showAnimations = isMounted && isVisible;

  return (
    <section
      ref={sectionRef}
      id="ekipler"
      className="scroll-mt-32 relative py-12 md:py-16"
      suppressHydrationWarning
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <SectionHeader title="Ekiplerimiz" isVisible={showAnimations} />

        <div
          className={cn(
            "flex justify-center mb-10 md:mb-12 transition-all duration-1000 ease-out",
            showAnimations
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-8",
          )}
          style={{ transitionDelay: "100ms" }}
        >
          <div
            className="inline-flex rounded-full p-1.5 relative overflow-hidden border transition-all duration-300"
            style={{
              background:
                "linear-gradient(135deg, rgba(20, 20, 40, 0.4) 0%, rgba(10, 10, 30, 0.6) 100%)",
              borderColor: "rgba(255, 255, 255, 0.08)",
              boxShadow:
                "inset 0 1px 1px rgba(255, 255, 255, 0.05), 0 4px 24px rgba(0, 0, 0, 0.2)",
            }}
          >
            <div
              className="absolute inset-0 rounded-full opacity-50"
              style={{
                background:
                  "linear-gradient(135deg, rgba(168, 85, 247, 0.15) 0%, rgba(139, 92, 246, 0.08) 100%)",
                mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                WebkitMask:
                  "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                WebkitMaskComposite: "xor",
                maskComposite: "exclude",
                padding: "1px",
              }}
            />

            {categories.map((category) => (
              <button
                key={category}
                onClick={() => handleCategoryChange(category)}
                className={cn(
                  "relative px-6 md:px-10 py-2.5 rounded-full text-sm md:text-base font-medium transition-all duration-300 capitalize",
                  activeCategory === category
                    ? "text-white"
                    : "text-white/50 hover:text-white/80",
                )}
                style={
                  activeCategory === category
                    ? {
                        background:
                          "linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.06) 100%)",
                        boxShadow:
                          "inset 0 1px 1px rgba(255, 255, 255, 0.15), 0 4px 16px rgba(168, 85, 247, 0.25)",
                      }
                    : {}
                }
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        <div
          className={cn(
            "mb-10 md:mb-12 transition-all duration-1000 ease-out flex justify-center w-full",
            showAnimations
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-8",
          )}
          style={{ transitionDelay: "200ms" }}
        >
          <div className="cms-team-logos flex flex-wrap justify-center items-center gap-6 md:gap-10 lg:gap-12 w-full max-w-5xl">
            {argeTeams.map((team) => {
              const isInCategory =
                (team.category || "Diğer") === activeCategory;
              if (!isInCategory) {
                return (
                  <div key={team.id} data-team-hidden className="hidden" />
                );
              }
              return (
                <TeamLogoButton
                  key={team.id}
                  team={team}
                  isActive={selectedTeamId === team.id}
                  isHovered={hoveredTeam === team.id}
                  showAnimations={showAnimations}
                  onSelect={() => handleTeamSelect(team)}
                  onHoverStart={() => setHoveredTeam(team.id)}
                  onHoverEnd={() => setHoveredTeam(null)}
                  teamColor={teamColors[team.id || team.name]}
                />
              );
            })}

            <EditableList
              blockPath="teams.list"
              itemSchema={{
                id: { blockType: "ShortText", defaultValue: "" },
                name: { blockType: "ShortText", defaultValue: "" },
                slug: { blockType: "ShortText", defaultValue: "" },
                category: { blockType: "ShortText", defaultValue: "" },
                logoWhite: { blockType: "Image", defaultValue: { src: "", alt: "" } },
                logoColor: { blockType: "Image", defaultValue: { src: "", alt: "" } },
                description: { blockType: "RichText", defaultValue: "" },
              }}
              editable={isListTab}
              defaultValue={[]}
            >
              {(rawTeam, index) => {
                if (isArgeCat(rawTeam.category)) {
                  return <div data-team-hidden className="hidden" />;
                }

                const team = normalizeListTeam(rawTeam, index, activeCategory);

                const isInCategory =
                  (team.category || "Diğer") === activeCategory;
                if (!isInCategory) {
                  return <div data-team-hidden className="hidden" />;
                }

                return (
                  <TeamLogoButton
                    key={team.id}
                    team={team}
                    isActive={selectedTeamId === team.id}
                    isHovered={hoveredTeam === team.id}
                    showAnimations={showAnimations}
                    onSelect={() => {
                      handleTeamSelect(team);
                      if (isAdmin) {
                        setActiveBlock("teams.list");
                      }
                    }}
                    onHoverStart={() => setHoveredTeam(team.id)}
                    onHoverEnd={() => setHoveredTeam(null)}
                    teamColor={teamColors[team.id || team.name]}
                  />
                );
              }}
            </EditableList>
          </div>
        </div>

        <div
          onClick={() => {
            if (isAdmin && !isArgeSelected) {
              setActiveBlock("teams.list");
            }
          }}
          className={cn(
            "glass-panel relative rounded-2xl md:rounded-3xl overflow-hidden group transition-all duration-700 ease-out hover:scale-[1.01]",
            isAdmin &&
              !isArgeSelected &&
              "cursor-pointer hover:shadow-[0_0_30px_rgba(var(--c-rgb),0.15)]",
            showAnimations ? "opacity-100" : "opacity-0",
          )}
          style={{
            "--c-rgb": teamRgbVars,
            transitionDelay: "400ms",
          } as React.CSSProperties}
        >
          <div
            className="absolute inset-0 rounded-2xl md:rounded-3xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            style={{
              background:
                "linear-gradient(135deg, rgba(var(--c-rgb), 0.2) 0%, rgba(var(--c-rgb), 0.1) 100%)",
              mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              WebkitMask:
                "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              WebkitMaskComposite: "xor",
              maskComposite: "exclude",
              padding: "1px",
            }}
          />
          <div
            className="pointer-events-none absolute blur-3xl transition-all duration-1000"
            style={{
              top: isTransitioning ? "50%" : "0%",
              right: isTransitioning ? "50%" : "0%",
              width: "200px",
              height: "200px",
              opacity: isTransitioning ? 0.3 : 0.4,
              background:
                "radial-gradient(circle, rgba(var(--c-rgb), 0.35) 0%, transparent 70%)",
            }}
          />
          <div
            className="pointer-events-none absolute blur-3xl transition-all duration-1000"
            style={{
              bottom: isTransitioning ? "50%" : "0%",
              left: isTransitioning ? "50%" : "0%",
              width: "200px",
              height: "200px",
              opacity: isTransitioning ? 0.2 : 0.3,
              background:
                "radial-gradient(circle, rgba(var(--c-rgb), 0.35) 0%, transparent 70%)",
            }}
          />
          <div className="pointer-events-none absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-white/8 to-transparent opacity-0 transition-all duration-1000 group-hover:translate-x-[150%] z-30" />
          <div className="absolute left-0 right-0 top-0 h-px bg-linear-to-r from-transparent via-white/20 to-transparent" />
          <div className="relative px-6 md:px-8 lg:px-10 py-8 md:py-10 lg:py-12 z-10">
            <div className="flex flex-col md:flex-row items-center gap-8 md:gap-10 lg:gap-14">
              <div
                className="relative w-32 h-32 md:w-40 md:h-40 lg:w-48 lg:h-48 shrink-0 transition-all duration-300"
                style={{
                  transform: isTransitioning
                    ? "scale(0.85) rotate(-5deg)"
                    : "scale(1) rotate(0deg)",
                  opacity: isTransitioning ? 0 : 1,
                  transitionTimingFunction: "cubic-bezier(0.34, 1.56, 0.64, 1)",
                }}
              >
                <div
                  className={cn(
                    "pointer-events-none absolute inset-0 -z-10 scale-150 rounded-full bg-purple-500/40 blur-3xl transition-all duration-700",
                    !isTransitioning && "animate-pulse",
                  )}
                  style={{
                    opacity: isTransitioning ? 0.2 : 0.7,
                    animationDuration: "3s",
                  }}
                />

                <div className="relative w-full h-full z-10">
                  {selectedTeam && getImgSrc(selectedTeam.logoColor) ? (
                    <ReadyImage
                      key={selectedTeam.id}
                      src={getImgSrc(selectedTeam.logoColor)!}
                      alt={selectedTeam.name}
                      loading="lazy"
                      fill
                      sizes="(max-width: 768px) 128px, (max-width: 1200px) 160px, 192px"
                      className="object-contain transition-opacity duration-300"
                      onLoad={(e) =>
                        e.currentTarget.classList.remove("opacity-0")
                      }
                      style={{
                        filter: "drop-shadow(0 0 24px rgba(var(--c-rgb), 0.35))",
                      }}
                    />
                  ) : (
                    <div className="absolute inset-0 bg-linear-to-br from-purple-900/40 to-indigo-950/40 flex items-center justify-center rounded-2xl">
                      <span className="text-white/20 text-xs font-semibold uppercase tracking-wider">
                        Logo Yok
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div
                className="flex-1 text-center md:text-left lg:text-right transition-all duration-500"
                style={{
                  transform: isTransitioning
                    ? "translateX(-20px)"
                    : "translateX(0)",
                  opacity: isTransitioning ? 0 : 1,
                  transitionTimingFunction: "cubic-bezier(0.34, 1.56, 0.64, 1)",
                }}
              >
                <h3
                  className="text-2xl md:text-3xl lg:text-4xl font-bold text-white mb-3 md:mb-4 lg:mb-5"
                  style={{
                    textShadow: "0 0 20px rgba(255, 255, 255, 0.15)",
                  }}
                >
                  {selectedTeam ? selectedTeam.name : "Ekip Seçilmedi"}
                </h3>

                <div
                  className="text-sm md:text-base lg:text-lg text-white/80 leading-relaxed"
                  style={{
                    textShadow: "0 0 10px rgba(255, 255, 255, 0.08)",
                  }}
                  dangerouslySetInnerHTML={{
                    __html: richTextHtml(selectedTeam?.description),
                  }}
                />
                {selectedTeam && isArgeSelected ? (
                  <TeamPeopleLine people={people[teamCode(selectedTeam.slug ?? selectedTeam.id)]} />
                ) : null}
                <div className="hidden md:flex mt-5 lg:mt-6 md:justify-start lg:justify-end">
                  <div
                    className="h-0.5 bg-linear-to-r from-transparent via-purple-400/60 to-transparent rounded-full transition-all duration-700"
                    style={{
                      width: isTransitioning ? "0px" : "80px",
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div
          className={cn(
            "flex justify-center mt-10 md:mt-12 transition-opacity duration-1000 ease-out",
            showAnimations ? "opacity-100" : "opacity-0",
          )}
          style={{ transitionDelay: "500ms" }}
        >
          <button
            onMouseEnter={() => setIsButtonHovering(true)}
            onMouseLeave={() => setIsButtonHovering(false)}
            onClick={() =>
              window.open(
                process.env.NEXT_PUBLIC_FORMS_URL ?? "http://localhost:3001",
                "_blank",
                "noopener,noreferrer",
              )
            }
            className="liquid-glass group relative px-8 md:px-12 py-3.5 md:py-4 rounded-xl md:rounded-2xl overflow-hidden transition-all duration-500 cursor-pointer hover:scale-[1.03]"
            style={{
              "--c-rgb": teamRgbVars,
            } as React.CSSProperties}
          >
            <div
              className={cn(
                "pointer-events-none absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-white/10 to-transparent transition-all duration-1000 ease-in-out",
                isButtonHovering ? "translate-x-full opacity-100" : "opacity-0",
              )}
            />
            <div
              className={cn(
                "pointer-events-none absolute -right-4 -top-4 h-24 w-24 rounded-full bg-purple-400/20 blur-2xl transition-all duration-500",
                isButtonHovering ? "opacity-80 scale-150" : "opacity-40",
              )}
            />
            <div
              className="pointer-events-none absolute -inset-3 rounded-xl md:rounded-2xl transition-all duration-500 -z-10"
              style={{
                background: `radial-gradient(circle at center, rgba(${teamRgbVars}, 0.4) 0%, transparent 70%)`,
                filter: "blur(20px)",
                opacity: isButtonHovering ? 1 : 0,
              }}
            />
            <span
              className="relative z-10 text-white font-medium text-sm md:text-base tracking-wide transition-all duration-300"
              style={{
                textShadow: isButtonHovering
                  ? "0 0 12px rgba(255, 255, 255, 0.5)"
                  : "0 0 4px rgba(255, 255, 255, 0.1)",
              }}
            >
              Ekiplere başvurun
            </span>
          </button>
        </div>
        <div
          className={cn(
            "pt-12 flex items-center justify-center gap-2 transition-all duration-1000 ease-out",
            isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4",
          )}
          style={{ transitionDelay: "600ms" }}
        >
          <div
            className="h-0.5 bg-linear-to-r from-transparent via-purple-400/50 to-transparent rounded-full transition-all duration-1000"
            style={{
              width: isVisible ? "5rem" : "0",
              transitionDelay: "700ms",
            }}
          />
          <div
            className="h-1.5 w-1.5 rounded-full bg-purple-400/60"
            style={{ animationDuration: "2s" }}
          />
          <div
            className="h-0.5 bg-linear-to-r from-transparent via-purple-400/50 to-transparent rounded-full transition-all duration-1000"
            style={{
              width: isVisible ? "5rem" : "0",
              transitionDelay: "700ms",
            }}
          />
        </div>
      </div>
    </section>
  );
}
