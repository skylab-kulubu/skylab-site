"use client";

import { useEffect, useState } from "react";
import { Badge, Notice, StatusDot } from "@skylab-kulubu/skylcn-ui";
import Ranking, { figures } from "@/components/competition/Ranking";
import {
  askAgainMs,
  askTable,
  clockText,
  dayText,
  pointsText,
  retryMs,
  stateWords,
  type CompetitionTable,
  type TableRow,
} from "@/lib/competitions";

type Shown = { table: CompetitionTable; readAt: number };

const detail = "text-2xs leading-relaxed wrap-anywhere text-muted-foreground";

// The table kept current while the page is open: asked again as often as its state needs,
// not while the tab is hidden. The page never reloads for it, unless the table is gone.
function useCurrent(slug: string, first: Shown): Shown & { late: boolean } {
  const [shown, setShown] = useState(first);
  const [late, setLate] = useState(false);
  const every = askAgainMs(shown.table.state);

  useEffect(() => {
    if (every === null) return;
    let stopped = false;
    let failures = 0;
    let busy = false;
    let due = Date.now() + every;
    let next: ReturnType<typeof setTimeout> | undefined;

    const wait = (ms: number) => {
      due = Date.now() + ms;
      clearTimeout(next);
      next = setTimeout(() => void tick(), ms);
    };
    const tick = async () => {
      if (stopped || busy || document.visibilityState === "hidden") return;
      busy = true;
      const answer = await askTable(slug);
      busy = false;
      if (stopped) return;
      if (answer.kind === "gone") {
        // The organizers closed the table: the server says what there is instead.
        window.location.reload();
        return;
      }
      if (answer.kind === "found") {
        failures = 0;
        setLate(false);
        setShown({ table: answer.table, readAt: answer.readAt });
        wait(every);
      } else {
        failures += 1;
        setLate(true);
        wait(retryMs(failures));
      }
    };
    // Back at the tab, or awake: at once when the time has passed.
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() >= due) void tick();
    };

    wait(every);
    document.addEventListener("visibilitychange", back);
    return () => {
      stopped = true;
      clearTimeout(next);
      document.removeEventListener("visibilitychange", back);
    };
  }, [slug, every]);

  return { ...shown, late };
}

function RowDetails({ row, penalties }: { row: TableRow; penalties: boolean }) {
  const figuresLine = [
    row.solved === null ? "" : `${row.solved} soru`,
    penalties && row.penalty ? `ceza ${row.penalty}` : "",
  ].filter(Boolean);
  return (
    <>
      {row.members.length > 0 ? <p className={detail}>{row.members.join(", ")}</p> : null}
      {/* Columns of their own from sm up */}
      {figuresLine.length > 0 ? <p className={`${detail} sm:hidden`}>{figuresLine.join(" · ")}</p> : null}
      {row.solvedKeys.length > 0 ? <p className={detail}>Çözdüğü: {row.solvedKeys.join(", ")}</p> : null}
      {row.awards.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {row.awards.map((award, i) => (
            <li key={i} className="flex min-w-0">
              <Badge tone="brand" className="shrink whitespace-normal wrap-anywhere">
                {award}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export default function CompetitionResult({ slug, first }: { slug: string; first: Shown }) {
  const { table, readAt, late } = useCurrent(slug, first);
  const words = stateWords(table, readAt);
  const live = table.state === "live";
  const { rows } = table;
  const questions = rows.some((row) => row.solved !== null);
  const penalties = rows.some((row) => row.penalty);

  return (
    <>
      <div aria-live="polite">
        <Badge tone={words.tone} size="md">
          {live ? <StatusDot tone="success" /> : null}
          {words.label}
        </Badge>
        <h1 className="mt-6 text-3xl leading-tight font-semibold text-balance wrap-anywhere text-foreground-strong">{table.name}</h1>
        {/* An Event of one Competition often has its name */}
        {table.eventName !== table.name ? <p className="mt-2 text-lg wrap-anywhere text-secondary-foreground">{table.eventName}</p> : null}
        <p className="mt-2 text-sm text-muted-foreground">
          {[table.startsAt ? dayText(table.startsAt) : "", table.organizer].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-pretty text-muted-foreground">{words.text}</p>
      </div>

      {late ? (
        <Notice tone="warning" className="mt-6" title="Tablo şu an yenilenemiyor">
          Bağlantı gelince kendiliğinden yenilenir.
        </Notice>
      ) : null}

      {/* Only of a live table: the others stand still, and a time would suggest they do not */}
      {live ? <p className="mt-6 text-2xs text-muted-foreground tabular-nums">Son yenileme {clockText(readAt)}</p> : null}
      <div className={live ? "mt-3" : "mt-8"}>
        <Ranking
          label={`${table.name} puan tablosu`}
          rows={rows}
          details={(row) => <RowDetails row={row} penalties={penalties} />}
          empty={live ? { title: "Henüz puan yok", description: "İlk puan girilince tablo burada görünür." } : { title: "Tabloda puan yok" }}
          columns={[
            ...(questions ? [figures<TableRow>("solved", "Soru", rows, (row) => String(row.solved ?? ""), { from: "sm" })] : []),
            ...(penalties ? [figures<TableRow>("penalty", "Ceza", rows, (row) => row.penalty, { from: "sm" })] : []),
            figures<TableRow>("score", "Puan", rows, (row) => pointsText(row.score), { strong: true }),
          ]}
        />
      </div>
    </>
  );
}
