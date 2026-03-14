import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { buildWeiboStatusText, WeiboBrowserConnector } from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_weibo_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/weibo-image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "weibo" as const }],
    text: "这是一次微博图文发布测试。\n第二行内容用于补充说明。",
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

  return new WeiboBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("WeiboBrowserConnector rejects more than 18 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(19));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 18 images/);
});

test("WeiboBrowserConnector buildPublishPlan uses the shared profile id and home entry url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "weibo-browser");
  assert.equal(plan.profileId, "weibo-main");
  assert.equal(plan.entryUrl, "https://weibo.com/u/0/home");
  assert.match(plan.steps[0] ?? "", /home composer/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("buildWeiboStatusText merges title and body when both are present", () => {
  const status = buildWeiboStatusText({
    ...createDraft(1),
    text: "正文内容",
    title: "标题"
  });

  assert.equal(status, "标题\n正文内容");
});
