import assert from "node:assert/strict";
import test from "node:test";

import type { DraftRecord, PlatformId, PublishReceipt } from "../../schemas/src/index.js";
import { StoredDraftPublishingService } from "./stored-draft-publisher.js";

function createDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_multi_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/demo.png"
      }
    ],
    status: "draft",
    tags: ["mission"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "x"
      },
      {
        accountId: "main",
        mode: "text_image",
        platform: "xiaohongshu"
      }
    ],
    text: "Shared stored draft publish",
    title: "Mission",
    updatedAt: timestamp
  };
}

function createVideoDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_video_target",
    media: [
      {
        kind: "video",
        localPath: "/tmp/demo.mp4",
        mimeType: "video/mp4"
      }
    ],
    status: "draft",
    tags: ["video"],
    targets: [
      {
        accountId: "main",
        mode: "video",
        platform: "x"
      }
    ],
    text: "Shared stored draft video publish",
    title: "Mission Video",
    updatedAt: timestamp
  };
}

function createBilibiliVideoDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_bilibili_video_target",
    media: [
      {
        kind: "video",
        localPath: "/tmp/bilibili-demo.mp4",
        mimeType: "video/mp4"
      }
    ],
    status: "draft",
    tags: ["video", "bilibili"],
    targets: [
      {
        accountId: "test",
        mode: "video",
        platform: "bilibili"
      }
    ],
    text: "Shared bilibili video publish",
    title: "Bilibili Mission Video",
    updatedAt: timestamp
  };
}

function createTiktokVideoDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_tiktok_video_target",
    media: [
      {
        kind: "video",
        localPath: "/tmp/tiktok-demo.mp4",
        mimeType: "video/mp4"
      }
    ],
    status: "draft",
    tags: ["video", "tiktok"],
    targets: [
      {
        accountId: "main",
        mode: "video",
        platform: "tiktok"
      }
    ],
    text: "Shared tiktok video publish",
    title: "TikTok Mission Video",
    updatedAt: timestamp
  };
}

function createWeiboDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_weibo_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/weibo-demo.png"
      }
    ],
    status: "draft",
    tags: ["weibo"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "weibo"
      }
    ],
    text: "Shared weibo text-image publish",
    title: "Weibo Mission",
    updatedAt: timestamp
  };
}

function createXueqiuDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_xueqiu_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/xueqiu-demo.png"
      }
    ],
    status: "draft",
    tags: ["xueqiu"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "xueqiu"
      }
    ],
    text: "Shared xueqiu text-image publish",
    title: "Xueqiu Mission",
    updatedAt: timestamp
  };
}

function createBaijiahaoDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_baijiahao_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/baijiahao-demo.png"
      }
    ],
    status: "draft",
    tags: ["baijiahao"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "baijiahao"
      }
    ],
    text: "Shared baijiahao text-image publish",
    title: "Baijiahao Mission",
    updatedAt: timestamp
  };
}

function createWechatChannelsDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_wechat_channels_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/wechat-channels-demo.png"
      }
    ],
    status: "draft",
    tags: ["wechat_channels"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "wechat_channels"
      }
    ],
    text: "Shared wechat channels text-image publish",
    title: "Wechat Channels Mission",
    updatedAt: timestamp
  };
}

function createWechatOfficialAccountDraft(): DraftRecord {
  const timestamp = new Date().toISOString();

  return {
    approvalPolicy: "auto",
    createdAt: timestamp,
    id: "draft_wechat_official_account_target",
    media: [
      {
        kind: "image",
        localPath: "/tmp/wechat-official-account-demo.png"
      }
    ],
    status: "draft",
    tags: ["wechat_official_account"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "wechat_official_account"
      }
    ],
    text: "Shared wechat official account text-image publish",
    title: "Wechat Official Account Mission",
    updatedAt: timestamp
  };
}

class FakeConnector {
  constructor(
    private readonly connectorId: string,
    private readonly publishFactory: (draft: DraftRecord) => PublishReceipt,
    private readonly validateErrors: string[] = [],
    private readonly reconcileFactory?: (draft: DraftRecord) => {
      externalId?: string;
      status: "published" | "queued";
      url?: string;
    } | undefined
  ) {}

  async buildPublishPlan(): Promise<{ connectorId: string }> {
    return { connectorId: this.connectorId };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    return this.publishFactory(draft);
  }

  async validate(): Promise<{ errors: string[]; ok: boolean }> {
    return {
      errors: this.validateErrors,
      ok: this.validateErrors.length === 0
    };
  }

  async reconcileQueuedResult(draft: DraftRecord) {
    if (!this.reconcileFactory) {
      return undefined;
    }

    const result = this.reconcileFactory(draft);
    if (!result) {
      return undefined;
    }

    return {
      accountId: draft.targets[0]?.accountId,
      connectorId: this.connectorId,
      externalId: result.externalId,
      platform: draft.targets[0]!.platform,
      status: result.status,
      url: result.url
    } as const;
  }
}

test("StoredDraftPublishingService validates and publishes each target independently", async () => {
  const draft = createDraft();
  const publishedPlatforms: PlatformId[] = [];
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        const platform = target.platform;
        if (platform === "x") {
          return new FakeConnector("x-browser", (scopedDraft) => {
            publishedPlatforms.push(scopedDraft.targets[0]!.platform);
            return {
              auditId: "audit_x",
              jobId: "job_x",
              results: [
                {
                  platform: "x",
                  status: "published",
                  url: "https://x.com/example/status/2030815462016029138"
                }
              ],
              status: "published"
            };
          });
        }

        return new FakeConnector(
          "xiaohongshu-browser",
          (scopedDraft) => {
            publishedPlatforms.push(scopedDraft.targets[0]!.platform);
            throw new Error("xiaohongshu composer changed");
          },
          ["title is required"]
        );
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, ["xiaohongshu/main:text_image title is required"]);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_shared",
    idempotencyKey: "publish_shared",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.deepEqual(publishedPlatforms, ["x", "xiaohongshu"]);
  assert.equal(execution.status, "partial_failure");
  assert.equal(execution.results.length, 2);
  assert.equal(execution.results[0]?.connectorId, "x-browser");
  assert.equal(execution.results[0]?.externalId, "2030815462016029138");
  assert.equal(execution.results[1]?.status, "failed");
  assert.equal(execution.results[1]?.accountId, "main");
});

test("StoredDraftPublishingService reconciles queued X receipts into published status urls", async () => {
  const draft = createDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        const platform = target.platform;
        if (platform === "x") {
          return new FakeConnector(
            "x-browser",
            () => ({
              auditId: "audit_x",
              jobId: "job_x",
              results: [
                {
                  platform: "x",
                  status: "queued",
                  url: "https://x.com/realganxing"
                }
              ],
              status: "queued"
            }),
            [],
            () => ({
              externalId: "2032418112688074863",
              status: "published",
              url: "https://x.com/realganxing/status/2032418112688074863"
            })
          );
        }

        return new FakeConnector("xiaohongshu-browser", () => ({
          auditId: "audit_xhs",
          jobId: "job_xhs",
          results: [
            {
              platform: "xiaohongshu",
              status: "published",
              url: "https://creator.xiaohongshu.com/publish/success"
            }
          ],
          status: "published"
        }));
      }
    }
  });

  const reconciled = await service.reconcileReceipt(
    draft,
    {
      attemptCount: 0,
      createdAt: draft.createdAt,
      draftId: draft.id,
      id: "job_shared",
      idempotencyKey: "publish_shared",
      requiresApproval: false,
      status: "queued",
      targetCount: draft.targets.length,
      updatedAt: draft.updatedAt
    },
    {
      auditId: "audit_shared",
      jobId: "job_shared",
      results: [
        {
          accountId: "main",
          connectorId: "x-browser",
          platform: "x",
          status: "queued",
          url: "https://x.com/realganxing"
        },
        {
          accountId: "main",
          connectorId: "xiaohongshu-browser",
          externalId: "xhs-note-id",
          platform: "xiaohongshu",
          status: "published",
          url: "https://creator.xiaohongshu.com/publish/success"
        }
      ],
      status: "queued"
    }
  );

  assert.equal(reconciled?.status, "published");
  assert.equal(reconciled?.results[0]?.status, "published");
  assert.equal(reconciled?.results[0]?.url, "https://x.com/realganxing/status/2032418112688074863");
  assert.equal(reconciled?.results[0]?.externalId, "2032418112688074863");
});

test("StoredDraftPublishingService allows X video drafts through the shared path", async () => {
  const draft = createVideoDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "x");
        return new FakeConnector("x-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.mode, "video");
          assert.equal(scopedDraft.media[0]?.kind, "video");
          return {
            auditId: "audit_x_video",
            jobId: "job_x_video",
            results: [
              {
                platform: "x",
                status: "published",
                url: "https://x.com/example/status/2033000000000000000"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_shared_video",
    idempotencyKey: "publish_shared_video",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "x");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.externalId, "2033000000000000000");
});

test("StoredDraftPublishingService routes bilibili video drafts through the generic connector resolver", async () => {
  const draft = createBilibiliVideoDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "bilibili");
        assert.equal(target.mode, "video");
        return new FakeConnector("bilibili-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "bilibili");
          assert.equal(scopedDraft.targets[0]?.mode, "video");
          return {
            auditId: "audit_bilibili_video",
            jobId: "job_bilibili_video",
            results: [
              {
                platform: "bilibili",
                status: "published",
                url: "https://member.bilibili.com/platform/upload-manager/article"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_bilibili_video",
    idempotencyKey: "publish_bilibili_video",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.connectorId, "bilibili-browser");
  assert.equal(execution.results[0]?.platform, "bilibili");
});

test("StoredDraftPublishingService routes tiktok video drafts through the generic connector resolver", async () => {
  const draft = createTiktokVideoDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "tiktok");
        assert.equal(target.mode, "video");
        return new FakeConnector("tiktok-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "tiktok");
          assert.equal(scopedDraft.targets[0]?.mode, "video");
          assert.equal(scopedDraft.media[0]?.kind, "video");
          return {
            auditId: "audit_tiktok_video",
            jobId: "job_tiktok_video",
            results: [
              {
                platform: "tiktok",
                status: "published",
                url: "https://www.tiktok.com/@example/video/1234567890"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_tiktok_video",
    idempotencyKey: "publish_tiktok_video",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.connectorId, "tiktok-browser");
  assert.equal(execution.results[0]?.platform, "tiktok");
});

test("StoredDraftPublishingService routes weibo text-image drafts through the generic connector resolver", async () => {
  const draft = createWeiboDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "weibo");
        assert.equal(target.mode, "text_image");
        return new FakeConnector("weibo-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "weibo");
          assert.equal(scopedDraft.targets[0]?.mode, "text_image");
          assert.equal(scopedDraft.media[0]?.kind, "image");
          return {
            auditId: "audit_weibo_text_image",
            jobId: "job_weibo_text_image",
            results: [
              {
                platform: "weibo",
                status: "published",
                url: "https://weibo.com/1234567890/ABCDEF"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_weibo_text_image",
    idempotencyKey: "publish_weibo_text_image",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "weibo");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.connectorId, "weibo-browser");
});

test("StoredDraftPublishingService routes xueqiu text-image drafts through the generic connector resolver", async () => {
  const draft = createXueqiuDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "xueqiu");
        assert.equal(target.mode, "text_image");
        return new FakeConnector("xueqiu-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "xueqiu");
          assert.equal(scopedDraft.targets[0]?.mode, "text_image");
          assert.equal(scopedDraft.media[0]?.kind, "image");
          return {
            auditId: "audit_xueqiu_text_image",
            jobId: "job_xueqiu_text_image",
            results: [
              {
                platform: "xueqiu",
                status: "published",
                url: "https://xueqiu.com/1234567890/ABCDEF"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_xueqiu_text_image",
    idempotencyKey: "publish_xueqiu_text_image",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "xueqiu");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.connectorId, "xueqiu-browser");
});

test("StoredDraftPublishingService routes baijiahao text-image drafts through the generic connector resolver", async () => {
  const draft = createBaijiahaoDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "baijiahao");
        assert.equal(target.mode, "text_image");
        return new FakeConnector("baijiahao-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "baijiahao");
          assert.equal(scopedDraft.targets[0]?.mode, "text_image");
          assert.equal(scopedDraft.media[0]?.kind, "image");
          return {
            auditId: "audit_baijiahao_text_image",
            jobId: "job_baijiahao_text_image",
            results: [
              {
                platform: "baijiahao",
                status: "published",
                url: "https://baijiahao.baidu.com/s?id=1234567890123456789"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_baijiahao_text_image",
    idempotencyKey: "publish_baijiahao_text_image",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "baijiahao");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.connectorId, "baijiahao-browser");
});

test("StoredDraftPublishingService routes wechat channels text-image drafts through the generic connector resolver", async () => {
  const draft = createWechatChannelsDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "wechat_channels");
        assert.equal(target.mode, "text_image");
        return new FakeConnector("wechat-channels-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "wechat_channels");
          assert.equal(scopedDraft.targets[0]?.mode, "text_image");
          assert.equal(scopedDraft.media[0]?.kind, "image");
          return {
            auditId: "audit_wechat_channels_text_image",
            jobId: "job_wechat_channels_text_image",
            results: [
              {
                platform: "wechat_channels",
                status: "published",
                url: "https://channels.weixin.qq.com/post/1234567890"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_wechat_channels_text_image",
    idempotencyKey: "publish_wechat_channels_text_image",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "wechat_channels");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.connectorId, "wechat-channels-browser");
});

test("StoredDraftPublishingService routes wechat official account text-image drafts through the generic connector resolver", async () => {
  const draft = createWechatOfficialAccountDraft();
  const service = new StoredDraftPublishingService({
    connectorRegistry: {
      resolveDraftConnector(target) {
        assert.equal(target.platform, "wechat_official_account");
        assert.equal(target.mode, "text_image");
        return new FakeConnector("wechat-official-account-browser", (scopedDraft) => {
          assert.equal(scopedDraft.targets[0]?.platform, "wechat_official_account");
          assert.equal(scopedDraft.targets[0]?.mode, "text_image");
          assert.equal(scopedDraft.media[0]?.kind, "image");
          return {
            auditId: "audit_wechat_official_account_text_image",
            jobId: "job_wechat_official_account_text_image",
            results: [
              {
                platform: "wechat_official_account",
                status: "published",
                url: "https://mp.weixin.qq.com/s/example"
              }
            ],
            status: "published"
          };
        });
      }
    }
  });

  const validationErrors = await service.validateDraft(draft);
  assert.deepEqual(validationErrors, []);

  const execution = await service.publishDraft(draft, {
    attemptCount: 0,
    createdAt: draft.createdAt,
    draftId: draft.id,
    id: "job_wechat_official_account_text_image",
    idempotencyKey: "publish_wechat_official_account_text_image",
    requiresApproval: false,
    status: "queued",
    targetCount: draft.targets.length,
    updatedAt: draft.updatedAt
  });

  assert.equal(execution.status, "published");
  assert.equal(execution.results[0]?.platform, "wechat_official_account");
  assert.equal(execution.results[0]?.status, "published");
  assert.equal(execution.results[0]?.connectorId, "wechat-official-account-browser");
});
