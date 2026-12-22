import type { Metadata } from "next";
import AttendanceDisplay from "@/components/display/AttendanceDisplay";
import SkylcnScope from "@/components/skylcn/SkylcnScope";
import { isDisplayKey } from "@/lib/attendance-display";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Yoklama ekranı | SKY LAB",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  // No app banner over the screen; it would carry the page's address too.
  itunes: null,
};

// For a projector or an OBS browser source: `?tema=acik` for a light room, dark otherwise.
export default async function AttendanceDisplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ tema?: string | string[] }>;
}) {
  const { key } = await params;
  const { tema } = await searchParams;
  return (
    <SkylcnScope bare theme={tema === "acik" ? "light" : "dark"}>
      <AttendanceDisplay displayKey={isDisplayKey(key) ? key : null} />
    </SkylcnScope>
  );
}
