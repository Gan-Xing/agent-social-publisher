import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

import { MediaAssetService } from "./media-asset-service.js";

test("MediaAssetService ingests uploads, extracts metadata, and lists persisted assets", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-media-"));
  const databasePath = path.join(root, "publishing.sqlite");
  const service = new MediaAssetService({
    cwd: root,
    databasePath,
    probeFile: async () => ({
      codecName: "h264",
      durationSec: 12.5,
      height: 720,
      width: 1280
    })
  });

  try {
    const asset = await service.ingestUpload({
      filename: "Demo Video.mp4",
      mimeType: "video/mp4",
      stream: Readable.from([Buffer.from("demo-video-bytes")])
    });

    assert.equal(asset.kind, "video");
    assert.equal(asset.mimeType, "video/mp4");
    assert.equal(asset.codecName, "h264");
    assert.equal(asset.durationSec, 12.5);
    assert.equal(asset.width, 1280);
    assert.equal(asset.height, 720);
    assert.match(asset.storedPath, /runtime\/media\/originals\//);

    const byId = service.getAsset(asset.id);
    assert.equal(byId.id, asset.id);

    const listed = service.listAssets({ kind: "video", limit: 10 });
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.id, asset.id);

    const today = asset.createdAt.slice(0, 10);
    const byDate = service.listAssets({ date: today, limit: 10 });
    assert.equal(byDate.length, 1);
    assert.equal(byDate[0]?.id, asset.id);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("MediaAssetService deduplicates identical uploads by hash and size", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-media-"));
  const databasePath = path.join(root, "publishing.sqlite");
  const service = new MediaAssetService({
    cwd: root,
    databasePath,
    probeFile: async () => undefined
  });

  try {
    const first = await service.ingestUpload({
      filename: "duplicate.mp4",
      mimeType: "video/mp4",
      stream: Readable.from([Buffer.from("same-bytes")])
    });
    const second = await service.ingestUpload({
      filename: "duplicate-again.mp4",
      mimeType: "video/mp4",
      stream: Readable.from([Buffer.from("same-bytes")])
    });

    assert.equal(second.id, first.id);
    assert.equal(service.listAssets({ limit: 10 }).length, 1);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("MediaAssetService rejects empty uploads", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-media-"));
  const databasePath = path.join(root, "publishing.sqlite");
  const service = new MediaAssetService({
    cwd: root,
    databasePath,
    probeFile: async () => undefined
  });

  try {
    await assert.rejects(
      () =>
        service.ingestUpload({
          filename: "empty.mp4",
          mimeType: "video/mp4",
          stream: Readable.from([])
        }),
      /empty/
    );
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
