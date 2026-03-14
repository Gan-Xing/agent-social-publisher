import assert from "node:assert/strict";
import test from "node:test";

import type { PublishNowResult, PublishingService, RunDueJobsResult } from "../../core/src/index.js";
import type {
  DraftInput,
  DraftRecord,
  PlatformId,
  PublishJobRecord,
  PublishReceipt,
  PublishTextImageRequest,
  PublishValidationResult,
  RenderTextImageCardRequest,
  RenderTextImageCardResult
} from "../../schemas/src/index.js";
import { ProjectUpdatePublishingService } from "./project-update-publisher.js";
import { TextImagePublishingService } from "./text-image-publisher.js";

function createRequest(overrides: Partial<PublishTextImageRequest> = {}): PublishTextImageRequest {
  return {
    approvalPolicy: "auto",
    dryRun: false,
    generatedCardMode: "fallback",
    images: [],
    platform: "x",
    tags: ["mission"],
    text: "Shared high-level wrapper test",
    ...overrides
  };
}

class FakePublishingService implements PublishingService {
  readonly createdDrafts: DraftRecord[] = [];

  readonly publishNowCalls: string[] = [];

  readonly receiptFetches: string[] = [];

  private draftId = 0;

  private jobId = 0;

  private readonly drafts = new Map<string, DraftRecord>();

  private readonly jobs = new Map<string, PublishJobRecord>();

  constructor(
    private readonly mode: "auto" | "manual" = "auto",
    private readonly reconciledReceipt: PublishReceipt = {
      auditId: "audit_reconciled",
      jobId: "job_1",
      results: [
        {
          connectorId: "x-browser",
          externalId: "2032418112688074863",
          platform: "x",
          status: "published",
          url: "https://x.com/realganxing/status/2032418112688074863"
        }
      ],
      status: "published"
    }
  ) {}

  approveJob(): Promise<PublishReceipt> {
    throw new Error("not used in this test");
  }

  cancelJob(): PublishJobRecord {
    throw new Error("not used in this test");
  }

  createDraft(payload: unknown): DraftRecord {
    const input = payload as DraftInput;
    const timestamp = "2026-03-13T12:00:00.000Z";
    const draft: DraftRecord = {
      ...input,
      createdAt: timestamp,
      id: `draft_${++this.draftId}`,
      status: "draft",
      updatedAt: timestamp
    };
    this.drafts.set(draft.id, draft);
    this.createdDrafts.push(draft);
    return draft;
  }

  getDraft(draftId: string): DraftRecord {
    const draft = this.drafts.get(draftId);
    if (!draft) {
      throw new Error(`draft not found: ${draftId}`);
    }
    return draft;
  }

  getJob(jobId: string): PublishJobRecord {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`job not found: ${jobId}`);
    }
    return job;
  }

  async getReceipt(jobId: string): Promise<PublishReceipt> {
    this.receiptFetches.push(jobId);
    const job = this.getJob(jobId);
    job.status = this.reconciledReceipt.status;
    job.updatedAt = "2026-03-13T12:05:00.000Z";
    this.jobs.set(jobId, job);

    const draft = this.getDraft(job.draftId);
    draft.status = "published";
    draft.updatedAt = job.updatedAt;
    this.drafts.set(draft.id, draft);

    return {
      ...this.reconciledReceipt,
      jobId
    };
  }

  listPlatformCapabilities() {
    return [];
  }

  async listPublishJobs() {
    return [];
  }

  async publishNow(draftId: string): Promise<PublishNowResult> {
    this.publishNowCalls.push(draftId);
    const draft = this.getDraft(draftId);
    const timestamp = "2026-03-13T12:01:00.000Z";
    const job: PublishJobRecord = {
      attemptCount: 0,
      createdAt: timestamp,
      draftId,
      id: `job_${++this.jobId}`,
      idempotencyKey: `publish_${this.jobId}`,
      requiresApproval: this.mode === "manual",
      status: this.mode === "manual" ? "awaiting_approval" : "queued",
      targetCount: draft.targets.length,
      updatedAt: timestamp
    };
    this.jobs.set(job.id, job);

    draft.status = this.mode === "manual" ? "scheduled" : "scheduled";
    draft.updatedAt = timestamp;
    this.drafts.set(draft.id, draft);

    const validation: PublishValidationResult = {
      capabilityMatches: [],
      draftId,
      errors: [],
      ok: true
    };

    if (this.mode === "manual") {
      return {
        job,
        nextAction: "approve_publish_job",
        validation
      };
    }

    return {
      job,
      receipt: {
        auditId: "audit_initial",
        jobId: job.id,
        results: [
          {
            connectorId: "x-browser",
            platform: "x",
            status: "queued",
            url: "https://x.com/realganxing"
          }
        ],
        status: "queued"
      },
      validation
    };
  }

  retryJob(): Promise<PublishNowResult> {
    throw new Error("not used in this test");
  }

  async runDueJobs(): Promise<RunDueJobsResult> {
    throw new Error("not used in this test");
  }

  runQueuedJob(): Promise<PublishReceipt> {
    throw new Error("not used in this test");
  }

  schedulePublish(): Promise<PublishNowResult> {
    throw new Error("not used in this test");
  }

  async validateDraftTargets(draftId: string): Promise<PublishValidationResult> {
    return {
      capabilityMatches: [],
      draftId,
      errors: [],
      ok: true
    };
  }
}

class FakeCardService {
  constructor(private readonly assetPath = "/tmp/generated-card.png") {}

  async render(_request: RenderTextImageCardRequest): Promise<RenderTextImageCardResult> {
    return {
      asset: {
        kind: "image",
        localPath: this.assetPath
      },
      spec: {
        bullets: ["one", "two"],
        height: 1080,
        layout: "portrait",
        outputPath: this.assetPath,
        theme: "default",
        title: "Card",
        width: 1080
      }
    };
  }
}

class FakeConnectorRegistry {
  readonly buildPlanPlatforms: PlatformId[] = [];

  readonly publishDrafts: DraftRecord[] = [];

  readonly resolveOptions: Array<{ enableSubmit?: boolean; fallbackTimelineVerify?: boolean }> = [];

  resolveTextImageConnector(
    platform: PlatformId,
    options?: { enableSubmit?: boolean; fallbackTimelineVerify?: boolean }
  ) {
    this.resolveOptions.push(options ?? {});
    return {
      buildPublishPlan: async (draft: DraftRecord) => {
        this.buildPlanPlatforms.push(platform);
        return {
          connectorId: `${platform}-browser`
        };
      },
      publish: async (draft: DraftRecord) => {
        this.publishDrafts.push(draft);
        return {
          auditId: "audit_dry_run",
          jobId: "job_dry_run",
          results: [
            {
              platform,
              status: "queued" as const,
              url: `https://${platform}.example.test/dry-run`
            }
          ],
          status: "queued" as const
        };
      }
    };
  }
}

test("TextImagePublishingService real execution uses the shared publishing service and reconciled receipt", async () => {
  const publishingService = new FakePublishingService("auto");
  const connectorRegistry = new FakeConnectorRegistry();
  const service = new TextImagePublishingService("/tmp", process.env, {
    cardService: new FakeCardService(),
    connectorRegistry,
    publishingService
  });

  const result = await service.publish(createRequest());

  assert.equal(publishingService.createdDrafts.length, 1);
  assert.deepEqual(publishingService.publishNowCalls, [publishingService.createdDrafts[0]!.id]);
  assert.deepEqual(publishingService.receiptFetches, ["job_1"]);
  assert.equal(connectorRegistry.publishDrafts.length, 0);
  assert.equal(result.usedConnector, "x-browser");
  assert.equal(result.job?.status, "published");
  assert.equal(result.receipt?.status, "published");
  assert.equal(result.receipt?.results[0]?.externalId, "2032418112688074863");
  assert.equal(result.validation?.ok, true);
  assert.equal(result.generatedAssets.length, 1);
});

test("TextImagePublishingService respects the shared manual approval gate for real execution", async () => {
  const publishingService = new FakePublishingService("manual");
  const service = new TextImagePublishingService("/tmp", process.env, {
    cardService: new FakeCardService(),
    connectorRegistry: new FakeConnectorRegistry(),
    publishingService
  });

  const result = await service.publish(createRequest({ approvalPolicy: "manual" }));

  assert.equal(result.job?.status, "awaiting_approval");
  assert.equal(result.nextAction, "approve_publish_job");
  assert.equal(result.receipt, undefined);
});

test("TextImagePublishingService keeps dryRun as a thin direct path and honors generatedCardMode fallback", async () => {
  const publishingService = new FakePublishingService("auto");
  const connectorRegistry = new FakeConnectorRegistry();
  const service = new TextImagePublishingService("/tmp", process.env, {
    cardService: new FakeCardService("/tmp/preview-card.png"),
    connectorRegistry,
    publishingService
  });

  const result = await service.publish(
    createRequest({
      dryRun: true,
      generatedCard: {
        title: "Preview"
      },
      generatedCardMode: "fallback",
      images: [
        {
          kind: "image",
          localPath: "/tmp/original.png"
        }
      ]
    })
  );

  assert.equal(publishingService.createdDrafts.length, 0);
  assert.equal(connectorRegistry.resolveOptions[0]?.enableSubmit, false);
  assert.equal(connectorRegistry.publishDrafts.length, 1);
  assert.equal(result.draft.media.length, 1);
  assert.equal(result.draft.media[0]?.localPath, "/tmp/original.png");
  assert.equal(result.generatedAssets[0]?.localPath, "/tmp/preview-card.png");
});

test("ProjectUpdatePublishingService delegates execution through TextImagePublishingService", async () => {
  const publishCalls: PublishTextImageRequest[] = [];
  const service = new ProjectUpdatePublishingService("/tmp", process.env, {
    cardService: new FakeCardService("/tmp/project-card.png"),
    textImagePublishingService: {
      publish: async (request) => {
        publishCalls.push(request);
        return {
          draft: {
            approvalPolicy: request.approvalPolicy,
            createdAt: "2026-03-13T12:00:00.000Z",
            id: "draft_project_update",
            media: request.images,
            status: "published",
            tags: request.tags,
            targets: [
              {
                accountId: request.accountId,
                mode: "text_image",
                platform: request.platform
              }
            ],
            text: request.text,
            title: request.title,
            updatedAt: "2026-03-13T12:00:00.000Z"
          },
          generatedAssets: [],
          receipt: {
            auditId: "audit_project",
            jobId: "job_project",
            results: [
              {
                platform: request.platform,
                status: "published",
                url: "https://x.com/example/status/1"
              }
            ],
            status: "published"
          },
          usedConnector: "x-browser"
        };
      }
    }
  });

  const result = await service.publishToX({
    approvalPolicy: "auto",
    bullets: ["worker queue", "shared receipt"],
    dryRun: false,
    hashtags: ["ai"],
    summary: "Aligned the high-level tools with the shared draft lifecycle.",
    tags: ["mission"],
    title: "Agent Social Publisher"
  });

  assert.equal(publishCalls.length, 1);
  assert.equal(publishCalls[0]?.images[0]?.localPath, "/tmp/project-card.png");
  assert.match(result.text, /Aligned the high-level tools/);
  assert.equal(result.publish.usedConnector, "x-browser");
});
