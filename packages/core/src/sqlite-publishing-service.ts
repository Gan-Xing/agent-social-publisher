import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  DraftRecord,
  PublishJobRecord,
  PublishReceipt
} from "../../schemas/src/index.js";
import { resolveRuntimePaths } from "./runtime-paths.js";
import { BasePublishingService, type PublishingService } from "./publishing-service.js";

type DraftRow = {
  approval_policy: DraftRecord["approvalPolicy"];
  created_at: string;
  id: string;
  media_json: string;
  operator_note: string | null;
  status: DraftRecord["status"];
  tags_json: string;
  targets_json: string;
  text: string;
  title: string | null;
  updated_at: string;
};

type JobRow = {
  created_at: string;
  draft_id: string;
  id: string;
  idempotency_key: string;
  requires_approval: number;
  status: PublishJobRecord["status"];
  target_count: number;
  updated_at: string;
};

type ReceiptRow = {
  audit_id: string;
  job_id: string;
  results_json: string;
  status: PublishReceipt["status"];
};

export interface SqlitePublishingServiceOptions {
  cwd?: string;
  databasePath?: string;
}

function resolvePublishingDatabasePath(cwd: string, databasePath?: string): string {
  if (databasePath) {
    return path.resolve(databasePath);
  }

  const runtimePaths = resolveRuntimePaths(cwd);
  return runtimePaths.databasePath;
}

function parseJsonField<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`failed to parse persisted JSON field: ${fieldName}`);
  }
}

export class SqlitePublishingService extends BasePublishingService implements PublishingService {
  private readonly db: DatabaseSync;

  readonly databasePath: string;

  constructor(options: SqlitePublishingServiceOptions = {}) {
    super();

    const cwd = options.cwd ?? process.cwd();
    this.databasePath = resolvePublishingDatabasePath(cwd, options.databasePath);
    mkdirSync(path.dirname(this.databasePath), { recursive: true });

    this.db = new DatabaseSync(this.databasePath);
    this.initialize();
  }

  protected readDraft(draftId: string): DraftRecord | undefined {
    const row = this.db.prepare("SELECT * FROM drafts WHERE id = ?").get(draftId) as DraftRow | undefined;
    if (!row) {
      return undefined;
    }

    return {
      approvalPolicy: row.approval_policy,
      createdAt: row.created_at,
      id: row.id,
      media: parseJsonField(row.media_json, "drafts.media_json"),
      operatorNote: row.operator_note ?? undefined,
      status: row.status,
      tags: parseJsonField(row.tags_json, "drafts.tags_json"),
      targets: parseJsonField(row.targets_json, "drafts.targets_json"),
      text: row.text,
      title: row.title ?? undefined,
      updatedAt: row.updated_at
    };
  }

  protected readJob(jobId: string): PublishJobRecord | undefined {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(jobId) as JobRow | undefined;
    if (!row) {
      return undefined;
    }

    return {
      createdAt: row.created_at,
      draftId: row.draft_id,
      id: row.id,
      idempotencyKey: row.idempotency_key,
      requiresApproval: row.requires_approval === 1,
      status: row.status,
      targetCount: row.target_count,
      updatedAt: row.updated_at
    };
  }

  protected readReceipt(jobId: string): PublishReceipt | undefined {
    const row = this.db.prepare("SELECT * FROM receipts WHERE job_id = ?").get(jobId) as ReceiptRow | undefined;
    if (!row) {
      return undefined;
    }

    return {
      auditId: row.audit_id,
      jobId: row.job_id,
      results: parseJsonField(row.results_json, "receipts.results_json"),
      status: row.status
    };
  }

  protected writeDraft(draft: DraftRecord): void {
    this.db
      .prepare(
        `
          INSERT INTO drafts (
            id, created_at, updated_at, status, approval_policy, operator_note,
            tags_json, targets_json, text, title, media_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            status = excluded.status,
            approval_policy = excluded.approval_policy,
            operator_note = excluded.operator_note,
            tags_json = excluded.tags_json,
            targets_json = excluded.targets_json,
            text = excluded.text,
            title = excluded.title,
            media_json = excluded.media_json
        `
      )
      .run(
        draft.id,
        draft.createdAt,
        draft.updatedAt,
        draft.status,
        draft.approvalPolicy,
        draft.operatorNote ?? null,
        JSON.stringify(draft.tags),
        JSON.stringify(draft.targets),
        draft.text,
        draft.title ?? null,
        JSON.stringify(draft.media)
      );
  }

  protected writeJob(job: PublishJobRecord): void {
    this.db
      .prepare(
        `
          INSERT INTO jobs (
            id, draft_id, created_at, updated_at, idempotency_key,
            requires_approval, status, target_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            draft_id = excluded.draft_id,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            idempotency_key = excluded.idempotency_key,
            requires_approval = excluded.requires_approval,
            status = excluded.status,
            target_count = excluded.target_count
        `
      )
      .run(
        job.id,
        job.draftId,
        job.createdAt,
        job.updatedAt,
        job.idempotencyKey,
        job.requiresApproval ? 1 : 0,
        job.status,
        job.targetCount
      );
  }

  protected writeReceipt(receipt: PublishReceipt): void {
    this.db
      .prepare(
        `
          INSERT INTO receipts (job_id, audit_id, status, results_json)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(job_id) DO UPDATE SET
            audit_id = excluded.audit_id,
            status = excluded.status,
            results_json = excluded.results_json
        `
      )
      .run(receipt.jobId, receipt.auditId, receipt.status, JSON.stringify(receipt.results));
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        status TEXT NOT NULL,
        approval_policy TEXT NOT NULL,
        operator_note TEXT,
        tags_json TEXT NOT NULL,
        targets_json TEXT NOT NULL,
        text TEXT NOT NULL,
        title TEXT,
        media_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        requires_approval INTEGER NOT NULL,
        status TEXT NOT NULL,
        target_count INTEGER NOT NULL,
        FOREIGN KEY(draft_id) REFERENCES drafts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS receipts (
        job_id TEXT PRIMARY KEY,
        audit_id TEXT NOT NULL,
        status TEXT NOT NULL,
        results_json TEXT NOT NULL,
        FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_jobs_draft_id ON jobs(draft_id);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    `);
  }
}
