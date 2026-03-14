import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import {
  buildWechatOfficialAccountBody,
  buildWechatOfficialAccountTitle,
  WechatOfficialAccountBrowserConnector
} from "./browser.js";

function createDraft(imageCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_wechat_official_account_test",
    media: Array.from({ length: imageCount }, (_, index) => ({
      kind: "image" as const,
      url: `https://example.com/wechat-official-account-image-${index + 1}.png`
    })),
    status: "draft" as const,
    tags: [],
    targets: [
      { accountId: "main", mode: "text_image" as const, platform: "wechat_official_account" as const }
    ],
    text: "这是一次微信公众号图文发布测试。\n第二行内容用于补充说明。",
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

  return new WechatOfficialAccountBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("WechatOfficialAccountBrowserConnector rejects more than 10 images", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createDraft(11));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 10 images/);
});

test("WechatOfficialAccountBrowserConnector buildPublishPlan uses the shared profile id and editor url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "wechat-official-account-browser");
  assert.equal(plan.profileId, "wechat_official_account-main");
  assert.equal(plan.entryUrl, "https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&isNew=1&lang=zh_CN");
  assert.match(plan.steps[0] ?? "", /article editor/i);
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("buildWechatOfficialAccountTitle falls back to the first meaningful line and body keeps the full text", () => {
  const draft = {
    ...createDraft(1),
    text: "第一行会成为标题\n第二行保留在正文",
    title: undefined
  };

  assert.equal(buildWechatOfficialAccountTitle(draft), "第一行会成为标题");
  assert.equal(buildWechatOfficialAccountBody(draft), "第一行会成为标题\n第二行保留在正文");
});
