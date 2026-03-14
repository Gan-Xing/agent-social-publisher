import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { BrowserManager, resolveBrowserRuntimeConfig } from "../../../core/src/index.js";
import { BilibiliBrowserConnector, buildBilibiliVideoTitle, resolveBilibiliCoverImagePath } from "./browser.js";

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
    targets: [{ accountId: "main", mode: "video" as const, platform: "bilibili" as const }],
    text: "这是一次 Bilibili 视频发布测试。\n第二行内容用于补充说明。",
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

  return new BilibiliBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: false
  });
}

test("BilibiliBrowserConnector rejects multiple videos", async () => {
  const connector = createConnector();
  const validation = await connector.validate(createVideoDraft(2));

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /single video asset/);
});

test("BilibiliBrowserConnector buildPublishPlan uses the shared profile id and creator entry url", async () => {
  const connector = createConnector();
  const plan = await connector.buildPublishPlan(createVideoDraft(1));

  assert.equal(plan.connectorId, "bilibili-browser");
  assert.equal(plan.profileId, "bilibili-main");
  assert.equal(plan.entryUrl, "https://member.bilibili.com/platform/upload/video/frame");
  assert.match(plan.steps.at(-1) ?? "", /dry-run safety/);
});

test("BilibiliBrowserConnector buildPublishPlan advertises the API submit path when enabled", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new BilibiliBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: true,
    publishStrategy: "api"
  });

  const plan = await connector.buildPublishPlan(createVideoDraft(1));
  assert.match(plan.steps.join(" "), /creator API/);
});

test("buildBilibiliVideoTitle falls back to the first meaningful line and truncates it", () => {
  const title = buildBilibiliVideoTitle({
    ...createVideoDraft(1),
    text: "  \n这是一个超过八十个字符的 Bilibili 视频标题回退示例，用来确认在没有显式标题时会使用正文首行并裁剪到合理长度\n补充正文"
  });

  assert.equal(title.length <= 80, true);
  assert.match(title, /^这是一个超过八十个字符的 Bilibili 视频标题回退示例/);
});

test("resolveBilibiliCoverImagePath returns the first video cover path", () => {
  const coverPath = resolveBilibiliCoverImagePath({
    ...createVideoDraft(1),
    media: [
      {
        kind: "video",
        localPath: "/tmp/demo.mp4",
        coverImagePath: "/tmp/demo-cover.png",
        mimeType: "video/mp4"
      }
    ]
  });

  assert.equal(coverPath, "/tmp/demo-cover.png");
});

test("BilibiliBrowserConnector API publish reuses stored auth cookies before opening the browser", async () => {
  const runtimeConfig = resolveBrowserRuntimeConfig({
    ASP_BROWSER_HEADLESS: "true",
    ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
  });
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "asp-bilibili-browser-test-"));
  const videoPath = path.join(tempDir, "demo-video.mp4");
  writeFileSync(videoPath, Buffer.from("demo-video"));
  let apiPublishCalls = 0;
  const connector = new BilibiliBrowserConnector(
    {
      acquireSession: async () => {
        throw new Error("browser session should not be acquired when stored Bilibili auth is available");
      }
    } as unknown as BrowserManager,
    runtimeConfig,
    {
      apiPublish: async (input) => {
        apiPublishCalls += 1;
        assert.equal(input.cookies[0]?.name, "SESSDATA");
        return {
          aid: 123,
          bvid: "BV1storedauth",
          url: "https://www.bilibili.com/video/BV1storedauth"
        };
      },
      authService: {
        getCookies: () => [
          { name: "SESSDATA", value: "sess" },
          { name: "bili_jct", value: "csrf" },
          { name: "DedeUserID", value: "uid" },
          { name: "DedeUserID__ckMd5", value: "md5" }
        ],
        saveCookies: async () => {
          throw new Error("saveCookies should not be called for stored-auth fast path");
        }
      },
      enableSubmit: true,
      publishStrategy: "api"
    }
  );

  const receipt = await connector.publish({
    ...createVideoDraft(1),
    media: [
      {
        kind: "video",
        localPath: videoPath,
        mimeType: "video/mp4"
      }
    ]
  });

  assert.equal(apiPublishCalls, 1);
  assert.equal(receipt.status, "published");
  assert.equal(receipt.results[0]?.externalId, "BV1storedauth");
  assert.equal(receipt.results[0]?.url, "https://www.bilibili.com/video/BV1storedauth");
});

test("BilibiliBrowserConnector forwards platformOptions.bilibili into the API publish payload", async () => {
  const runtimeConfig = resolveBrowserRuntimeConfig({
    ASP_BROWSER_HEADLESS: "true",
    ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
  });
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "asp-bilibili-browser-test-"));
  const videoPath = path.join(tempDir, "demo-video.mp4");
  writeFileSync(videoPath, Buffer.from("demo-video"));
  const nativeScheduledFor = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const connector = new BilibiliBrowserConnector(
    {
      acquireSession: async () => {
        throw new Error("browser session should not be acquired when stored Bilibili auth is available");
      }
    } as unknown as BrowserManager,
    runtimeConfig,
    {
      apiPublish: async (input) => {
        assert.equal(input.tid, 171);
        assert.equal(input.copyright, 2);
        assert.equal(input.source, "https://github.com/openai");
        assert.equal(input.dynamic, "自动发布项目更新");
        assert.equal(input.subtitle?.open, true);
        assert.equal(input.subtitle?.lan, "zh-CN");
        assert.equal(input.dtime, Math.floor(Date.parse(nativeScheduledFor) / 1000));
        return {
          aid: 123,
          bvid: "BV1platformopts",
          url: "https://www.bilibili.com/video/BV1platformopts"
        };
      },
      authService: {
        getCookies: () => [
          { name: "SESSDATA", value: "sess" },
          { name: "bili_jct", value: "csrf" },
          { name: "DedeUserID", value: "uid" },
          { name: "DedeUserID__ckMd5", value: "md5" }
        ],
        saveCookies: async () => {
          throw new Error("saveCookies should not be called for stored-auth fast path");
        }
      },
      enableSubmit: true,
      publishStrategy: "api"
    }
  );

  const receipt = await connector.publish({
    ...createVideoDraft(1),
    media: [
      {
        kind: "video",
        localPath: videoPath,
        mimeType: "video/mp4"
      }
    ],
    platformOptions: {
      bilibili: {
        copyright: 2,
        dynamic: "自动发布项目更新",
        nativeScheduledFor,
        source: "https://github.com/openai",
        subtitleLan: "zh-CN",
        subtitleOpen: true,
        tid: 171
      }
    }
  });

  assert.equal(receipt.status, "published");
  assert.equal(receipt.results[0]?.externalId, "BV1platformopts");
});

test("BilibiliBrowserConnector browser strategy rejects API-only Bilibili platform options", async () => {
  const manager = new BrowserManager({
    ...resolveBrowserRuntimeConfig({
      ASP_BROWSER_HEADLESS: "true",
      ASP_BROWSER_RUNTIME_MODE: "extension_bridge"
    }),
    profileRoot: "/tmp/agent-social-publisher-test-profiles"
  });
  const connector = new BilibiliBrowserConnector(manager, manager.getRuntimeConfig(), {
    enableSubmit: true,
    publishStrategy: "browser"
  });

  const validation = await connector.validate({
    ...createVideoDraft(1),
    platformOptions: {
      bilibili: {
        tid: 171
      }
    }
  });

  assert.equal(validation.ok, false);
  assert.match(validation.errors.join(" "), /browser strategy does not support platformOptions\.bilibili\.tid/);
});
