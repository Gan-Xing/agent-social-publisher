import assert from "node:assert/strict";
import test from "node:test";

import type { DraftRecord, PublishJobRecord } from "../../schemas/src/index.js";
import { InMemoryPublishingService } from "./memory-publishing-service.js";
import type { StoredDraftPublishExecution, StoredDraftPublishExecutor } from "./publishing-service.js";

function createDraftPayload(approvalPolicy: "auto" | "manual" = "auto", scheduledFor?: string) {
  return {
    approvalPolicy,
    media: [
      {
        kind: "image" as const,
        localPath: "/tmp/demo.png"
      }
    ],
    tags: ["mission"],
    targets: [
      {
        accountId: "main",
        mode: "text_image" as const,
        platform: "x" as const,
        scheduledFor
      }
    ],
    text: "Shared publish core test",
    title: "Mission"
  };
}

class FakePublishExecutor implements StoredDraftPublishExecutor {
  readonly publishedDraftIds: string[] = [];

  constructor(
    private readonly executionFactory: (draft: DraftRecord, job: PublishJobRecord) => StoredDraftPublishExecution,
    private readonly validationFactory?: (draft: DraftRecord) => string[],
    private readonly reconcileFactory?: (
      draft: DraftRecord,
      job: PublishJobRecord,
      receipt: { status: string }
    ) => StoredDraftPublishExecution | undefined
  ) {}

  async publishDraft(draft: DraftRecord, job: PublishJobRecord): Promise<StoredDraftPublishExecution> {
    this.publishedDraftIds.push(draft.id);
    return this.executionFactory(draft, job);
  }

  async validateDraft(draft: DraftRecord): Promise<string[]> {
    return this.validationFactory ? this.validationFactory(draft) : [];
  }

  async reconcileReceipt(
    draft: DraftRecord,
    job: PublishJobRecord,
    receipt: { status: string }
  ): Promise<StoredDraftPublishExecution | undefined> {
    return this.reconcileFactory ? this.reconcileFactory(draft, job, receipt) : undefined;
  }
}

test("publishNow uses the injected executor for auto-approval drafts", async () => {
  const executor = new FakePublishExecutor((draft, job) => ({
    auditId: "audit_real",
    results: [
      {
        accountId: draft.targets[0]?.accountId,
        connectorId: "x-browser",
        externalId: "2030815462016029138",
        platform: "x",
        status: "published",
        url: `https://x.com/realganxing/status/2030815462016029138?job=${job.id}`
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto"));

  const result = await service.publishNow(draft.id);

  assert.equal(result.job.status, "published");
  assert.equal(result.receipt?.results[0]?.connectorId, "x-browser");
  assert.equal(result.receipt?.results[0]?.url?.includes("example.invalid"), false);
  assert.deepEqual(executor.publishedDraftIds, [draft.id]);
});

test("approveJob defers executor work until manual approval is granted", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        platform: "x",
        status: "published",
        url: "https://x.com/example/status/1"
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("manual"));

  const publishResult = await service.publishNow(draft.id);
  assert.equal(publishResult.job.status, "awaiting_approval");
  assert.equal(executor.publishedDraftIds.length, 0);

  const receipt = await service.approveJob(publishResult.job.id);
  assert.equal(receipt.status, "published");
  assert.deepEqual(executor.publishedDraftIds, [draft.id]);
});

test("validateDraftTargets merges connector-specific validation errors", async () => {
  const executor = new FakePublishExecutor(
    () => ({
      results: [],
      status: "failed"
    }),
    () => ["x/main:text_image x browser profile is not logged in"]
  );
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto"));

  const validation = await service.validateDraftTargets(draft.id);

  assert.equal(validation.ok, false);
  assert(validation.errors.includes("x/main:text_image x browser profile is not logged in"));
});

test("getReceipt persists reconciled receipt upgrades from queued to published", async () => {
  const executor = new FakePublishExecutor(
    () => ({
      results: [
        {
          accountId: "main",
          connectorId: "x-browser",
          platform: "x",
          status: "queued",
          url: "https://x.com/realganxing"
        }
      ],
      status: "queued"
    }),
    undefined,
    (_draft, _job, receipt) => {
      if (receipt.status !== "queued") {
        return undefined;
      }

      return {
        results: [
          {
            accountId: "main",
            connectorId: "x-browser",
            externalId: "2032418112688074863",
            platform: "x",
            status: "published",
            url: "https://x.com/realganxing/status/2032418112688074863"
          }
        ],
        status: "published"
      };
    }
  );
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto"));
  const publishResult = await service.publishNow(draft.id);

  const receipt = await service.getReceipt(publishResult.job.id);
  const persistedJob = service.getJob(publishResult.job.id);

  assert.equal(receipt.status, "published");
  assert.equal(receipt.results[0]?.externalId, "2032418112688074863");
  assert.equal(persistedJob.status, "published");
});

test("schedulePublish queues an auto-approval draft without executing it", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        platform: "x",
        status: "published",
        url: "https://x.com/example/status/1"
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const scheduledFor = new Date(Date.now() + 60_000).toISOString();
  const draft = service.createDraft(createDraftPayload("auto", scheduledFor));

  const result = await service.schedulePublish(draft.id);
  const queuedJob = service.getJob(result.job.id);

  assert.equal(result.receipt, undefined);
  assert.equal(result.job.status, "queued");
  assert.equal(queuedJob.attemptCount, 0);
  assert.equal(queuedJob.scheduledFor, scheduledFor);
  assert.deepEqual(executor.publishedDraftIds, []);
});

test("runDueJobs executes only queued jobs that are due", async () => {
  const executor = new FakePublishExecutor((draft) => ({
    results: [
      {
        platform: "x",
        status: "published",
        url: `https://x.com/example/status/${draft.id}`
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const dueDraft = service.createDraft(createDraftPayload("auto", new Date(Date.now() - 60_000).toISOString()));
  const laterDraft = service.createDraft(createDraftPayload("auto", new Date(Date.now() + 3_600_000).toISOString()));

  const dueResult = await service.schedulePublish(dueDraft.id);
  const laterResult = await service.schedulePublish(laterDraft.id);
  const workerResult = await service.runDueJobs();

  assert.equal(workerResult.scannedJobCount, 1);
  assert.deepEqual(workerResult.processedJobIds, [dueResult.job.id]);
  assert.equal(service.getJob(dueResult.job.id).status, "published");
  assert.equal(service.getJob(laterResult.job.id).status, "queued");
});

test("runQueuedJob refuses to execute a future scheduled job without force", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        platform: "x",
        status: "published",
        url: "https://x.com/example/status/2"
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto", new Date(Date.now() + 60_000).toISOString()));
  const result = await service.schedulePublish(draft.id);

  await assert.rejects(() => service.runQueuedJob(result.job.id), /scheduled for later execution/);
  assert.equal(service.getJob(result.job.id).status, "queued");
  assert.equal(service.getJob(result.job.id).attemptCount, 0);
});

test("retryJob creates a new queued job only for safely retryable failed receipts", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        error: "timeline verification failed",
        platform: "x",
        status: "failed"
      }
    ],
    status: "failed"
  }));
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto"));
  const failedResult = await service.publishNow(draft.id);

  const retryResult = await service.retryJob(failedResult.job.id);

  assert.equal(service.getJob(failedResult.job.id).status, "failed");
  assert.equal(retryResult.job.status, "queued");
  assert.equal(retryResult.job.retryOfJobId, failedResult.job.id);
  assert.equal(retryResult.job.attemptCount, 0);
});

test("cancelJob moves a queued job into cancelled without executing it", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        platform: "x",
        status: "published",
        url: "https://x.com/example/status/3"
      }
    ],
    status: "published"
  }));
  const service = new InMemoryPublishingService(executor);
  const draft = service.createDraft(createDraftPayload("auto", new Date(Date.now() + 60_000).toISOString()));
  const scheduled = await service.schedulePublish(draft.id);

  const cancelled = service.cancelJob(scheduled.job.id);

  assert.equal(cancelled.status, "cancelled");
  assert.equal(service.getJob(scheduled.job.id).status, "cancelled");
  assert.equal(service.getDraft(draft.id).status, "draft");
  assert.deepEqual(executor.publishedDraftIds, []);
});

test("listPublishJobs returns queue-facing action hints and receipt summaries", async () => {
  const executor = new FakePublishExecutor(() => ({
    results: [
      {
        error: "connector timeout",
        platform: "x",
        status: "failed"
      }
    ],
    status: "failed"
  }));
  const service = new InMemoryPublishingService(executor);
  const manualDraft = service.createDraft(createDraftPayload("manual"));
  const scheduledDraft = service.createDraft(createDraftPayload("auto", new Date(Date.now() - 60_000).toISOString()));
  const failedDraft = service.createDraft(createDraftPayload("auto"));

  const manualJob = await service.publishNow(manualDraft.id);
  const queuedJob = await service.schedulePublish(scheduledDraft.id);
  const failedJob = await service.publishNow(failedDraft.id);

  const jobs = await service.listPublishJobs({ limit: 10 });
  const manualOverview = jobs.find((item) => item.job.id === manualJob.job.id);
  const queuedOverview = jobs.find((item) => item.job.id === queuedJob.job.id);
  const failedOverview = jobs.find((item) => item.job.id === failedJob.job.id);

  assert.equal(manualOverview?.nextAction, "approve_publish_job");
  assert.equal(manualOverview?.canCancel, true);
  assert.equal(queuedOverview?.nextAction, "run_publish_job");
  assert.equal(queuedOverview?.canCancel, true);
  assert.equal(queuedOverview?.isDue, true);
  assert.equal(failedOverview?.canRetry, true);
  assert.equal(failedOverview?.canCancel, false);
  assert.equal(failedOverview?.nextAction, "retry_publish_job");
  assert.equal(failedOverview?.receipt?.failedCount, 1);
  assert.equal(failedOverview?.draft.targetPlatforms[0], "x");
});
