// A certificate's day ("15 Mayıs 2026") on the verification page. The page
// is rendered on the server, whose own zone is UTC: the day is the club's, as
// core prints it on the PDF.
const day = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long" });

export function certificateDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : day.format(date);
}
