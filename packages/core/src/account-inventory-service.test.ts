import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import type { DraftRecord, PublishJobRecord } from "../../schemas/src/index.js";
import { SqlitePublishingService } from "./sqlite-publishing-service.js";
import type { StoredDraftPublishExecution, StoredDraftPublishExecutor } from "./publishing-service.js";
import { AccountInventoryService } from "./account-inventory-service.js";

class FakePublishExecutor implements StoredDraftPublishExecutor {
  async publishDraft(draft: DraftRecord, _job: PublishJobRecord): Promise<StoredDraftPublishExecution> {
    const target = draft.targets[0];
    if (!target) {
      throw new Error("expected at least one target");
    }

    return {
      auditId: `audit_${target.platform}_${target.accountId ?? "main"}`,
      results: [
        {
          accountId: target.accountId ?? "main",
          connectorId: `${target.platform}-browser`,
          externalId: `external_${target.platform}_${target.accountId ?? "main"}`,
          platform: target.platform,
          status: "published",
          url: `https://example.test/${target.platform}/${target.accountId ?? "main"}`
        }
      ],
      status: "published"
    };
  }
}

function createDraftPayload(platform: "x" | "xiaohongshu", accountId = "main") {
  return {
    approvalPolicy: "auto",
    media: [
      {
        kind: "image" as const,
        localPath: "/tmp/demo.png"
      }
    ],
    tags: ["inventory"],
    targets: [
      {
        accountId,
        mode: "text_image" as const,
        platform
      }
    ],
    text: `${platform} inventory proof`,
    title: `Inventory ${platform}`
  };
}

test("AccountInventoryService discovers profiles and promotes published accounts to ready", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-inventory-"));

  try {
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "x", "x-main"), { recursive: true });
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "x", "x-smoke"), { recursive: true });
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "xiaohongshu", "xiaohongshu-main"), {
      recursive: true
    });

    const publishService = new SqlitePublishingService({
      cwd: root,
      publishExecutor: new FakePublishExecutor()
    });
    const xDraft = publishService.createDraft(createDraftPayload("x"));
    const xiaohongshuDraft = publishService.createDraft(createDraftPayload("xiaohongshu"));
    await publishService.publishNow(xDraft.id);
    await publishService.publishNow(xiaohongshuDraft.id);

    const inventory = new AccountInventoryService({ cwd: root });
    const accounts = await inventory.listAccounts();
    const platforms = await inventory.listPlatformInventory();

    assert.deepEqual(
      accounts.map((account) => ({
        accountId: account.accountId,
        authenticatedModes: account.authenticatedModes,
        platform: account.platform,
        readyModes: account.readyModes,
        status: account.status
      })),
      [
        {
          accountId: "main",
          authenticatedModes: ["text_image"],
          platform: "x",
          readyModes: ["text_image"],
          status: "ready"
        },
        {
          accountId: "smoke",
          authenticatedModes: [],
          platform: "x",
          readyModes: [],
          status: "discovered"
        },
        {
          accountId: "main",
          authenticatedModes: ["text_image"],
          platform: "xiaohongshu",
          readyModes: ["text_image"],
          status: "ready"
        }
      ]
    );

    const xPlatform = platforms.find((platform) => platform.platform === "x");
    const xiaohongshuPlatform = platforms.find((platform) => platform.platform === "xiaohongshu");
    const douyinPlatform = platforms.find((platform) => platform.platform === "douyin");
    const baijiahaoPlatform = platforms.find((platform) => platform.platform === "baijiahao");
    const bilibiliPlatform = platforms.find((platform) => platform.platform === "bilibili");
    const tiktokPlatform = platforms.find((platform) => platform.platform === "tiktok");
    const wechatOfficialAccountPlatform = platforms.find(
      (platform) => platform.platform === "wechat_official_account"
    );
    const wechatChannelsPlatform = platforms.find((platform) => platform.platform === "wechat_channels");
    const weiboPlatform = platforms.find((platform) => platform.platform === "weibo");
    const xueqiuPlatform = platforms.find((platform) => platform.platform === "xueqiu");

    assert.equal(xPlatform?.supportState, "ready");
    assert.deepEqual(xPlatform?.authenticatedAccountIds, ["main"]);
    assert.deepEqual(xPlatform?.authenticatedModes, ["text_image"]);
    assert.deepEqual(xPlatform?.readyAccountIds, ["main"]);
    assert.deepEqual(xPlatform?.accountIds, ["main", "smoke"]);
    assert.deepEqual(xPlatform?.implementedModes, ["text_image", "video"]);
    assert.deepEqual(xPlatform?.readyModes, ["text_image"]);
    assert.equal(xiaohongshuPlatform?.supportState, "ready");
    assert.deepEqual(xiaohongshuPlatform?.authenticatedAccountIds, ["main"]);
    assert.deepEqual(xiaohongshuPlatform?.implementedModes, ["text_image", "video"]);
    assert.deepEqual(xiaohongshuPlatform?.authenticatedModes, ["text_image"]);
    assert.deepEqual(xiaohongshuPlatform?.readyAccountIds, ["main"]);
    assert.deepEqual(xiaohongshuPlatform?.readyModes, ["text_image"]);
    assert.equal(douyinPlatform?.supportState, "implemented");
    assert.deepEqual(douyinPlatform?.authenticatedModes, []);
    assert.deepEqual(douyinPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(douyinPlatform?.readyModes, []);
    assert.equal(douyinPlatform?.blockedReason, "platform connector exists but no authenticated account is currently verified");
    assert.equal(baijiahaoPlatform?.supportState, "implemented");
    assert.deepEqual(baijiahaoPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(baijiahaoPlatform?.readyModes, []);
    assert.equal(bilibiliPlatform?.supportState, "implemented");
    assert.deepEqual(bilibiliPlatform?.authenticatedModes, []);
    assert.deepEqual(bilibiliPlatform?.implementedModes, ["video"]);
    assert.deepEqual(bilibiliPlatform?.readyModes, []);
    assert.equal(tiktokPlatform?.supportState, "implemented");
    assert.deepEqual(tiktokPlatform?.implementedModes, ["video"]);
    assert.deepEqual(tiktokPlatform?.readyModes, []);
    assert.equal(wechatOfficialAccountPlatform?.supportState, "implemented");
    assert.deepEqual(wechatOfficialAccountPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(wechatOfficialAccountPlatform?.readyModes, []);
    assert.equal(wechatChannelsPlatform?.supportState, "implemented");
    assert.deepEqual(wechatChannelsPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(wechatChannelsPlatform?.readyModes, []);
    assert.equal(weiboPlatform?.supportState, "implemented");
    assert.deepEqual(weiboPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(weiboPlatform?.readyModes, []);
    assert.equal(xueqiuPlatform?.supportState, "implemented");
    assert.deepEqual(xueqiuPlatform?.implementedModes, ["text_image"]);
    assert.deepEqual(xueqiuPlatform?.readyModes, []);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("AccountInventoryService marks implemented platforms without ready accounts as implemented", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-inventory-"));

  try {
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "x", "x-main"), { recursive: true });

    const inventory = new AccountInventoryService({ cwd: root });
    const accounts = await inventory.listAccounts();
    const platforms = await inventory.listPlatformInventory();
    const xPlatform = platforms.find((platform) => platform.platform === "x");

    assert.equal(accounts[0]?.status, "discovered");
    assert.equal(xPlatform?.supportState, "implemented");
    assert.deepEqual(xPlatform?.accountIds, ["main"]);
    assert.deepEqual(xPlatform?.authenticatedAccountIds, []);
    assert.deepEqual(xPlatform?.authenticatedModes, []);
    assert.deepEqual(xPlatform?.implementedModes, ["text_image", "video"]);
    assert.deepEqual(xPlatform?.readyAccountIds, []);
    assert.deepEqual(xPlatform?.readyModes, []);
    assert.equal(xPlatform?.blockedReason, "platform connector exists but no authenticated account is currently verified");
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("AccountInventoryService records explicit login and publish evidence for authenticated vs ready states", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-inventory-"));

  try {
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "tiktok", "tiktok-main"), { recursive: true });

    const inventory = new AccountInventoryService({ cwd: root });
    await inventory.recordEvidence({
      accountId: "main",
      evidenceType: "login_verified",
      mode: "video",
      note: "verified on the managed TikTok upload surface",
      observedAt: "2026-03-13T18:10:00.000Z",
      platform: "tiktok",
      url: "https://www.tiktok.com/tiktokstudio/upload?from=upload"
    });

    const firstAccounts = await inventory.listAccounts();
    const firstPlatforms = await inventory.listPlatformInventory();
    const tiktokAccount = firstAccounts.find((account) => account.platform === "tiktok");
    const tiktokPlatform = firstPlatforms.find((platform) => platform.platform === "tiktok");

    assert.equal(tiktokAccount?.status, "authenticated");
    assert.deepEqual(tiktokAccount?.authenticatedModes, ["video"]);
    assert.deepEqual(tiktokAccount?.readyModes, []);
    assert.equal(tiktokPlatform?.supportState, "authenticated");
    assert.deepEqual(tiktokPlatform?.authenticatedAccountIds, ["main"]);
    assert.deepEqual(tiktokPlatform?.authenticatedModes, ["video"]);
    assert.deepEqual(tiktokPlatform?.readyAccountIds, []);
    assert.deepEqual(tiktokPlatform?.readyModes, []);
    assert.equal(
      tiktokPlatform?.blockedReason,
      "platform account is authenticated on the managed runtime surface but no publish-ready evidence is currently verified"
    );

    await inventory.recordEvidence({
      accountId: "main",
      evidenceType: "publish_verified",
      mode: "video",
      note: "manual live proof recorded after a deliberate publish check",
      observedAt: "2026-03-13T18:15:00.000Z",
      platform: "tiktok",
      url: "https://www.tiktok.com/@example/video/1234567890"
    });

    const secondAccounts = await inventory.listAccounts();
    const secondPlatforms = await inventory.listPlatformInventory();
    const readyAccount = secondAccounts.find((account) => account.platform === "tiktok");
    const readyPlatform = secondPlatforms.find((platform) => platform.platform === "tiktok");

    assert.equal(readyAccount?.status, "ready");
    assert.deepEqual(readyAccount?.authenticatedModes, ["video"]);
    assert.deepEqual(readyAccount?.readyModes, ["video"]);
    assert.equal(readyPlatform?.supportState, "ready");
    assert.deepEqual(readyPlatform?.authenticatedAccountIds, ["main"]);
    assert.deepEqual(readyPlatform?.readyAccountIds, ["main"]);
    assert.deepEqual(readyPlatform?.authenticatedModes, ["video"]);
    assert.deepEqual(readyPlatform?.readyModes, ["video"]);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("AccountInventoryService builds a mode-aware readiness plan for implemented, authenticated, and ready states", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-readiness-plan-"));

  try {
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "x", "x-main"), { recursive: true });
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "tiktok", "tiktok-main"), { recursive: true });

    const publishService = new SqlitePublishingService({
      cwd: root,
      publishExecutor: new FakePublishExecutor()
    });
    const xDraft = publishService.createDraft(createDraftPayload("x"));
    await publishService.publishNow(xDraft.id);

    const inventory = new AccountInventoryService({ cwd: root });
    await inventory.recordEvidence({
      accountId: "main",
      evidenceType: "login_verified",
      mode: "video",
      observedAt: "2026-03-13T19:00:00.000Z",
      platform: "tiktok",
      url: "https://www.tiktok.com/tiktokstudio/upload?from=upload"
    });

    const readinessPlan = await inventory.listPlatformReadinessPlan();
    const xTextImage = readinessPlan.find((item) => item.platform === "x" && item.mode === "text_image");
    const xVideo = readinessPlan.find((item) => item.platform === "x" && item.mode === "video");
    const tiktokVideo = readinessPlan.find((item) => item.platform === "tiktok" && item.mode === "video");
    const bilibiliVideo = readinessPlan.find((item) => item.platform === "bilibili" && item.mode === "video");

    assert.equal(xTextImage?.currentState, "ready");
    assert.equal(xTextImage?.action, "none");
    assert.equal(xTextImage?.recommendedAccountId, "main");

    assert.equal(xVideo?.currentState, "implemented");
    assert.equal(xVideo?.action, "verify_login");
    assert.equal(xVideo?.requiredEvidenceType, "login_verified");
    assert.equal(xVideo?.recommendedAccountId, "main");

    assert.equal(tiktokVideo?.currentState, "authenticated");
    assert.equal(tiktokVideo?.action, "run_live_proof");
    assert.equal(tiktokVideo?.requiredEvidenceType, "publish_verified");
    assert.equal(tiktokVideo?.recommendedAccountId, "main");

    assert.equal(bilibiliVideo?.currentState, "implemented");
    assert.equal(bilibiliVideo?.action, "bootstrap_login");
    assert.equal(bilibiliVideo?.requiredEvidenceType, "login_verified");
    assert.equal(bilibiliVideo?.recommendedAccountId, "main");
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
