import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import type { IdeaEntryInput, IdeaEntryRecord, IdeaEntrySource } from "../../schemas/src/index.js";
import { resolveRuntimePaths } from "./runtime-paths.js";

type IdeaEntryRow = {
  created_at: string;
  id: string;
  linked_media_asset_ids_json: string;
  source: IdeaEntrySource;
  source_date: string;
  tags_json: string;
  text: string;
  title: string | null;
  updated_at: string;
};

export interface ListIdeaEntriesInput {
  date?: string;
  limit?: number;
  source?: IdeaEntrySource;
}

export interface IdeaEntryServiceOptions {
  cwd?: string;
  databasePath?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseJsonField<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`failed to parse persisted JSON field: ${fieldName}`);
  }
}

function toRecord(row: IdeaEntryRow): IdeaEntryRecord {
  return {
    createdAt: row.created_at,
    id: row.id,
    linkedMediaAssetIds: parseJsonField(row.linked_media_asset_ids_json, "idea_entries.linked_media_asset_ids_json"),
    source: row.source,
    sourceDate: row.source_date,
    tags: parseJsonField(row.tags_json, "idea_entries.tags_json"),
    text: row.text,
    title: row.title ?? undefined,
    updatedAt: row.updated_at
  };
}

function buildDateWindow(date: string): { end: string; start: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("date must use YYYY-MM-DD format");
  }

  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("date must be a valid UTC date");
  }

  return {
    end: date,
    start: date
  };
}

export class IdeaEntryService {
  private readonly db: DatabaseSync;

  readonly databasePath: string;

  constructor(options: IdeaEntryServiceOptions = {}) {
    const cwd = options.cwd ?? process.cwd();
    const runtimePaths = resolveRuntimePaths(cwd);
    this.databasePath = options.databasePath
      ? path.resolve(options.databasePath)
      : runtimePaths.databasePath;
    mkdirSync(path.dirname(this.databasePath), { recursive: true });
    this.db = new DatabaseSync(this.databasePath);
    this.initialize();
  }

  createIdea(input: IdeaEntryInput): IdeaEntryRecord {
    this.ensureMediaAssetsExist(input.linkedMediaAssetIds);
    const timestamp = nowIso();
    const record: IdeaEntryRecord = {
      createdAt: timestamp,
      id: `idea_${randomUUID()}`,
      linkedMediaAssetIds: [...input.linkedMediaAssetIds],
      source: input.source,
      sourceDate: input.sourceDate,
      tags: [...input.tags],
      text: input.text,
      title: input.title,
      updatedAt: timestamp
    };

    this.db
      .prepare(
        `
          INSERT INTO idea_entries (
            id, source_date, source, title, text, tags_json, linked_media_asset_ids_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
      )
      .run(
        record.id,
        record.sourceDate,
        record.source,
        record.title ?? null,
        record.text,
        JSON.stringify(record.tags),
        JSON.stringify(record.linkedMediaAssetIds),
        record.createdAt,
        record.updatedAt
      );

    return record;
  }

  getIdea(ideaId: string): IdeaEntryRecord {
    const row = this.db.prepare("SELECT * FROM idea_entries WHERE id = ?").get(ideaId) as IdeaEntryRow | undefined;
    if (!row) {
      throw new Error(`idea entry not found: ${ideaId}`);
    }

    return toRecord(row);
  }

  listIdeas(input: ListIdeaEntriesInput = {}): IdeaEntryRecord[] {
    const limit = input.limit ?? 50;
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error("limit must be a positive integer");
    }

    if (input.date && input.source) {
      const window = buildDateWindow(input.date);
      const rows = this.db
        .prepare(
          `
            SELECT * FROM idea_entries
            WHERE source_date >= ?
              AND source_date <= ?
              AND source = ?
            ORDER BY source_date DESC, created_at DESC
            LIMIT ?
          `
        )
        .all(window.start, window.end, input.source, limit) as IdeaEntryRow[];
      return rows.map(toRecord);
    }

    if (input.date) {
      const window = buildDateWindow(input.date);
      const rows = this.db
        .prepare(
          `
            SELECT * FROM idea_entries
            WHERE source_date >= ?
              AND source_date <= ?
            ORDER BY source_date DESC, created_at DESC
            LIMIT ?
          `
        )
        .all(window.start, window.end, limit) as IdeaEntryRow[];
      return rows.map(toRecord);
    }

    if (input.source) {
      const rows = this.db
        .prepare("SELECT * FROM idea_entries WHERE source = ? ORDER BY source_date DESC, created_at DESC LIMIT ?")
        .all(input.source, limit) as IdeaEntryRow[];
      return rows.map(toRecord);
    }

    const rows = this.db
      .prepare("SELECT * FROM idea_entries ORDER BY source_date DESC, created_at DESC LIMIT ?")
      .all(limit) as IdeaEntryRow[];
    return rows.map(toRecord);
  }

  private ensureMediaAssetsExist(assetIds: readonly string[]): void {
    if (assetIds.length === 0) {
      return;
    }

    const tableExists = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'media_assets'")
      .get() as { 1: number } | undefined;
    if (!tableExists) {
      throw new Error("linked media assets are not available because media_assets has not been initialized");
    }

    const statement = this.db.prepare("SELECT 1 FROM media_assets WHERE id = ? LIMIT 1");
    for (const assetId of assetIds) {
      const exists = statement.get(assetId) as { 1: number } | undefined;
      if (!exists) {
        throw new Error(`linked media asset not found: ${assetId}`);
      }
    }
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS idea_entries (
        id TEXT PRIMARY KEY,
        source_date TEXT NOT NULL,
        source TEXT NOT NULL,
        title TEXT,
        text TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        linked_media_asset_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_idea_entries_source_date_created_at
        ON idea_entries(source_date DESC, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_idea_entries_source_source_date
        ON idea_entries(source, source_date DESC, created_at DESC);
    `);
  }
}
