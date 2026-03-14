import { randomUUID } from "node:crypto";

import {
  type DraftRecord,
  type DraftStatus,
  type ListPublishJobsInput,
  type PlatformCapability,
  type PublishJobOverview,
  type PublishJobRecord,
  type PublishJobStatus,
  type PublishReceipt,
  type PublishResult,
  type PublishValidationResult,
  getPlatformCapabilities,
  parseDraftInput
} from "../../schemas/src/index.js";

const transitionMap: Record<PublishJobStatus, readonly PublishJobStatus[]> = {
  draft: ["validated", "awaiting_approval", "failed", "cancelled"],
  validated: ["queued", "awaiting_approval", "failed", "cancelled"],
  awaiting_approval: ["queued", "published", "cancelled"],
  queued: ["running", "published", "partial_failure", "cancelled", "failed"],
  running: ["queued", "published", "partial_failure", "failed", "cancelled"],
  published: [],
  partial_failure: [],
  failed: [],
  cancelled: []
};

export function canTransitionJob(current: PublishJobStatus, next: PublishJobStatus): boolean {
  return transitionMap[current].includes(next);
}

function nowIso(): string {
  return new Date().toISOString();
}

function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function draftStatusFromJobStatus(status: PublishJobStatus): DraftStatus {
  switch (status) {
    case "published":
      return "published";
    case "failed":
    case "partial_failure":
      return "failed";
    case "queued":
    case "running":
    case "awaiting_approval":
      return "scheduled";
    case "validated":
      return "validated";
    case "draft":
    case "cancelled":
      return "draft";
  }
}

export interface PublishNowResult {
  job: PublishJobRecord;
  nextAction?: "approve_publish_job";
  receipt?: PublishReceipt;
  validation: PublishValidationResult;
}

export interface RunDueJobsResult {
  failedJobs: Array<{ error: string; jobId: string }>;
  processedJobIds: string[];
  receipts: PublishReceipt[];
  scannedJobCount: number;
}

export interface StoredDraftPublishExecution {
  auditId?: string;
  results: PublishResult[];
  status: PublishJobStatus;
}

export interface StoredDraftPublishExecutor {
  publishDraft(draft: DraftRecord, job: PublishJobRecord): Promise<StoredDraftPublishExecution>;
  reconcileReceipt?(
    draft: DraftRecord,
    job: PublishJobRecord,
    receipt: PublishReceipt
  ): Promise<StoredDraftPublishExecution | undefined>;
  validateDraft?(draft: DraftRecord): Promise<string[]>;
}

export interface PublishingService {
  approveJob(jobId: string): Promise<PublishReceipt>;
  cancelJob(jobId: string): PublishJobRecord;
  createDraft(payload: unknown): DraftRecord;
  getDraft(draftId: string): DraftRecord;
  getJob(jobId: string): PublishJobRecord;
  getReceipt(jobId: string): Promise<PublishReceipt>;
  listPublishJobs(options?: Partial<ListPublishJobsInput>): Promise<PublishJobOverview[]>;
  listPlatformCapabilities(): PlatformCapability[];
  publishNow(draftId: string): Promise<PublishNowResult>;
  retryJob(jobId: string): Promise<PublishNowResult>;
  runDueJobs(limit?: number): Promise<RunDueJobsResult>;
  runQueuedJob(jobId: string, options?: { force?: boolean }): Promise<PublishReceipt>;
  schedulePublish(draftId: string): Promise<PublishNowResult>;
  validateDraftTargets(draftId: string): Promise<PublishValidationResult>;
}

function normalizeScheduledFor(value: string, fieldName: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) {
    throw new Error(`${fieldName} must be a valid datetime string`);
  }
  return parsed.toISOString();
}

function resolveSharedScheduledFor(draft: DraftRecord): string | undefined {
  const scheduledTargets = draft.targets.filter((target) => target.scheduledFor);
  if (scheduledTargets.length === 0) {
    return undefined;
  }

  if (scheduledTargets.length !== draft.targets.length) {
    throw new Error("scheduled publish currently requires every target to define the same scheduledFor timestamp");
  }

  const normalizedTimes = scheduledTargets.map((target, index) =>
    normalizeScheduledFor(target.scheduledFor!, `targets[${index}].scheduledFor`)
  );
  const distinctTimes = [...new Set(normalizedTimes)];
  if (distinctTimes.length !== 1) {
    throw new Error("scheduled publish currently requires all targets to share the same scheduledFor timestamp");
  }

  return distinctTimes[0];
}

export function isJobRunnable(job: PublishJobRecord): boolean {
  return job.status === "queued" && job.attemptCount === 0;
}

export function isJobCancellable(job: PublishJobRecord): boolean {
  return ["draft", "validated", "awaiting_approval", "queued"].includes(job.status);
}

export function isJobDue(job: PublishJobRecord, referenceTime = nowIso()): boolean {
  if (!job.scheduledFor) {
    return true;
  }

  return Date.parse(job.scheduledFor) <= Date.parse(referenceTime);
}

function summarizeReceipt(receipt: PublishReceipt) {
  const summary = {
    auditId: receipt.auditId,
    failedCount: 0,
    primaryUrl: undefined as string | undefined,
    publishedCount: 0,
    queuedCount: 0,
    skippedCount: 0,
    status: receipt.status
  };

  for (const result of receipt.results) {
    if (!summary.primaryUrl && result.url) {
      summary.primaryUrl = result.url;
    }

    switch (result.status) {
      case "published":
        summary.publishedCount += 1;
        break;
      case "queued":
        summary.queuedCount += 1;
        break;
      case "skipped":
        summary.skippedCount += 1;
        break;
      case "failed":
        summary.failedCount += 1;
        break;
    }
  }

  return summary;
}

function buildTextPreview(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= 140) {
    return normalized;
  }

  return `${normalized.slice(0, 137)}...`;
}

export abstract class BasePublishingService implements PublishingService {
  constructor(private readonly publishExecutor?: StoredDraftPublishExecutor) {}

  listPlatformCapabilities(): PlatformCapability[] {
    return getPlatformCapabilities();
  }

  createDraft(payload: unknown): DraftRecord {
    const input = parseDraftInput(payload);
    const timestamp = nowIso();
    const draft: DraftRecord = {
      ...input,
      createdAt: timestamp,
      id: createId("draft"),
      status: "draft",
      updatedAt: timestamp
    };

    this.writeDraft(draft);
    return draft;
  }

  getDraft(draftId: string): DraftRecord {
    const draft = this.readDraft(draftId);
    if (!draft) {
      throw new Error(`draft not found: ${draftId}`);
    }

    return draft;
  }

  cancelJob(jobId: string): PublishJobRecord {
    const job = this.getJob(jobId);
    if (!isJobCancellable(job)) {
      throw new Error(`job is not eligible for cancellation: ${jobId}`);
    }

    if (!canTransitionJob(job.status, "cancelled")) {
      throw new Error(`job cannot transition from ${job.status} to cancelled`);
    }

    job.status = "cancelled";
    job.completedAt ??= nowIso();
    job.updatedAt = job.completedAt;
    job.lastError = undefined;
    this.writeJob(job);

    const draft = this.getDraft(job.draftId);
    draft.status = draftStatusFromJobStatus(job.status);
    draft.updatedAt = job.updatedAt;
    this.writeDraft(draft);

    return job;
  }

  async listPublishJobs(options: Partial<ListPublishJobsInput> = {}): Promise<PublishJobOverview[]> {
    const limit = options.limit ?? 20;
    const jobs = this.listRecentJobs(limit, options.status);

    return jobs.map((job) => {
      const draft = this.readDraft(job.draftId);
      const receipt = this.readReceipt(job.id);
      const canCancel = isJobCancellable(job);
      const canRetry =
        job.status === "failed" &&
        Boolean(receipt) &&
        receipt!.results.length > 0 &&
        receipt!.results.every((result) => result.status === "failed");
      const nextAction =
        job.status === "awaiting_approval"
          ? "approve_publish_job"
          : job.status === "queued" && isJobDue(job)
            ? "run_publish_job"
            : canRetry
              ? "retry_publish_job"
              : receipt
                ? "inspect_receipt"
                : undefined;

      return {
        canCancel,
        canRetry,
        draft: {
          approvalPolicy: draft?.approvalPolicy ?? "manual",
          mediaKinds: draft ? [...new Set(draft.media.map((item) => item.kind))] : [],
          targetAccounts: draft
            ? [...new Set(draft.targets.map((target) => target.accountId ?? "main"))]
            : [],
          targetModes: draft ? [...new Set(draft.targets.map((target) => target.mode))] : [],
          targetPlatforms: draft ? [...new Set(draft.targets.map((target) => target.platform))] : [],
          textPreview: draft ? buildTextPreview(draft.text) : "",
          title: draft?.title
        },
        isDue: isJobDue(job),
        job,
        nextAction,
        receipt: receipt ? summarizeReceipt(receipt) : undefined
      };
    });
  }

  async validateDraftTargets(draftId: string): Promise<PublishValidationResult> {
    const draft = this.getDraft(draftId);
    const capabilities = this.listPlatformCapabilities();
    const capabilityMatches = capabilities.filter((capability) =>
      draft.targets.some((target) => target.platform === capability.platform)
    );

    const errors = draft.targets.flatMap((target) => {
      const capability = capabilities.find((candidate) => candidate.platform === target.platform);
      if (!capability) {
        return [`unsupported platform: ${target.platform}`];
      }

      if (!capability.supportedModes.includes(target.mode)) {
        return [`${target.platform} does not support mode ${target.mode}`];
      }

      const videoItems = draft.media.filter((item) => item.kind === "video");
      if (target.mode === "video" && videoItems.length === 0) {
        return [`${target.platform} requires at least one video media item`];
      }

      const imageItems = draft.media.filter((item) => item.kind === "image");
      if (target.mode === "text_image" && imageItems.length === 0) {
        return [`${target.platform} requires at least one image media item for text_image mode`];
      }

      return [];
    });

    const connectorErrors = this.publishExecutor?.validateDraft
      ? await this.publishExecutor.validateDraft(draft)
      : [];
    const combinedErrors = [...new Set([...errors, ...connectorErrors])];

    const validation: PublishValidationResult = {
      capabilityMatches,
      draftId,
      errors: combinedErrors,
      ok: combinedErrors.length === 0
    };

    draft.status = validation.ok ? "validated" : "failed";
    draft.updatedAt = nowIso();
    this.writeDraft(draft);

    return validation;
  }

  async publishNow(draftId: string): Promise<PublishNowResult> {
    return this.createPublishJob(draftId, {
      executeImmediately: true,
      respectSchedule: false
    });
  }

  async schedulePublish(draftId: string): Promise<PublishNowResult> {
    return this.createPublishJob(draftId, {
      executeImmediately: false,
      respectSchedule: true
    });
  }

  async approveJob(jobId: string): Promise<PublishReceipt> {
    const job = this.getJob(jobId);
    if (!job.requiresApproval) {
      throw new Error(`job does not require approval: ${jobId}`);
    }

    if (!canTransitionJob(job.status, "queued")) {
      throw new Error(`job cannot transition from ${job.status} to queued`);
    }

    job.status = "queued";
    job.updatedAt = nowIso();
    this.writeJob(job);

    const draft = this.getDraft(job.draftId);
    draft.status = draftStatusFromJobStatus(job.status);
    draft.updatedAt = job.updatedAt;
    this.writeDraft(draft);

    return this.runQueuedJob(job.id, { force: true });
  }

  async retryJob(jobId: string): Promise<PublishNowResult> {
    const failedJob = this.getJob(jobId);
    if (failedJob.status !== "failed") {
      throw new Error(`job is not eligible for retry: ${jobId}`);
    }

    const receipt = this.readReceipt(jobId);
    if (!receipt || receipt.results.length === 0 || !receipt.results.every((result) => result.status === "failed")) {
      throw new Error("automatic retry is only allowed for failed jobs with a normalized all-failed receipt");
    }

    return this.createPublishJob(failedJob.draftId, {
      executeImmediately: false,
      respectSchedule: Boolean(failedJob.scheduledFor),
      retryOfJobId: failedJob.id,
      scheduledForOverride: failedJob.scheduledFor
    });
  }

  getJob(jobId: string): PublishJobRecord {
    const job = this.readJob(jobId);
    if (!job) {
      throw new Error(`job not found: ${jobId}`);
    }

    return job;
  }

  async getReceipt(jobId: string): Promise<PublishReceipt> {
    const receipt = this.readReceipt(jobId);
    if (!receipt) {
      throw new Error(`receipt not found for job: ${jobId}`);
    }

    if (!this.publishExecutor?.reconcileReceipt) {
      return receipt;
    }

    const job = this.getJob(jobId);
    const draft = this.getDraft(job.draftId);
    const execution = await this.publishExecutor.reconcileReceipt(draft, job, receipt);
    if (!execution) {
      return receipt;
    }

    const nextStatus = execution.status;
    if (nextStatus !== job.status && !canTransitionJob(job.status, nextStatus)) {
      throw new Error(`job cannot transition from ${job.status} to ${nextStatus}`);
    }

    const nextReceipt: PublishReceipt = {
      auditId: execution.auditId ?? receipt.auditId,
      jobId: receipt.jobId,
      results: execution.results,
      status: nextStatus
    };

    job.status = nextStatus;
    job.updatedAt = nowIso();
    this.writeJob(job);
    this.writeReceipt(nextReceipt);

    draft.status = draftStatusFromJobStatus(job.status);
    draft.updatedAt = job.updatedAt;
    this.writeDraft(draft);

    return nextReceipt;
  }

  async runQueuedJob(jobId: string, options: { force?: boolean } = {}): Promise<PublishReceipt> {
    const job = this.getJob(jobId);
    if (!isJobRunnable(job)) {
      throw new Error(`job is not runnable: ${jobId}`);
    }

    const referenceTime = nowIso();
    if (!options.force && !isJobDue(job, referenceTime)) {
      throw new Error(`job is scheduled for later execution: ${job.scheduledFor}`);
    }

    if (!canTransitionJob(job.status, "running")) {
      throw new Error(`job cannot transition from ${job.status} to running`);
    }

    const draft = this.getDraft(job.draftId);
    job.status = "running";
    job.attemptCount += 1;
    job.lastAttemptAt = referenceTime;
    job.lastError = undefined;
    job.startedAt ??= referenceTime;
    job.updatedAt = referenceTime;
    this.writeJob(job);

    draft.status = draftStatusFromJobStatus(job.status);
    draft.updatedAt = referenceTime;
    this.writeDraft(draft);

    return this.executeRunningJob(job, draft);
  }

  async runDueJobs(limit = 10): Promise<RunDueJobsResult> {
    const referenceTime = nowIso();
    const dueJobs = this.listRunnableJobs(referenceTime, limit);
    const receipts: PublishReceipt[] = [];
    const failedJobs: Array<{ error: string; jobId: string }> = [];
    const processedJobIds: string[] = [];

    for (const job of dueJobs) {
      try {
        const receipt = await this.runQueuedJob(job.id);
        receipts.push(receipt);
        processedJobIds.push(job.id);
      } catch (error) {
        failedJobs.push({
          error: error instanceof Error ? error.message : String(error),
          jobId: job.id
        });
      }
    }

    return {
      failedJobs,
      processedJobIds,
      receipts,
      scannedJobCount: dueJobs.length
    };
  }

  protected createSimulatedExecution(job: PublishJobRecord): StoredDraftPublishExecution {
    const draft = this.getDraft(job.draftId);
    const results: PublishResult[] = draft.targets.map((target) => ({
      externalId: createId(target.platform),
      platform: target.platform,
      status: "published",
      url: `https://example.invalid/${target.platform}/${job.id}`
    }));

    return {
      auditId: createId("audit"),
      results,
      status: "published"
    };
  }

  private async createPublishJob(
    draftId: string,
    options: {
      executeImmediately: boolean;
      respectSchedule: boolean;
      retryOfJobId?: string;
      scheduledForOverride?: string;
    }
  ): Promise<PublishNowResult> {
    const validation = await this.validateDraftTargets(draftId);
    const draft = this.getDraft(draftId);
    const timestamp = nowIso();
    const requiresApproval = draft.approvalPolicy === "manual";
    const scheduledFor = options.respectSchedule
      ? options.scheduledForOverride ?? resolveSharedScheduledFor(draft)
      : undefined;

    const job: PublishJobRecord = {
      attemptCount: 0,
      createdAt: timestamp,
      draftId,
      id: createId("job"),
      idempotencyKey: createId("publish"),
      requiresApproval,
      retryOfJobId: options.retryOfJobId,
      scheduledFor,
      status: validation.ok ? (requiresApproval ? "awaiting_approval" : "queued") : "failed",
      targetCount: draft.targets.length,
      updatedAt: timestamp
    };

    this.writeJob(job);

    if (!validation.ok) {
      draft.status = "failed";
      draft.updatedAt = timestamp;
      this.writeDraft(draft);
      return { job, validation };
    }

    draft.status = draftStatusFromJobStatus(job.status);
    draft.updatedAt = timestamp;
    this.writeDraft(draft);

    if (requiresApproval) {
      return {
        job,
        nextAction: "approve_publish_job",
        validation
      };
    }

    if (!options.executeImmediately) {
      return { job, validation };
    }

    const receipt = await this.runQueuedJob(job.id, { force: true });
    return {
      job: this.getJob(job.id),
      receipt,
      validation
    };
  }

  private async executeRunningJob(job: PublishJobRecord, draft: DraftRecord): Promise<PublishReceipt> {
    try {
      const execution = this.publishExecutor
        ? await this.publishExecutor.publishDraft(draft, job)
        : this.createSimulatedExecution(job);
      const nextStatus = execution.status;

      if (nextStatus !== job.status && !canTransitionJob(job.status, nextStatus)) {
        throw new Error(`job cannot transition from ${job.status} to ${nextStatus}`);
      }

      const receipt: PublishReceipt = {
        auditId: execution.auditId ?? createId("audit"),
        jobId: job.id,
        results: execution.results,
        status: nextStatus
      };

      job.status = nextStatus;
      job.completedAt = nowIso();
      job.lastError = undefined;
      job.updatedAt = job.completedAt;
      this.writeJob(job);
      this.writeReceipt(receipt);

      draft.status = draftStatusFromJobStatus(job.status);
      draft.updatedAt = job.updatedAt;
      this.writeDraft(draft);

      return receipt;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (job.status !== "failed" && canTransitionJob(job.status, "failed")) {
        job.status = "failed";
        job.completedAt = nowIso();
        job.lastError = message;
        job.updatedAt = job.completedAt;
        this.writeJob(job);

        draft.status = "failed";
        draft.updatedAt = job.updatedAt;
        this.writeDraft(draft);
      }

      throw error;
    }
  }

  protected abstract readDraft(draftId: string): DraftRecord | undefined;

  protected abstract readJob(jobId: string): PublishJobRecord | undefined;

  protected abstract readReceipt(jobId: string): PublishReceipt | undefined;

  protected abstract listRecentJobs(limit: number, status?: PublishJobStatus): PublishJobRecord[];

  protected abstract listRunnableJobs(referenceTime: string, limit: number): PublishJobRecord[];

  protected abstract writeDraft(draft: DraftRecord): void;

  protected abstract writeJob(job: PublishJobRecord): void;

  protected abstract writeReceipt(receipt: PublishReceipt): void;
}
