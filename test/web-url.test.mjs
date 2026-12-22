import assert from "node:assert/strict";
import { test } from "node:test";

import { webUrl } from "../src/lib/web-url.ts";

test("an http(s) address the editor typed is kept, trimmed", () => {
  assert.equal(webUrl("https://example.org/a?b=1"), "https://example.org/a?b=1");
  assert.equal(webUrl("HTTP://example.org"), "HTTP://example.org");
  assert.equal(webUrl("  https://example.org  "), "https://example.org");
});

test("anything that is not an http(s) address gives no link", () => {
  for (const value of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//evil.example",
    "/etkinlikler",
    "example.org",
    "https:example.org",
    "",
    undefined,
    null,
    42,
  ]) {
    assert.equal(webUrl(value), "", String(value));
  }
});
