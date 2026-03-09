import type { DraftRecord, PublishJobRecord, PublishReceipt } from "../../schemas/src/index.js";
import { BasePublishingService } from "./publishing-service.js";

export class InMemoryPublishingService extends BasePublishingService {
  private readonly drafts = new Map<string, DraftRecord>();

  private readonly jobs = new Map<string, PublishJobRecord>();

  private readonly receipts = new Map<string, PublishReceipt>();

  protected readDraft(draftId: string): DraftRecord | undefined {
    return this.drafts.get(draftId);
  }

  protected readJob(jobId: string): PublishJobRecord | undefined {
    return this.jobs.get(jobId);
  }

  protected readReceipt(jobId: string): PublishReceipt | undefined {
    return this.receipts.get(jobId);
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
