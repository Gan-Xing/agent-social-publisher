import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { buildXueqiuStatusText, XueqiuBrowserConnector } from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_xueqiu_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/xueqiu-image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "xueqiu" as const }],
    text: "这是一次雪球图文发布测试。\n第二行内容用于补充说明。",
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

  return new XueqiuBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("XueqiuBrowserConnector rejects more than 9 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(10));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 9 images/);
});

test("XueqiuBrowserConnector buildPublishPlan uses the shared profile id and home entry url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "xueqiu-browser");
  assert.equal(plan.profileId, "xueqiu-main");
  assert.equal(plan.entryUrl, "https://xueqiu.com/");
  assert.match(plan.steps[0] ?? "", /home composer/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("buildXueqiuStatusText merges title and body when both are present", () => {
  const status = buildXueqiuStatusText({
    ...createDraft(1),
    text: "正文内容",
    title: "标题"
  });

  assert.equal(status, "标题\n正文内容");
});
