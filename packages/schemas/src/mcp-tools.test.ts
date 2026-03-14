import assert from "node:assert/strict";
import test from "node:test";

import {
  parseCreateIdeaEntryRequest,
  parseListPublishJobsRequest,
  parseDraftInput,
  parsePlatformLoginRequest,
  parsePublishProjectUpdateRequest,
  parsePublishTextImageRequest,
  parseRecordAccountEvidenceRequest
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

test("parseRecordAccountEvidenceRequest keeps optional note and validates the mode", () => {
  const request = parseRecordAccountEvidenceRequest({
    accountId: "main",
    evidenceType: "login_verified",
    mode: "video",
    note: "verified on the managed runtime surface",
    observedAt: "2026-03-13T18:00:00.000Z",
    platform: "tiktok",
    url: "https://www.tiktok.com/tiktokstudio/upload?from=upload"
  });

  assert.deepEqual(request, {
    accountId: "main",
    evidenceType: "login_verified",
    mode: "video",
    note: "verified on the managed runtime surface",
    observedAt: "2026-03-13T18:00:00.000Z",
    platform: "tiktok",
    url: "https://www.tiktok.com/tiktokstudio/upload?from=upload"
  });
});

test("parseListPublishJobsRequest defaults limit and validates status filters", () => {
  const request = parseListPublishJobsRequest({
    status: "failed"
  });

  assert.deepEqual(request, {
    limit: 20,
    status: "failed"
  });
});

test("parseDraftInput accepts Bilibili platformOptions for native API publish fields", () => {
  const draft = parseDraftInput({
    media: [
      {
        kind: "video",
        localPath: "/tmp/demo.mp4"
      }
    ],
    platformOptions: {
      bilibili: {
        copyright: 2,
        dynamic: "自动发布项目进展",
        nativeScheduledFor: "2026-03-15T15:00:00.000Z",
        source: "https://github.com/openai",
        subtitleLan: "zh-CN",
        subtitleOpen: true,
        tid: 171
      }
    },
    targets: [
      {
        mode: "video",
        platform: "bilibili"
      }
    ],
    text: "hello bilibili"
  });

  assert.deepEqual(draft.platformOptions, {
    bilibili: {
      copyright: 2,
      dynamic: "自动发布项目进展",
      nativeScheduledFor: "2026-03-15T15:00:00.000Z",
      source: "https://github.com/openai",
      subtitleLan: "zh-CN",
      subtitleOpen: true,
      tid: 171
    }
  });
});

test("parseCreateIdeaEntryRequest defaults source and sourceDate while keeping linked assets", () => {
  const idea = parseCreateIdeaEntryRequest({
    linkedMediaAssetIds: ["asset_123"],
    tags: ["progress"],
    text: "今天的发布想法",
    title: "阶段进展"
  });

  assert.equal(idea.source, "manual");
  assert.equal(idea.linkedMediaAssetIds[0], "asset_123");
  assert.equal(idea.tags[0], "progress");
  assert.match(idea.sourceDate, /^\d{4}-\d{2}-\d{2}$/);
});
