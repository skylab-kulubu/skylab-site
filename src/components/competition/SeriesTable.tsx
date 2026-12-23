"use client";

import Ranking, { figures } from "@/components/competition/Ranking";
import { pointsText, type SeriesRow } from "@/lib/competitions";

export default function SeriesTable({ label, rows }: { label: string; rows: SeriesRow[] }) {
  return (
    <Ranking
      label={label}
      rows={rows}
      empty={{ title: "Henüz ilan edilmiş sonuç yok" }}
      columns={[
        figures<SeriesRow>("rounds", "Tur", rows, (row) => String(row.rounds)),
        figures<SeriesRow>("total", "Toplam", rows, (row) => pointsText(row.total), { strong: true }),
      ]}
    />
  );
}
