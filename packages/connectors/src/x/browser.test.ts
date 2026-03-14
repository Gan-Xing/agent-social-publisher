import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { XBrowserConnector } from "./browser.js";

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
    targets: [{ accountId: "main", mode: "text_image" as const, platform: "x" as const }],
    text: "Testing X browser connector.",
    updatedAt: new Date().toISOString()
  };
}

function createVideoDraft(videoCount = 1) {
  return {
    approvalPolicy: "auto" as const,
    createdAt: new Date().toISOString(),
    id: "draft_video_test",
    media: Array.from({ length: videoCount }, (_, index) => ({
      kind: "video" as const,
      url: `https://example.com/video-${index + 1}.mp4`
    })),
    status: "draft" as const,
    tags: [],
    targets: [{ accountId: "main", mode: "video" as const, platform: "x" as const }],
    text: "Testing X browser video connector.",
    updatedAt: new Date().toISOString()
  };
}

test("XBrowserConnector rejects more than 4 images", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new XBrowserConnector(manager, manager.getRuntimeConfig(), { enableSubmit: false });
  const validation = await connector.validate(createDraft(5));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /at most 4 images/);
});

test("XBrowserConnector buildPublishPlan uses the shared X profile id", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new XBrowserConnector(manager, manager.getRuntimeConfig(), { enableSubmit: false });
  const plan = await connector.buildPublishPlan(createDraft(1));

  assert.equal(plan.connectorId, "x-browser");
  assert.equal(plan.profileId, "x-main");
  assert.equal(plan.entryUrl, "https://x.com/home");
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("XBrowserConnector accepts a single video draft", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new XBrowserConnector(manager, manager.getRuntimeConfig(), { enableSubmit: false });
  const validation = await connector.validate(createVideoDraft(1));

  assert.equal(validation.ok, true);
  assert.deepEqual(validation.errors, []);
});

test("XBrowserConnector rejects multiple videos", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new XBrowserConnector(manager, manager.getRuntimeConfig(), { enableSubmit: false });
  const validation = await connector.validate(createVideoDraft(2));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /single video asset/);
});
