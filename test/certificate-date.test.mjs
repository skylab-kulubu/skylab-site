import assert from "node:assert/strict";
import { test } from "node:test";

// The site's image runs in UTC.
process.env.TZ = "UTC";
const { certificateDate } = await import("../src/lib/certificate-date.ts");

test("a certificate's day is the one in Istanbul, not the server's", () => {
  assert.equal(certificateDate("2026-05-15T15:00:00Z"), "15 Mayıs 2026");
  // Issued at 00.30 in Istanbul
  assert.equal(certificateDate("2026-05-15T21:30:00Z"), "16 Mayıs 2026");
  assert.equal(certificateDate("2026-05-16T00:30:00+03:00"), "16 Mayıs 2026");
});

test("an unreadable date is a dash", () => {
  assert.equal(certificateDate(""), "—");
});
