import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { SqlitePublishingService } from "./sqlite-publishing-service.js";

function createDraftPayload() {
  return {
    approvalPolicy: "manual",
    media: [
      {
        kind: "image",
        localPath: "/tmp/demo.png"
      }
    ],
    tags: ["mvp"],
    targets: [
      {
        accountId: "main",
        mode: "text_image",
        platform: "x"
      }
    ],
    text: "Persistent publish test",
    title: "Agent Social Publisher"
  };
}

test("SqlitePublishingService persists drafts jobs and receipts across service instances", () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-sqlite-"));
  const databasePath = path.join(root, "publishing.sqlite");

  try {
    const firstService = new SqlitePublishingService({ databasePath });
    const draft = firstService.createDraft(createDraftPayload());
    const publishResult = firstService.publishNow(draft.id);
    assert.equal(publishResult.job.status, "awaiting_approval");

    const receipt = firstService.approveJob(publishResult.job.id);
    assert.equal(receipt.status, "published");

    const secondService = new SqlitePublishingService({ databasePath });
    const persistedDraft = secondService.getDraft(draft.id);
    const persistedJob = secondService.getJob(publishResult.job.id);
    const persistedReceipt = secondService.getReceipt(publishResult.job.id);

    assert.equal(persistedDraft.status, "published");
    assert.equal(persistedJob.status, "published");
    assert.equal(persistedReceipt.jobId, publishResult.job.id);
    assert.equal(persistedReceipt.results.length, 1);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
