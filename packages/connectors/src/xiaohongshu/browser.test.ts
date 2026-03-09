import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { buildXiaohongshuTitle, XiaohongshuBrowserConnector } from "./browser.js";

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

test("buildXiaohongshuTitle falls back to the first meaningful line and truncates it", () => {
  const title = buildXiaohongshuTitle({
    ...createDraft(1),
    text: "  \n这是一个超过二十个字符的小红书默认标题回退示例\n补充正文"
  });

  assert.equal(title.length, 20);
  assert.equal(title, "这是一个超过二十个字符的小红书默认标题回");
});
