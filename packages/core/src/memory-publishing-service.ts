import type { DraftRecord, PublishJobRecord, PublishReceipt } from "../../schemas/src/index.js";
import { BasePublishingService, type StoredDraftPublishExecutor } from "./publishing-service.js";

export class InMemoryPublishingService extends BasePublishingService {
  private readonly drafts = new Map<string, DraftRecord>();

  private readonly jobs = new Map<string, PublishJobRecord>();

  private readonly receipts = new Map<string, PublishReceipt>();

  constructor(publishExecutor?: StoredDraftPublishExecutor) {
    super(publishExecutor);
  }

  protected readDraft(draftId: string): DraftRecord | undefined {
    return this.drafts.get(draftId);
  }

  protected readJob(jobId: string): PublishJobRecord | undefined {
    return this.jobs.get(jobId);
  }

  protected readReceipt(jobId: string): PublishReceipt | undefined {
    return this.receipts.get(jobId);
  }

  protected listRecentJobs(limit: number, status?: PublishJobRecord["status"]): PublishJobRecord[] {
    return [...this.jobs.values()]
      .filter((job) => (status ? job.status === status : true))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, limit);
  }

  protected listRunnableJobs(referenceTime: string, limit: number): PublishJobRecord[] {
    const cutoff = Date.parse(referenceTime);
    return [...this.jobs.values()]
      .filter((job) => job.status === "queued" && job.attemptCount === 0)
      .filter((job) => !job.scheduledFor || Date.parse(job.scheduledFor) <= cutoff)
      .sort((left, right) => {
        const leftTime = left.scheduledFor ?? left.createdAt;
        const rightTime = right.scheduledFor ?? right.createdAt;
        return leftTime.localeCompare(rightTime);
      })
      .slice(0, limit);
  }

  protected writeDraft(draft: DraftRecord): void {
    this.drafts.set(draft.id, draft);
  }

  protected writeJob(job: PublishJobRecord): void {
    this.jobs.set(job.id, job);
  }

  protected writeReceipt(receipt: PublishReceipt): void {
    this.receipts.set(receipt.jobId, receipt);
  }
}
