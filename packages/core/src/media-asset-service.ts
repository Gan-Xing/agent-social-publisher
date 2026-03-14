import { createHash, randomUUID } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import { mkdirSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { open } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

import type { MediaAssetKind, MediaAssetRecord } from "../../schemas/src/index.js";
import { resolveRuntimePaths } from "./runtime-paths.js";

const execFile = promisify(execFileCallback);

type MediaAssetRow = {
  codec_name: string | null;
  created_at: string;
  duration_sec: number | null;
  height: number | null;
  id: string;
  kind: MediaAssetKind;
  mime_type: string;
  original_filename: string;
  sha256: string;
  size_bytes: number;
  stored_path: string;
  updated_at: string;
  width: number | null;
};

export interface MediaAssetProbeResult {
  codecName?: string;
  durationSec?: number;
  height?: number;
  width?: number;
}

export interface IngestMediaUploadInput {
  filename: string;
  kind?: MediaAssetKind;
  mimeType?: string;
  stream: AsyncIterable<Buffer | Uint8Array | string>;
}

export interface ListMediaAssetsInput {
  date?: string;
  kind?: MediaAssetKind;
  limit?: number;
}

export interface MediaAssetServiceOptions {
  cwd?: string;
  databasePath?: string;
  probeFile?: (filePath: string, kind: MediaAssetKind) => Promise<MediaAssetProbeResult | undefined>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function sanitizeSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "upload";
}

function inferKind(mimeType: string | undefined, filename: string): MediaAssetKind {
  const normalizedMime = (mimeType ?? "").trim().toLowerCase();
  if (normalizedMime.startsWith("video/")) {
    return "video";
  }

  if (normalizedMime.startsWith("image/")) {
    return "image";
  }

  if (normalizedMime.startsWith("audio/")) {
    return "audio";
  }

  const extension = path.extname(filename).toLowerCase();
  if ([".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"].includes(extension)) {
    return "video";
  }

  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension)) {
    return "image";
  }

  if ([".mp3", ".wav", ".m4a", ".aac", ".flac"].includes(extension)) {
    return "audio";
  }

  return "other";
}

function inferMimeType(kind: MediaAssetKind, mimeType: string | undefined, filename: string): string {
  const normalizedMime = mimeType?.trim();
  if (normalizedMime) {
    return normalizedMime;
  }

  const extension = path.extname(filename).toLowerCase();
  switch (extension) {
    case ".mp4":
      return "video/mp4";
    case ".mov":
      return "video/quicktime";
    case ".webm":
      return "video/webm";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    default:
      return kind === "video" ? "video/mp4" : kind === "image" ? "image/png" : "application/octet-stream";
  }
}

function buildDateWindow(date: string): { end: string; start: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("date must use YYYY-MM-DD format");
  }

  const start = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(start.valueOf())) {
    throw new Error("date must be a valid UTC date");
  }

  const end = new Date(start.valueOf() + 24 * 60 * 60 * 1000);
  return {
    end: end.toISOString(),
    start: start.toISOString()
  };
}

function toRecord(row: MediaAssetRow): MediaAssetRecord {
  return {
    codecName: row.codec_name ?? undefined,
    createdAt: row.created_at,
    durationSec: row.duration_sec ?? undefined,
    height: row.height ?? undefined,
    id: row.id,
    kind: row.kind,
    mimeType: row.mime_type,
    originalFilename: row.original_filename,
    sha256: row.sha256,
    sizeBytes: row.size_bytes,
    storedPath: row.stored_path,
    updatedAt: row.updated_at,
    width: row.width ?? undefined
  };
}

async function defaultProbeFile(filePath: string, kind: MediaAssetKind): Promise<MediaAssetProbeResult | undefined> {
  if (!["video", "image", "audio"].includes(kind)) {
    return undefined;
  }

  try {
    const { stdout } = await execFile("ffprobe", [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath
    ]);

    const payload = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_name?: string;
        codec_type?: string;
        duration?: string;
        height?: number;
        width?: number;
      }>;
    };

    const stream =
      payload.streams?.find((candidate) => candidate.codec_type === kind) ??
      payload.streams?.find((candidate) => candidate.codec_type === "video") ??
      payload.streams?.[0];
    const duration =
      stream?.duration !== undefined
        ? Number(stream.duration)
        : payload.format?.duration !== undefined
          ? Number(payload.format.duration)
          : undefined;

    return {
      codecName: stream?.codec_name,
      durationSec: duration !== undefined && Number.isFinite(duration) ? duration : undefined,
      height: stream?.height,
      width: stream?.width
    };
  } catch {
    return undefined;
  }
}

export class MediaAssetService {
  private readonly db: DatabaseSync;

  private readonly mediaRoot: string;

  private readonly probeFile: (filePath: string, kind: MediaAssetKind) => Promise<MediaAssetProbeResult | undefined>;

  readonly databasePath: string;

  constructor(options: MediaAssetServiceOptions = {}) {
    const cwd = options.cwd ?? process.cwd();
    const runtimePaths = resolveRuntimePaths(cwd);
    this.databasePath = options.databasePath
      ? path.resolve(options.databasePath)
      : runtimePaths.databasePath;
    this.mediaRoot = path.join(runtimePaths.root, "media", "originals");
    this.probeFile = options.probeFile ?? defaultProbeFile;
    mkdirSync(path.dirname(this.databasePath), { recursive: true });
    this.db = new DatabaseSync(this.databasePath);
    this.initialize();
  }

  getAsset(assetId: string): MediaAssetRecord {
    const row = this.db.prepare("SELECT * FROM media_assets WHERE id = ?").get(assetId) as MediaAssetRow | undefined;
    if (!row) {
      throw new Error(`media asset not found: ${assetId}`);
    }

    return toRecord(row);
  }

  listAssets(input: ListMediaAssetsInput = {}): MediaAssetRecord[] {
    const limit = input.limit ?? 50;
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error("limit must be a positive integer");
    }

    if (input.date && input.kind) {
      const window = buildDateWindow(input.date);
      const rows = this.db
        .prepare(
          `
            SELECT * FROM media_assets
            WHERE kind = ?
              AND created_at >= ?
              AND created_at < ?
            ORDER BY created_at DESC
            LIMIT ?
          `
        )
        .all(input.kind, window.start, window.end, limit) as MediaAssetRow[];
      return rows.map(toRecord);
    }

    if (input.date) {
      const window = buildDateWindow(input.date);
      const rows = this.db
        .prepare(
          `
            SELECT * FROM media_assets
            WHERE created_at >= ?
              AND created_at < ?
            ORDER BY created_at DESC
            LIMIT ?
          `
        )
        .all(window.start, window.end, limit) as MediaAssetRow[];
      return rows.map(toRecord);
    }

    if (input.kind) {
      const rows = this.db
        .prepare("SELECT * FROM media_assets WHERE kind = ? ORDER BY created_at DESC LIMIT ?")
        .all(input.kind, limit) as MediaAssetRow[];
      return rows.map(toRecord);
    }

    const rows = this.db
      .prepare("SELECT * FROM media_assets ORDER BY created_at DESC LIMIT ?")
      .all(limit) as MediaAssetRow[];
    return rows.map(toRecord);
  }

  async ingestUpload(input: IngestMediaUploadInput): Promise<MediaAssetRecord> {
    const originalFilename = input.filename.trim();
    if (!originalFilename) {
      throw new Error("filename is required");
    }

    const kind = input.kind ?? inferKind(input.mimeType, originalFilename);
    const mimeType = inferMimeType(kind, input.mimeType, originalFilename);
    const now = new Date();
    const datePath = [String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"), String(now.getUTCDate()).padStart(2, "0")];
    const targetDir = path.join(this.mediaRoot, ...datePath);
    await mkdir(targetDir, { recursive: true });

    const extension = path.extname(originalFilename);
    const baseName = path.basename(originalFilename, extension);
    const tempPath = path.join(targetDir, `${nowIso().replace(/[:.]/g, "-")}-${sanitizeSegment(baseName)}-${randomUUID()}.part`);
    const fileHandle = await open(tempPath, "w");
    const hash = createHash("sha256");
    let sizeBytes = 0;

    try {
      for await (const chunk of input.stream) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        sizeBytes += buffer.byteLength;
        hash.update(buffer);
        await fileHandle.write(buffer);
      }
    } catch (error) {
      await fileHandle.close().catch(() => undefined);
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }

    await fileHandle.close();
    if (sizeBytes === 0) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw new Error("uploaded media asset is empty");
    }

    const sha256 = hash.digest("hex");
    const existing = this.db
      .prepare("SELECT * FROM media_assets WHERE sha256 = ? AND size_bytes = ? LIMIT 1")
      .get(sha256, sizeBytes) as MediaAssetRow | undefined;

    if (existing) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      return toRecord(existing);
    }

    const finalPath = path.join(
      targetDir,
      `${nowIso().replace(/[:.]/g, "-")}-${sanitizeSegment(baseName)}-${sha256.slice(0, 12)}${extension || ""}`
    );
    await rename(tempPath, finalPath);
    const probe = await this.probeFile(finalPath, kind);
    const timestamp = now.toISOString();
    const record: MediaAssetRecord = {
      codecName: probe?.codecName,
      createdAt: timestamp,
      durationSec: probe?.durationSec,
      height: probe?.height,
      id: `asset_${randomUUID()}`,
      kind,
      mimeType,
      originalFilename,
      sha256,
      sizeBytes,
      storedPath: finalPath,
      updatedAt: timestamp,
      width: probe?.width
    };

    this.db
      .prepare(
        `
          INSERT INTO media_assets (
            id, kind, original_filename, stored_path, mime_type, size_bytes,
            sha256, duration_sec, width, height, codec_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
      )
      .run(
        record.id,
        record.kind,
        record.originalFilename,
        record.storedPath,
        record.mimeType,
        record.sizeBytes,
        record.sha256,
        record.durationSec ?? null,
        record.width ?? null,
        record.height ?? null,
        record.codecName ?? null,
        record.createdAt,
        record.updatedAt
      );

    return record;
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        stored_path TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        duration_sec REAL,
        width INTEGER,
        height INTEGER,
        codec_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_media_assets_created_at ON media_assets(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_media_assets_kind_created_at ON media_assets(kind, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_media_assets_sha256_size ON media_assets(sha256, size_bytes);
    `);
  }
}
