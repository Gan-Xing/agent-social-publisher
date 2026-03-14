import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

import { MediaAssetService } from "./media-asset-service.js";
import { IdeaEntryService } from "./idea-entry-service.js";

test("IdeaEntryService creates ideas and lists them by date and source", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-idea-"));
  const databasePath = path.join(root, "publishing.sqlite");
  const mediaService = new MediaAssetService({
    cwd: root,
    databasePath,
    probeFile: async () => undefined
  });
  const ideaService = new IdeaEntryService({
    cwd: root,
    databasePath
  });

  try {
    const asset = await mediaService.ingestUpload({
      filename: "idea-video.mp4",
      mimeType: "video/mp4",
      stream: Readable.from([Buffer.from("idea-video")])
    });

    const idea = ideaService.createIdea({
      linkedMediaAssetIds: [asset.id],
      source: "telegram",
      sourceDate: "2026-03-14",
      tags: ["progress", "video"],
      text: "今天的视频想法",
      title: "阶段进展"
    });

    assert.equal(idea.linkedMediaAssetIds[0], asset.id);
    assert.equal(idea.source, "telegram");

    const byDate = ideaService.listIdeas({ date: "2026-03-14", limit: 10 });
    assert.equal(byDate.length, 1);
    assert.equal(byDate[0]?.id, idea.id);

    const bySource = ideaService.listIdeas({ source: "telegram", limit: 10 });
    assert.equal(bySource.length, 1);
    assert.equal(bySource[0]?.id, idea.id);

    const byId = ideaService.getIdea(idea.id);
    assert.equal(byId.text, "今天的视频想法");
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("IdeaEntryService rejects references to unknown media assets", () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-idea-"));
  const databasePath = path.join(root, "publishing.sqlite");
  const ideaService = new IdeaEntryService({
    cwd: root,
    databasePath
  });

  try {
    assert.throws(
      () =>
        ideaService.createIdea({
          linkedMediaAssetIds: ["asset_missing"],
          source: "manual",
          sourceDate: "2026-03-14",
          tags: [],
          text: "missing asset",
          title: "missing asset"
        }),
      /linked media assets are not available|linked media asset not found/
    );
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
