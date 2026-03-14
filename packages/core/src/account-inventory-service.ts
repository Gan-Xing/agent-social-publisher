import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  AccountEvidenceRecord,
  AccountEvidenceType,
  AccountRecord,
  ContentMode,
  PlatformCapability,
  PlatformId,
  PlatformInventoryRecord,
  PlatformReadinessPlanRecord,
  PlatformSupportState,
  RecordAccountEvidenceInput
} from "../../schemas/src/index.js";
import { getPlatformCapabilities, platformIds } from "../../schemas/src/index.js";
import { resolveBrowserRuntimeConfig } from "./browser-runtime.js";
import type { BrowserRuntimeEnv } from "./browser-runtime.js";
import { resolveRuntimePaths } from "./runtime-paths.js";

type AccountRow = {
  account_id: string;
  created_at: string;
  id: string;
  last_published_at: string | null;
  last_receipt_job_id: string | null;
  last_seen_at: string | null;
  platform: PlatformId;
  profile_id: string;
  profile_path: string;
  source: AccountRecord["source"];
  status: AccountRecord["status"];
  updated_at: string;
};

type ReceiptHistoryRecord = {
  accountId: string;
  jobId?: string;
  lastPublishedAt?: string;
  platform: PlatformId;
  ready: boolean;
  readyModes: ContentMode[];
};

type AccountEvidenceRow = {
  account_id: string;
  created_at: string;
  evidence_type: AccountEvidenceRecord["evidenceType"];
  id: string;
  mode: ContentMode;
  note: string | null;
  observed_at: string;
  platform: PlatformId;
  updated_at: string;
  url: string | null;
};

type EvidenceSummaryRecord = {
  accountId: string;
  authenticatedModes: ContentMode[];
  lastEvidenceAt?: string;
  platform: PlatformId;
  readyModes: ContentMode[];
};

export interface AccountInventoryServiceOptions {
  cwd?: string;
  databasePath?: string;
  env?: BrowserRuntimeEnv & NodeJS.ProcessEnv;
}

const implementedModeCatalog: Partial<Record<PlatformId, ContentMode[]>> = {
  baijiahao: ["text_image"],
  bilibili: ["video"],
  douyin: ["text_image"],
  tiktok: ["video"],
  wechat_official_account: ["text_image"],
  wechat_channels: ["text_image"],
  weibo: ["text_image"],
  x: ["text_image", "video"],
  xueqiu: ["text_image"],
  xiaohongshu: ["text_image", "video"]
};

function nowIso(): string {
  return new Date().toISOString();
}

function createAccountRecordId(platform: PlatformId, accountId: string): string {
  return `${platform}:${accountId}`;
}

function inferAccountId(platform: PlatformId, profileId: string): string {
  const prefix = `${platform}-`;
  if (profileId.startsWith(prefix)) {
    const suffix = profileId.slice(prefix.length).trim();
    return suffix || "main";
  }

  return profileId;
}

function parseJsonField<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`failed to parse persisted JSON field: ${fieldName}`);
  }
}

function compareIso(left: string | undefined, right: string | undefined): number {
  return (left ?? "").localeCompare(right ?? "");
}

function mergeSortedModes(...groups: Array<readonly ContentMode[] | undefined>): ContentMode[] {
  const values = new Set<ContentMode>();
  for (const group of groups) {
    for (const mode of group ?? []) {
      values.add(mode);
    }
  }

  return [...values].sort();
}

function resolveAccountStatus(
  currentStatus: AccountRecord["status"] | undefined,
  authenticatedModes: readonly ContentMode[],
  readyModes: readonly ContentMode[]
): AccountRecord["status"] {
  if (currentStatus === "missing_profile") {
    return "missing_profile";
  }

  if (readyModes.length > 0) {
    return "ready";
  }

  if (authenticatedModes.length > 0) {
    return "authenticated";
  }

  return "discovered";
}

function resolveModeSupportState(platform: PlatformInventoryRecord, mode: ContentMode): PlatformSupportState {
  if (platform.readyModes.includes(mode)) {
    return "ready";
  }

  if (platform.authenticatedModes.includes(mode)) {
    return "authenticated";
  }

  if (platform.implementedModes.includes(mode)) {
    return "implemented";
  }

  return "planned";
}

export class AccountInventoryService {
  private readonly db: DatabaseSync;

  private readonly profileRoot: string;

  readonly databasePath: string;

  constructor(options: AccountInventoryServiceOptions = {}) {
    const cwd = options.cwd ?? process.cwd();
    const runtimePaths = resolveRuntimePaths(cwd);
    this.databasePath = options.databasePath
      ? path.resolve(options.databasePath)
      : runtimePaths.databasePath;
    mkdirSync(path.dirname(this.databasePath), { recursive: true });

    const runtimeConfig = resolveBrowserRuntimeConfig(options.env ?? process.env, cwd);
    this.profileRoot = runtimeConfig.profileRoot;
    this.db = new DatabaseSync(this.databasePath);
    this.initialize();
  }

  async listAccounts(): Promise<AccountRecord[]> {
    this.syncFromRuntime();
    return this.buildAccountsView();
  }

  async listPlatformInventory(): Promise<PlatformInventoryRecord[]> {
    const accounts = await this.listAccounts();
    const capabilities = getPlatformCapabilities();

    return platformIds.map((platform) => {
      const capability = capabilities.find((item) => item.platform === platform) as PlatformCapability;
      const implementedModes = implementedModeCatalog[platform] ?? [];
      const platformAccounts = accounts.filter((account) => account.platform === platform);
      const authenticatedAccounts = platformAccounts.filter(
        (account) => account.status === "authenticated" || account.status === "ready"
      );
      const readyAccounts = platformAccounts.filter((account) => account.status === "ready");
      const authenticatedModeSet = new Set<ContentMode>();
      const readyModeSet = new Set<ContentMode>();

      for (const account of authenticatedAccounts) {
        for (const mode of account.authenticatedModes) {
          authenticatedModeSet.add(mode);
        }
      }

      for (const account of readyAccounts) {
        for (const mode of account.readyModes) {
          readyModeSet.add(mode);
        }
      }

      const authenticatedModes = implementedModes.filter((mode) => authenticatedModeSet.has(mode));
      const readyModes = implementedModes.filter((mode) => readyModeSet.has(mode));

      return {
        accountIds: platformAccounts.map((account) => account.accountId),
        authenticatedAccountIds: authenticatedAccounts.map((account) => account.accountId),
        authenticatedModes,
        blockedReason:
          readyModes.length === 0 && authenticatedModes.length > 0
            ? "platform account is authenticated on the managed runtime surface but no publish-ready evidence is currently verified"
            : authenticatedModes.length === 0 && implementedModes.length > 0
              ? "platform connector exists but no authenticated account is currently verified"
            : undefined,
        capabilities: capability,
        implementedModes,
        platform,
        readyAccountIds: readyAccounts.map((account) => account.accountId),
        readyModes,
        supportState:
          readyModes.length > 0
            ? "ready"
            : authenticatedModes.length > 0
              ? "authenticated"
              : implementedModes.length > 0
                ? "implemented"
                : "planned"
      };
    });
  }

  async listPlatformReadinessPlan(): Promise<PlatformReadinessPlanRecord[]> {
    const platforms = await this.listPlatformInventory();

    return platforms.flatMap((platform) =>
      platform.implementedModes.map((mode) => {
        const currentState = resolveModeSupportState(platform, mode);
        const recommendedAccountId =
          platform.readyAccountIds[0] ??
          platform.authenticatedAccountIds[0] ??
          platform.accountIds[0] ??
          "main";
        let action: PlatformReadinessPlanRecord["action"] = "none";
        let actionSummary = `${platform.platform}/${mode} is already ready for deliberate publishing.`;
        let requiredEvidenceType: AccountEvidenceType | undefined;
        let steps: string[] = ["No operator action is required before the next publish for this platform and mode."];

        if (currentState === "authenticated") {
          action = "run_live_proof";
          actionSummary = `${platform.platform}/${mode} has a managed authenticated account but still needs a deliberate live proof before it becomes ready.`;
          requiredEvidenceType = "publish_verified";
          steps = [
            `Create a minimal ${mode} draft for ${platform.platform} using account ${recommendedAccountId}.`,
            "Run it through the shared draft and publish job lifecycle, then inspect the normalized receipt.",
            `Record publish_verified evidence for ${platform.platform}/${recommendedAccountId}/${mode} once the live proof succeeds.`
          ];
        } else if (currentState === "implemented") {
          requiredEvidenceType = "login_verified";
          if (platform.accountIds.length === 0) {
            action = "bootstrap_login";
            actionSummary = `${platform.platform}/${mode} has a connector but no managed account profile yet.`;
            steps = [
              `Open the managed login page for ${platform.platform} with account ${recommendedAccountId}.`,
              `Complete the browser login flow so the managed profile for ${platform.platform}/${recommendedAccountId} exists on disk.`,
              `Record login_verified evidence for ${platform.platform}/${recommendedAccountId}/${mode} after the publish surface is reachable.`
            ];
          } else {
            action = "verify_login";
            actionSummary = `${platform.platform}/${mode} has a managed profile but the mode is not yet authenticated on the managed runtime surface.`;
            steps = [
              `Reuse the managed account ${recommendedAccountId} for ${platform.platform}.`,
              `Open the platform publish surface for ${mode} and confirm the account is signed in.`,
              `Record login_verified evidence for ${platform.platform}/${recommendedAccountId}/${mode} once the publish surface is reachable.`
            ];
          }
        } else if (currentState === "planned") {
          actionSummary = `${platform.platform}/${mode} is still planned and does not yet have a connector-backed readiness path.`;
          steps = ["No operator action is available yet because the connector for this platform and mode is not implemented."];
        }

        return {
          accountIds: platform.accountIds,
          action,
          actionSummary,
          authenticatedAccountIds: platform.authenticatedAccountIds,
          blockedReason: currentState === "ready" ? undefined : platform.blockedReason,
          currentState,
          mode,
          platform: platform.platform,
          readyAccountIds: platform.readyAccountIds,
          recommendedAccountId,
          requiredEvidenceType,
          steps
        };
      })
    );
  }

  async listAccountEvidence(): Promise<AccountEvidenceRecord[]> {
    return this.readEvidenceRecords();
  }

  async recordEvidence(input: RecordAccountEvidenceInput): Promise<AccountEvidenceRecord> {
    const now = nowIso();
    const accountId = input.accountId.trim();
    const evidence: AccountEvidenceRecord = {
      accountId,
      createdAt: now,
      evidenceType: input.evidenceType,
      id: `account_evidence:${input.platform}:${accountId}:${input.mode}:${now}`,
      mode: input.mode,
      note: input.note?.trim() || undefined,
      observedAt: input.observedAt ?? now,
      platform: input.platform,
      updatedAt: now,
      url: input.url?.trim() || undefined
    };

    this.db
      .prepare(
        `
          INSERT INTO account_evidence (
            id, platform, account_id, mode, evidence_type, note, url, observed_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
      )
      .run(
        evidence.id,
        evidence.platform,
        evidence.accountId,
        evidence.mode,
        evidence.evidenceType,
        evidence.note ?? null,
        evidence.url ?? null,
        evidence.observedAt,
        evidence.createdAt,
        evidence.updatedAt
      );

    this.syncFromRuntime();
    return evidence;
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        account_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        profile_path TEXT NOT NULL,
        status TEXT NOT NULL,
        source TEXT NOT NULL,
        last_seen_at TEXT,
        last_published_at TEXT,
        last_receipt_job_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_platform_account_id
        ON accounts(platform, account_id);

      CREATE TABLE IF NOT EXISTS account_evidence (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        account_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        evidence_type TEXT NOT NULL,
        note TEXT,
        url TEXT,
        observed_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_account_evidence_platform_account_id
        ON account_evidence(platform, account_id, observed_at);
    `);
  }

  private readPersistedAccounts(): AccountRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM accounts ORDER BY platform ASC, account_id ASC")
      .all() as AccountRow[];

    return rows.map((row) => ({
      accountId: row.account_id,
      authenticatedModes: [],
      createdAt: row.created_at,
      id: row.id,
      lastEvidenceAt: undefined,
      lastPublishedAt: row.last_published_at ?? undefined,
      lastReceiptJobId: row.last_receipt_job_id ?? undefined,
      lastSeenAt: row.last_seen_at ?? undefined,
      platform: row.platform,
      profileId: row.profile_id,
      profilePath: row.profile_path,
      readyModes: [],
      source: row.source,
      status: row.status,
      updatedAt: row.updated_at
    }));
  }

  private syncFromRuntime(): void {
    const now = nowIso();
    const currentAccounts = new Map(this.readPersistedAccounts().map((account) => [account.id, account]));
    const publishHistory = this.readPublishHistory();
    const evidenceSummary = this.readEvidenceSummary();
    const seenIds = new Set<string>();

    for (const platform of this.scanPlatformDirectories()) {
      const platformRoot = path.join(this.profileRoot, platform);
      const entries = readdirSync(platformRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();

      for (const profileId of entries) {
        const accountId = inferAccountId(platform, profileId);
        const id = createAccountRecordId(platform, accountId);
        const history = publishHistory.get(id);
        const evidence = evidenceSummary.get(id);
        const existing = currentAccounts.get(id);
        seenIds.add(id);

        const readyModes = mergeSortedModes(history?.readyModes, evidence?.readyModes);
        const authenticatedModes = mergeSortedModes(evidence?.authenticatedModes, readyModes);

        const next: AccountRecord = {
          accountId,
          authenticatedModes,
          createdAt: existing?.createdAt ?? now,
          id,
          lastEvidenceAt: evidence?.lastEvidenceAt,
          lastPublishedAt: history?.lastPublishedAt,
          lastReceiptJobId: history?.jobId,
          lastSeenAt: now,
          platform,
          profileId,
          profilePath: path.join(platformRoot, profileId),
          readyModes,
          source: existing?.source ?? "profile_scan",
          status: resolveAccountStatus(undefined, authenticatedModes, readyModes),
          updatedAt: now
        };

        this.writeAccount(next);
      }
    }

    for (const existing of currentAccounts.values()) {
      if (seenIds.has(existing.id)) {
        continue;
      }

      this.writeAccount({
        ...existing,
        lastSeenAt: existing.lastSeenAt ?? now,
        status: "missing_profile",
        updatedAt: now
      });
    }
  }

  private scanPlatformDirectories(): PlatformId[] {
    try {
      return readdirSync(this.profileRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .filter((name): name is PlatformId => platformIds.includes(name as PlatformId))
        .sort();
    } catch {
      return [];
    }
  }

  private readPublishHistory(): Map<string, ReceiptHistoryRecord> {
    const hasReceipts = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'receipts'")
      .get() as { 1: number } | undefined;
    const hasJobs = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'jobs'")
      .get() as { 1: number } | undefined;

    if (!hasReceipts || !hasJobs) {
      return new Map();
    }

    const rows = this.db
      .prepare(
        `
          SELECT receipts.job_id, receipts.results_json, jobs.updated_at, drafts.targets_json
          FROM receipts
          LEFT JOIN jobs ON jobs.id = receipts.job_id
          LEFT JOIN drafts ON drafts.id = jobs.draft_id
        `
      )
      .all() as Array<{ job_id: string; results_json: string; targets_json: string | null; updated_at: string | null }>;

    const history = new Map<string, ReceiptHistoryRecord>();

    for (const row of rows) {
      const results = parseJsonField<Array<{ accountId?: string; platform: PlatformId; status: string }>>(
        row.results_json,
        "receipts.results_json"
      );
      const targets = row.targets_json
        ? parseJsonField<Array<{ accountId?: string; mode: ContentMode; platform: PlatformId }>>(
            row.targets_json,
            "drafts.targets_json"
          )
        : [];

      for (const result of results) {
        const accountId = result.accountId ?? "main";
        const id = createAccountRecordId(result.platform, accountId);
        const existing = history.get(id);
        const ready = result.status === "published" || result.status === "queued";
        const matchedTarget = targets.find(
          (target) => target.platform === result.platform && (target.accountId ?? "main") === accountId
        );
        const readyModes = new Set(existing?.readyModes ?? []);
        if (ready && matchedTarget?.mode) {
          readyModes.add(matchedTarget.mode);
        }

        const next: ReceiptHistoryRecord = {
          accountId,
          jobId:
            !existing || compareIso(existing.lastPublishedAt, row.updated_at ?? undefined) <= 0
              ? row.job_id
              : existing.jobId,
          lastPublishedAt:
            !existing || compareIso(existing.lastPublishedAt, row.updated_at ?? undefined) <= 0
              ? row.updated_at ?? undefined
              : existing.lastPublishedAt,
          platform: result.platform,
          ready: (existing?.ready ?? false) || ready,
          readyModes: [...readyModes].sort()
        };

        history.set(id, next);
      }
    }

    return history;
  }

  private readEvidenceRecords(): AccountEvidenceRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM account_evidence ORDER BY observed_at DESC, created_at DESC")
      .all() as AccountEvidenceRow[];

    return rows.map((row) => ({
      accountId: row.account_id,
      createdAt: row.created_at,
      evidenceType: row.evidence_type,
      id: row.id,
      mode: row.mode,
      note: row.note ?? undefined,
      observedAt: row.observed_at,
      platform: row.platform,
      updatedAt: row.updated_at,
      url: row.url ?? undefined
    }));
  }

  private readEvidenceSummary(): Map<string, EvidenceSummaryRecord> {
    const records = this.readEvidenceRecords();
    const summary = new Map<string, EvidenceSummaryRecord>();

    for (const record of records) {
      const id = createAccountRecordId(record.platform, record.accountId);
      const existing = summary.get(id);
      const authenticatedModes = new Set(existing?.authenticatedModes ?? []);
      const readyModes = new Set(existing?.readyModes ?? []);

      authenticatedModes.add(record.mode);
      if (record.evidenceType === "publish_verified") {
        readyModes.add(record.mode);
      }

      summary.set(id, {
        accountId: record.accountId,
        authenticatedModes: [...authenticatedModes].sort(),
        lastEvidenceAt:
          !existing || compareIso(existing.lastEvidenceAt, record.observedAt) <= 0
            ? record.observedAt
            : existing.lastEvidenceAt,
        platform: record.platform,
        readyModes: [...readyModes].sort()
      });
    }

    return summary;
  }

  private buildAccountsView(): AccountRecord[] {
    const persisted = this.readPersistedAccounts();
    const publishHistory = this.readPublishHistory();
    const evidenceSummary = this.readEvidenceSummary();

    return persisted.map((account) => {
      const history = publishHistory.get(account.id);
      const evidence = evidenceSummary.get(account.id);
      const readyModes = mergeSortedModes(history?.readyModes, evidence?.readyModes);
      const authenticatedModes = mergeSortedModes(evidence?.authenticatedModes, readyModes);

      return {
        ...account,
        authenticatedModes,
        lastEvidenceAt: evidence?.lastEvidenceAt,
        lastPublishedAt: history?.lastPublishedAt ?? account.lastPublishedAt,
        lastReceiptJobId: history?.jobId ?? account.lastReceiptJobId,
        readyModes,
        status: resolveAccountStatus(account.status, authenticatedModes, readyModes)
      };
    });
  }

  private writeAccount(account: AccountRecord): void {
    this.db
      .prepare(
        `
          INSERT INTO accounts (
            id, platform, account_id, profile_id, profile_path,
            status, source, last_seen_at, last_published_at,
            last_receipt_job_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            platform = excluded.platform,
            account_id = excluded.account_id,
            profile_id = excluded.profile_id,
            profile_path = excluded.profile_path,
            status = excluded.status,
            source = excluded.source,
            last_seen_at = excluded.last_seen_at,
            last_published_at = excluded.last_published_at,
            last_receipt_job_id = excluded.last_receipt_job_id,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `
      )
      .run(
        account.id,
        account.platform,
        account.accountId,
        account.profileId,
        account.profilePath,
        account.status,
        account.source,
        account.lastSeenAt ?? null,
        account.lastPublishedAt ?? null,
        account.lastReceiptJobId ?? null,
        account.createdAt,
        account.updatedAt
      );
  }
}
