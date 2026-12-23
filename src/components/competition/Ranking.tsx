"use client";

import { DataList, type DataListColumn } from "@skylab-kulubu/skylcn-ui";

export type RankingRow = { rank: number; name: string };

const cellText = "text-sm text-secondary-foreground tabular-nums";

// A column of figures at the end of the row, as wide as its longest figure (each row is a grid
// of its own, so the width cannot come from the content).
export function figures<T>(
  id: string,
  header: string,
  rows: readonly T[],
  value: (row: T) => string,
  { from, strong = false }: { from?: DataListColumn["from"]; strong?: boolean } = {},
): DataListColumn<T> {
  const longest = rows.reduce((most, row) => Math.max(most, value(row).length), header.length);
  return {
    id,
    header,
    align: "end",
    from,
    width: `${longest + 1}ch`,
    className: "text-right",
    cell: (row) => (
      <span className={strong ? "text-sm font-semibold text-foreground-strong tabular-nums" : cellText}>{value(row)}</span>
    ),
  };
}

// A table of places: the rank as core gives it (equal ones share it) and the name in full, on
// as many lines as it needs. `details` go under the name.
export default function Ranking<T extends RankingRow>({
  label,
  rows,
  columns,
  details,
  empty,
}: {
  label: string;
  rows: readonly T[];
  columns: DataListColumn<T>[];
  details?: (row: T) => React.ReactNode;
  empty: { title: string; description?: string };
}) {
  // Core sends no id for a row, and two people may share a name (or "Gizli yarışmacı"):
  // a row is its name and how many of that name came before it.
  const ids = new Map<T, string>();
  const before = new Map<string, number>();
  for (const row of rows) {
    const nth = before.get(row.name) ?? 0;
    before.set(row.name, nth + 1);
    ids.set(row, `${row.name}#${nth}`);
  }

  return (
    <DataList
      aria-label={label}
      rows={rows}
      getRowId={(row) => ids.get(row)!}
      empty={{ level: 2, ...empty }}
      columns={[
        {
          id: "rank",
          header: "Sıra",
          width: "2.5rem",
          cell: (row) => <span className={cellText}>{row.rank}</span>,
        },
        {
          id: "name",
          header: "Ad",
          width: "minmax(0,1fr)",
          cell: (row) => (
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-medium wrap-anywhere text-foreground">{row.name}</p>
              {details?.(row)}
            </div>
          ),
        },
        ...columns,
      ]}
    />
  );
}
