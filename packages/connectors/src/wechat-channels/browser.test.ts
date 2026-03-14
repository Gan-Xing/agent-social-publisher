import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { buildWechatChannelsStatusText, WechatChannelsBrowserConnector } from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_wechat_channels_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/wechat-channels-image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "wechat_channels" as const }],
    text: "这是一次视频号图文发布测试。\n第二行内容用于补充说明。",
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

  return new WechatChannelsBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("WechatChannelsBrowserConnector rejects more than 9 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(10));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 9 images/);
});

test("WechatChannelsBrowserConnector buildPublishPlan uses the shared profile id and create-post url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "wechat-channels-browser");
  assert.equal(plan.profileId, "wechat_channels-main");
  assert.equal(plan.entryUrl, "https://channels.weixin.qq.com/platform/post/create");
  assert.match(plan.steps[0] ?? "", /create-post/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("buildWechatChannelsStatusText merges title and body when both are present", () => {
  const status = buildWechatChannelsStatusText({
    ...createDraft(1),
    text: "正文内容",
    title: "标题"
  });

  assert.equal(status, "标题\n正文内容");
});
