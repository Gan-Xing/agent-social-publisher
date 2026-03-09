import assert from "node:assert/strict";
import test from "node:test";

import {
  parsePlatformLoginRequest,
  parsePublishProjectUpdateRequest,
  parsePublishTextImageRequest
} from "./index.js";

test("parsePlatformLoginRequest keeps optional account and start url", () => {
  const request = parsePlatformLoginRequest({
    accountId: "main",
    platform: "x",
    startUrl: "https://x.com/home"
  });

  assert.deepEqual(request, {
    accountId: "main",
    platform: "x",
    startUrl: "https://x.com/home"
  });
});

test("parsePublishTextImageRequest defaults generated card mode and accepts image media", () => {
  const request = parsePublishTextImageRequest({
    images: [
      {
        kind: "image",
        localPath: "/tmp/demo.png"
      }
    ],
    platform: "x",
    text: "hello world"
  });

  assert.equal(request.generatedCardMode, "fallback");
  assert.equal(request.dryRun, false);
  assert.equal(request.images.length, 1);
  assert.equal(request.images[0]?.kind, "image");
  assert.equal(request.approvalPolicy, "manual");
});

test("parsePublishProjectUpdateRequest defaults dryRun and normalizes optional arrays", () => {
  const request = parsePublishProjectUpdateRequest({
    hashtags: ["ai", "#agents"],
    summary: "Turned login and text-image publishing into one MCP tool.",
    title: "Agent Social Publisher"
  });

  assert.equal(request.dryRun, false);
  assert.deepEqual(request.bullets, []);
  assert.deepEqual(request.tags, []);
  assert.deepEqual(request.hashtags, ["ai", "#agents"]);
  assert.equal(request.approvalPolicy, "manual");
});
