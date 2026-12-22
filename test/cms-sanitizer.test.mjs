// The sanitizer inscribed runs CMS rich text through when it renders on the server
// (isomorphic-dompurify over jsdom and parse5): editor markup stays, code does not.
// A new jsdom or parse5 in the lockfile has to keep these results.

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

// The copy inscribed itself resolves, not one the site might install beside it.
const DOMPurify = createRequire(import.meta.resolve("inscribed"))("isomorphic-dompurify");

test("markup the editor writes is kept as it is", () => {
  for (const html of [
    "<p>Merhaba <strong>kalın</strong> <em>italik</em> &amp; düz metin</p>",
    "<h2>Başlık</h2><ul><li>bir</li><li>iki</li></ul><blockquote>alıntı</blockquote>",
    '<p><a href="https://yildizskylab.com/etkinlik?a=1&amp;b=2">bağlantı</a><br>yeni satır</p>',
    "<table><tbody><tr><td>hücre</td></tr></tbody></table>",
  ]) {
    assert.equal(DOMPurify.sanitize(html), html);
  }
});

test("scripts, event handlers and javascript: links are removed", () => {
  for (const [html, clean] of [
    ["<p>önce</p><script>alert(1)</script><p>sonra</p>", "<p>önce</p><p>sonra</p>"],
    ['<img src="/a.png" onerror="alert(1)">', '<img src="/a.png">'],
    ['<p onclick="alert(1)">metin</p>', "<p>metin</p>"],
    ['<a href="javascript:alert(1)">bağlantı</a>', "<a>bağlantı</a>"],
    ['<iframe src="https://example.com"></iframe><p>metin</p>', "<p>metin</p>"],
    ["<svg><script>alert(1)</script></svg>", "<svg></svg>"],
  ]) {
    assert.equal(DOMPurify.sanitize(html), clean);
  }
});

test("unclosed and misnested markup comes out well formed", () => {
  assert.equal(DOMPurify.sanitize("<p>bir<p><b>iki<i>üç</b>dört"), "<p>bir</p><p><b>iki<i>üç</i></b><i>dört</i></p>");
});
