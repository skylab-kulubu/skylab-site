// Rich text from the CMS as the page writes it (src/lib/rich-text.ts, over
// isomorphic-dompurify; on the server jsdom and parse5): editor markup stays, code does not.
// A new jsdom or parse5 in the lockfile has to keep these results.

import assert from "node:assert/strict";
import { test } from "node:test";

import DOMPurify from "isomorphic-dompurify";

import { KEPT_CHARACTERS, KEPT_TEXTS, richTextHtml } from "../src/lib/rich-text.ts";

test("markup the editor writes is kept as it is", () => {
  for (const html of [
    "<p>Merhaba <strong>kalın</strong> <em>italik</em> &amp; düz metin</p>",
    "<h2>Başlık</h2><ul><li>bir</li><li>iki</li></ul><blockquote>alıntı</blockquote>",
    '<p><a href="https://yildizskylab.com/etkinlik?a=1&amp;b=2">bağlantı</a><br>yeni satır</p>',
    "<table><tbody><tr><td>hücre</td></tr></tbody></table>",
  ]) {
    assert.equal(richTextHtml(html), html);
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
    ['<a href=" JaVaScRiPt:alert(1)">bağlantı</a>', "<a>bağlantı</a>"],
    ["<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>", "<math><mtext><table></table></mtext></math>"],
  ]) {
    assert.equal(richTextHtml(html), clean);
  }
});

test("a link keeps opening in a new tab", () => {
  // As inscribed's editor writes it.
  const link = '<p><a target="_blank" rel="noopener noreferrer" href="https://yildizskylab.com">bağlantı</a></p>';
  assert.equal(richTextHtml(link), link);
  // Typed by hand without rel: none is added; browsers treat target="_blank" as noopener themselves.
  const bare = '<a href="https://yildizskylab.com" target="_blank">bağlantı</a>';
  assert.equal(richTextHtml(bare), bare);
  // Keeping target lets nothing else through.
  assert.equal(
    richTextHtml('<a href="javascript:alert(1)" target="_blank" onclick="alert(1)">bağlantı</a>'),
    '<a target="_blank">bağlantı</a>',
  );
  // The option holds for this call only; inscribed's own use of the library is unchanged.
  assert.equal(DOMPurify.sanitize(bare), '<a href="https://yildizskylab.com">bağlantı</a>');
});

test("unclosed and misnested markup comes out well formed", () => {
  assert.equal(richTextHtml("<p>bir<p><b>iki<i>üç</b>dört"), "<p>bir</p><p><b>iki<i>üç</i></b><i>dört</i></p>");
});

test("a value that is not text is written as nothing", () => {
  for (const value of [undefined, null, "", { html: "<b>x</b>" }]) assert.equal(richTextHtml(value), "");
});

// How many times the library cleans something while `run` runs.
function cleanings(t, run) {
  const spy = t.mock.method(DOMPurify, "sanitize");
  run();
  const count = spy.mock.callCount();
  spy.mock.restore();
  return count;
}

test("a text is cleaned once; an edited one is cleaned again", (t) => {
  const text = '<p onclick="alert(1)">bir kez</p>';
  assert.equal(cleanings(t, () => richTextHtml(text)), 1);
  assert.equal(cleanings(t, () => assert.equal(richTextHtml(text), "<p>bir kez</p>")), 0);
  assert.equal(cleanings(t, () => assert.equal(richTextHtml(`${text}!`), "<p>bir kez</p>!")), 1);
});

test("only the latest results are kept", (t) => {
  const text = (n) => `<p>sıra ${n}</p>`;
  for (let n = 0; n <= KEPT_TEXTS; n++) richTextHtml(text(n));
  assert.equal(cleanings(t, () => richTextHtml(text(1))), 0, "within the limit");
  assert.equal(cleanings(t, () => richTextHtml(text(0))), 1, "the oldest one went");
});

test("long texts are kept up to a total length", (t) => {
  // Text and result together: three fit, the fourth pushes the first out.
  const long = (letter) => letter.repeat(Math.floor(KEPT_CHARACTERS / 7));
  for (const letter of ["a", "b", "c", "d"]) richTextHtml(long(letter));
  assert.equal(cleanings(t, () => ["b", "c", "d"].forEach((letter) => richTextHtml(long(letter)))), 0);
  assert.equal(cleanings(t, () => richTextHtml(long("a"))), 1);

  const tooLong = "x".repeat(KEPT_CHARACTERS);
  assert.equal(richTextHtml(tooLong), tooLong);
  assert.equal(cleanings(t, () => richTextHtml(tooLong)), 1, "never kept");
  assert.equal(cleanings(t, () => richTextHtml(long("a"))), 0, "and pushes nothing out");
});
