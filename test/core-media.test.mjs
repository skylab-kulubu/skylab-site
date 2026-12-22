import assert from "node:assert/strict";
import { test } from "node:test";

import { contentAddress, coreMediaUrl, uploadCmsImage } from "../src/lib/core-media.ts";

test("uploads go to core's origin, whatever path API_BASE_URL carries", () => {
  assert.equal(
    coreMediaUrl("https://api.yildizskylab.com", "https://cms.yildizskylab.com"),
    "https://api.yildizskylab.com/v1/media",
  );
  assert.equal(
    coreMediaUrl("https://sandbox-api.yildizskylab.com/v1/", "https://cms.yildizskylab.com"),
    "https://sandbox-api.yildizskylab.com/v1/media",
  );
});

test("the CMS host still names core when API_BASE_URL is missing", () => {
  assert.equal(
    coreMediaUrl(undefined, "https://api.yildizskylab.com/api"),
    "https://api.yildizskylab.com/v1/media",
  );
  assert.equal(coreMediaUrl("", "http://localhost:5000"), "http://localhost:5000/v1/media");
});

// Answers each request in turn and keeps what was sent.
async function upload(...answers) {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url, authorization: init.headers.authorization, purpose: init.body.get("purpose"), file: init.body.get("file").name });
    const [status, body] = answers[sent.length - 1];
    return Response.json(body, { status });
  };
  try {
    const form = new FormData();
    form.append("file", new File(["x"], "afis.png", { type: "image/png" }));
    return { sent, answer: await uploadCmsImage("https://core.test/v1/media", "Bearer t", form) };
  } finally {
    globalThis.fetch = real;
  }
}

test("a CMS picture is sent as cms_image and kept by its page copy's address", async () => {
  const media = { url: "https://cdn.test/images/1", sizes: { page: { url: "https://cdn.test/images/1/page.jpg" } } };
  const { sent, answer } = await upload([201, media]);
  assert.deepEqual(sent, [
    { url: "https://core.test/v1/media", authorization: "Bearer t", purpose: "cms_image", file: "afis.png" },
  ]);
  assert.equal(answer.status, 201);
  assert.equal(contentAddress(answer.body), "https://cdn.test/images/1/page.jpg");
});

test("a core that does not take CMS images yet gets the picture without a purpose", async () => {
  const { sent, answer } = await upload(
    [422, { code: "purpose_not_available" }],
    [201, { url: "https://cdn.test/images/2" }],
  );
  assert.deepEqual(sent.map((request) => request.purpose), ["cms_image", null]);
  assert.equal(contentAddress(answer.body), "https://cdn.test/images/2");
});

test("any other refusal reaches the editor", async () => {
  const { sent, answer } = await upload([413, { code: "media_too_large", detail: "x" }]);
  assert.equal(sent.length, 1);
  assert.equal(answer.status, 413);

  const forbidden = await upload([403, { code: "purpose_forbidden" }]);
  assert.equal(forbidden.sent.length, 1, "someone who edits no site is not sent again");
  assert.equal(forbidden.answer.status, 403);
});

test("a GIF keeps its own address, since its copies do not move", () => {
  const url = "https://cdn.test/images/3";
  const sizes = { page: { url: `${url}/page.jpg` } };
  assert.equal(contentAddress({ type: "image/gif", url, sizes }), url);
  assert.equal(contentAddress({ type: "image/png", url, sizes }), `${url}/page.jpg`);
});
