import { randomUUID } from "node:crypto";

import {
  type DraftRecord,
  type DraftStatus,
  type PlatformCapability,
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
  queued: ["running", "cancelled", "failed"],
  running: ["published", "partial_failure", "failed", "cancelled"],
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

export interface PublishingService {
  approveJob(jobId: string): PublishReceipt;
  createDraft(payload: unknown): DraftRecord;
  getDraft(draftId: string): DraftRecord;
  getJob(jobId: string): PublishJobRecord;
  getReceipt(jobId: string): PublishReceipt;
  listPlatformCapabilities(): PlatformCapability[];
  publishNow(draftId: string): PublishNowResult;
  validateDraftTargets(draftId: string): PublishValidationResult;
}

export abstract class BasePublishingService implements PublishingService {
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

  validateDraftTargets(draftId: string): PublishValidationResult {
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

    const validation: PublishValidationResult = {
      capabilityMatches,
      draftId,
      errors,
      ok: errors.length === 0
    };

    draft.status = validation.ok ? "validated" : "failed";
    draft.updatedAt = nowIso();
    this.writeDraft(draft);

    return validation;
  }

  publishNow(draftId: string): PublishNowResult {
    const validation = this.validateDraftTargets(draftId);
    const draft = this.getDraft(draftId);
    const timestamp = nowIso();
    const requiresApproval = draft.approvalPolicy === "manual";

    const job: PublishJobRecord = {
      createdAt: timestamp,
      draftId,
      id: createId("job"),
      idempotencyKey: createId("publish"),
      requiresApproval,
      status: validation.ok ? (requiresApproval ? "awaiting_approval" : "published") : "failed",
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

    const receipt = this.createReceiptForJob(job);
    return {
      job,
      receipt,
      validation
    };
  }

  approveJob(jobId: string): PublishReceipt {
    const job = this.getJob(jobId);
    if (!job.requiresApproval) {
      throw new Error(`job does not require approval: ${jobId}`);
    }

    if (!canTransitionJob(job.status, "published")) {
      throw new Error(`job cannot transition from ${job.status} to published`);
    }

    job.status = "published";
    job.updatedAt = nowIso();
    this.writeJob(job);

    const draft = this.getDraft(job.draftId);
    draft.status = "published";
    draft.updatedAt = job.updatedAt;
    this.writeDraft(draft);

    return this.createReceiptForJob(job);
  }

  getJob(jobId: string): PublishJobRecord {
    const job = this.readJob(jobId);
    if (!job) {
      throw new Error(`job not found: ${jobId}`);
    }

    return job;
  }

  getReceipt(jobId: string): PublishReceipt {
    const receipt = this.readReceipt(jobId);
    if (!receipt) {
      throw new Error(`receipt not found for job: ${jobId}`);
    }

    return receipt;
  }

  protected createReceiptForJob(job: PublishJobRecord): PublishReceipt {
    const draft = this.getDraft(job.draftId);
    const results: PublishResult[] = draft.targets.map((target) => ({
      externalId: createId(target.platform),
      platform: target.platform,
      status: "published",
      url: `https://example.invalid/${target.platform}/${job.id}`
    }));

    const receipt: PublishReceipt = {
      auditId: createId("audit"),
      jobId: job.id,
      results,
      status: job.status
    };

    this.writeReceipt(receipt);
    return receipt;
  }

  protected abstract readDraft(draftId: string): DraftRecord | undefined;

  protected abstract readJob(jobId: string): PublishJobRecord | undefined;

  protected abstract readReceipt(jobId: string): PublishReceipt | undefined;

  protected abstract writeDraft(draft: DraftRecord): void;

  protected abstract writeJob(job: PublishJobRecord): void;

  protected abstract writeReceipt(receipt: PublishReceipt): void;
}
