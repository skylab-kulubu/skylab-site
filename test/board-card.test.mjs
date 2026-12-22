import assert from "node:assert/strict";
import { test } from "node:test";

import { boardImageSrc, boardLinks } from "../src/lib/board-card.ts";

// Made-up people: a card is whatever the editor entered in the CMS
const card = {
  name: "Ada Lovelace",
  position: "Denetim Kurulu Üyesi",
  image: { src: "https://cdn.example/board/ada.jpg", alt: "" },
  linkedin: "https://linkedin.com/in/ada",
  github: "",
  instagram: "https://instagram.com/ada",
};

test("a Board card shows the photo the editor entered, whoever the person is", () => {
  assert.equal(boardImageSrc(card.image), "https://cdn.example/board/ada.jpg");
  assert.equal(boardImageSrc("https://cdn.example/board/b.png"), "https://cdn.example/board/b.png");
});

test("a Board card without a photo shows none", () => {
  assert.equal(boardImageSrc(undefined), "");
  assert.equal(boardImageSrc(null), "");
  assert.equal(boardImageSrc({ src: "", alt: "" }), "");
});

test("a Board card shows every link the editor entered, in a fixed order", () => {
  assert.deepEqual(boardLinks(card), [
    { label: "LinkedIn", url: "https://linkedin.com/in/ada" },
    { label: "Instagram", url: "https://instagram.com/ada" },
  ]);
  assert.deepEqual(boardLinks({ name: "Grace Hopper" }), []);
});

test("a Board card leaves out a link that is not an http(s) address", () => {
  assert.deepEqual(
    boardLinks({
      linkedin: "javascript:alert(1)",
      github: " https://github.com/ada ",
      twitter: "data:text/html,<script>alert(1)</script>",
      instagram: "instagram.com/ada",
    }),
    [{ label: "GitHub", url: "https://github.com/ada" }],
  );
});
