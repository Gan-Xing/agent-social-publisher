import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { buildTiktokCaption, TiktokBrowserConnector } from "./browser.js";

function createVideoDraft(videoCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_tiktok_video_test",
    media: Array.from({ length: videoCount }, (_, index) => ({
      kind: "video" as const,
      url: `https://example.com/tiktok-video-${index + 1}.mp4`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "video" as const, platform: "tiktok" as const }],
    text: "这是一次 TikTok 视频发布测试。\n第二行内容用于补充说明。",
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

  return new TiktokBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("TiktokBrowserConnector rejects multiple videos", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createVideoDraft(2));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /single video asset/);
});

test("TiktokBrowserConnector buildPublishPlan uses the shared profile id and studio upload url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createVideoDraft(1));

  assert.equal(plan.connectorId, "tiktok-browser");
  assert.equal(plan.profileId, "tiktok-main");
  assert.equal(plan.entryUrl, "https://www.tiktok.com/tiktokstudio/upload?from=upload");
  assert.match(plan.steps[0] ?? "", /studio upload/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("buildTiktokCaption merges title and body when both are present", () => {
  const caption = buildTiktokCaption({
    ...createVideoDraft(1),
    text: "正文内容",
    title: "标题"
  });

  assert.equal(caption, "标题\n正文内容");
});
