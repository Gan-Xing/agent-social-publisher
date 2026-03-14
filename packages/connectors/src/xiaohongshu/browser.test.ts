import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import {
  buildXiaohongshuTitle,
  resolveXiaohongshuVideoCoverImagePath,
  XiaohongshuBrowserConnector
} from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "xiaohongshu" as const }],
    text: "这是一次小红书图文发布测试。\n第二行内容用于补充说明。",
    updatedAt: new Date().toISOString()
  };
}

function createVideoDraft(videoCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_xiaohongshu_video_test",
    media: Array.from({ length: videoCount }, (_, index) => ({
      kind: "video" as const,
      url: `https://example.com/xiaohongshu-video-${index + 1}.mp4`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "video" as const, platform: "xiaohongshu" as const }],
    text: "这是一次小红书视频发布测试。\n第二行内容用于补充说明。",
    updatedAt: new Date().toISOString()
  };
}

function createConnector() {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });

  return new XiaohongshuBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("XiaohongshuBrowserConnector rejects more than 18 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(19));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 18 images/);
});

test("XiaohongshuBrowserConnector buildPublishPlan uses the shared profile id and creator entry url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "xiaohongshu-browser");
  assert.equal(plan.profileId, "xiaohongshu-main");
  assert.equal(plan.entryUrl, "https://creator.xiaohongshu.com/publish/publish?target=image");
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("XiaohongshuBrowserConnector accepts video mode and uses the video publish entry url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createVideoDraft(1));

  assert.equal(plan.connectorId, "xiaohongshu-browser");
  assert.equal(plan.profileId, "xiaohongshu-main");
  assert.equal(plan.entryUrl, "https://creator.xiaohongshu.com/publish/publish?from=homepage&target=video");
  assert.match(plan.steps[0] ?? "", /video notes/);
});

test("XiaohongshuBrowserConnector rejects multiple videos in video mode", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createVideoDraft(2));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /single video asset/);
});

test("XiaohongshuBrowserConnector rejects image assets in video mode", async () => {
  const connector = createConnector();
  const validation = await connector.validate({
    ...createVideoDraft(1),
    media: [
      {
        kind: "video" as const,
        url: "https://example.com/video.mp4"
      },
      {
        kind: "image" as const,
        url: "https://example.com/cover.png"
      }
    ]
  });

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /does not accept image assets/);
});

test("resolveXiaohongshuVideoCoverImagePath returns the video cover path", () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "asp-xiaohongshu-video-test-"));
  const videoPath = path.join(tempDir, "demo-video.mp4");
  const coverPath = path.join(tempDir, "demo-cover.png");
  writeFileSync(videoPath, Buffer.from("demo-video"));
  writeFileSync(coverPath, Buffer.from("demo-cover"));

  const resolvedPath = resolveXiaohongshuVideoCoverImagePath({
    ...createVideoDraft(1),
    media: [
      {
        kind: "video",
        localPath: videoPath,
        mimeType: "video/mp4",
        coverImagePath: coverPath
      }
    ]
  });

  assert.equal(resolvedPath, coverPath);
});

test("buildXiaohongshuTitle falls back to the first meaningful line and truncates it", () => {
  const title = buildXiaohongshuTitle({
    ...createDraft(1),
    text: "  \n这是一个超过二十个字符的小红书默认标题回退示例\n补充正文"
  });

  assert.equal(title.length, 20);
  assert.equal(title, "这是一个超过二十个字符的小红书默认标题回");
});
