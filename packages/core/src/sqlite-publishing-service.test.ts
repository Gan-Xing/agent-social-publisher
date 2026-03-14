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
    platformOptions: {
      bilibili: {
        copyright: 2,
        dynamic: "自动发布进展同步",
        nativeScheduledFor: "2026-03-15T15:00:00.000Z",
        source: "https://github.com/openai",
        subtitleLan: "zh-CN",
        subtitleOpen: true,
        tid: 171
      }
    },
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

test("SqlitePublishingService persists drafts jobs and receipts across service instances", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-sqlite-"));
  const databasePath = path.join(root, "publishing.sqlite");

  try {
    const firstService = new SqlitePublishingService({ databasePath });
    const draft = firstService.createDraft(createDraftPayload());
    const publishResult = await firstService.publishNow(draft.id);
    assert.equal(publishResult.job.status, "awaiting_approval");

    const receipt = await firstService.approveJob(publishResult.job.id);
    assert.equal(receipt.status, "published");

    const secondService = new SqlitePublishingService({ databasePath });
    const persistedDraft = secondService.getDraft(draft.id);
    const persistedJob = secondService.getJob(publishResult.job.id);
    const persistedReceipt = await secondService.getReceipt(publishResult.job.id);

    assert.equal(persistedDraft.status, "published");
    assert.deepEqual(persistedDraft.platformOptions, createDraftPayload().platformOptions);
    assert.equal(persistedJob.status, "published");
    assert.equal(persistedReceipt.jobId, publishResult.job.id);
    assert.equal(persistedReceipt.results.length, 1);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("SqlitePublishingService persists queued worker metadata and runs due jobs across instances", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-sqlite-"));
  const databasePath = path.join(root, "publishing.sqlite");

  try {
    const firstService = new SqlitePublishingService({ databasePath });
    const draft = firstService.createDraft({
      ...createDraftPayload(),
      approvalPolicy: "auto",
      targets: [
        {
          accountId: "main",
          mode: "text_image",
          platform: "x",
          scheduledFor: new Date(Date.now() - 60_000).toISOString()
        }
      ]
    });

    const scheduled = await firstService.schedulePublish(draft.id);
    assert.equal(scheduled.job.status, "queued");
    assert.equal(scheduled.job.attemptCount, 0);

    const secondService = new SqlitePublishingService({ databasePath });
    const workerRun = await secondService.runDueJobs();
    const persistedJob = secondService.getJob(scheduled.job.id);
    const persistedReceipt = await secondService.getReceipt(scheduled.job.id);

    assert.equal(workerRun.processedJobIds[0], scheduled.job.id);
    assert.equal(persistedJob.status, "published");
    assert.equal(persistedJob.attemptCount, 1);
    assert.equal(persistedReceipt.status, "published");
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
