import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { BaijiahaoBrowserConnector } from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_baijiahao_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/baijiahao-image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "baijiahao" as const }],
    text: "这是一次百家号图文发布测试。\n第二行内容用于补充说明。",
    title: "百家号标题",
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

  return new BaijiahaoBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("BaijiahaoBrowserConnector rejects more than 18 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(19));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 18 images/);
});

test("BaijiahaoBrowserConnector buildPublishPlan uses the shared profile id and creator home url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "baijiahao-browser");
  assert.equal(plan.profileId, "baijiahao-main");
  assert.equal(plan.entryUrl, "https://baijiahao.baidu.com/builder/rc/home");
  assert.match(plan.steps[0] ?? "", /creator home/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});
