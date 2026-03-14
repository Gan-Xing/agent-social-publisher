import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

import type {
  AccountStatus,
  DesktopReadinessRecord,
  FailedJobDigestRecord,
  ManagedLoginSessionRecord,
  PlatformId,
  PlatformSupportState,
  PreflightCheckItem,
  PreflightCheckStatus,
  PreflightReport,
  QueueReadinessRecord,
  WorkerReadinessRecord
} from "../../schemas/src/index.js";
import {
  accountStatuses,
  platformIds,
  platformSupportStates,
  preflightCheckStatuses
} from "../../schemas/src/index.js";
import { resolveBrowserRuntimeConfig } from "./browser-runtime.js";
import type { BrowserRuntimeEnv } from "./browser-runtime.js";
import { AccountInventoryService } from "./account-inventory-service.js";
import { resolveRuntimePaths } from "./runtime-paths.js";

type CommandResult = {
  status: number | null;
  stderr: string;
  stdout: string;
};

type CommandRunner = (command: string, args: string[], env?: NodeJS.ProcessEnv) => CommandResult;

export interface PreflightServiceOptions {
  cwd?: string;
  databasePath?: string;
  env?: BrowserRuntimeEnv & NodeJS.ProcessEnv;
  runCommand?: CommandRunner;
}

const workerServiceUnit = "com.ganxing.agent-social-publisher-worker.service";
const workerTimerUnit = "com.ganxing.agent-social-publisher-worker.timer";
const desktopVncServiceUnit = "com.ganxing.agent-social-publisher-vnc.service";
const desktopNovncServiceUnit = "com.ganxing.agent-social-publisher-novnc.service";
const defaultDesktopDisplay = ":1";
const defaultDesktopUrl = "http://127.0.0.1:6080/vnc_lite.html?autoconnect=1&resize=remote&path=websockify";

function nowIso(): string {
  return new Date().toISOString();
}

function makeEmptyCountMap<const T extends readonly string[]>(values: T): Record<T[number], number> {
  return Object.fromEntries(values.map((value) => [value, 0])) as Record<T[number], number>;
}

function incrementCount<T extends string>(record: Record<T, number>, key: T): void {
  record[key] = (record[key] ?? 0) + 1;
}

function defaultCommandRunner(command: string, args: string[], env?: NodeJS.ProcessEnv): CommandResult {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    env: {
      ...process.env,
      ...env
    }
  });

  return {
    status: result.status,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? ""
  };
}

function parseStatusEnv(filePath: string): Record<string, string> {
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  const result: Record<string, string> = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex);
    let value = trimmed.slice(separatorIndex + 1);
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }

  return result;
}

function isPidAlive(pidText: string | undefined): boolean {
  if (!pidText) {
    return false;
  }

  const pid = Number(pidText.trim());
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function summarizeChecks(checks: PreflightCheckItem[]): Record<PreflightCheckStatus, number> {
  const counts = makeEmptyCountMap(preflightCheckStatuses);
  for (const check of checks) {
    incrementCount(counts, check.status);
  }
  return counts;
}

function buildTextPreview(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= 140) {
    return normalized;
  }

  return `${normalized.slice(0, 137)}...`;
}

export class PreflightService {
  private readonly accountInventoryService: AccountInventoryService;

  private readonly cwd: string;

  private readonly env: BrowserRuntimeEnv & NodeJS.ProcessEnv;

  private readonly runCommand: CommandRunner;

  constructor(options: PreflightServiceOptions = {}) {
    this.cwd = options.cwd ?? process.cwd();
    this.env = (options.env ?? process.env) as BrowserRuntimeEnv & NodeJS.ProcessEnv;
    this.runCommand = options.runCommand ?? defaultCommandRunner;
    this.accountInventoryService = new AccountInventoryService({
      cwd: this.cwd,
      databasePath: options.databasePath,
      env: this.env
    });
  }

  async run(): Promise<PreflightReport> {
    const runtimePaths = resolveRuntimePaths(this.cwd);
    const runtimeConfig = resolveBrowserRuntimeConfig(this.env, this.cwd);
    const store = (this.env.ASP_PUBLISHING_STORE ?? "sqlite").trim().toLowerCase() === "memory" ? "memory" : "sqlite";
    const databasePath = this.accountInventoryService.databasePath;
    const databaseExists = existsSync(databasePath);
    const accounts = await this.accountInventoryService.listAccounts();
    const platforms = await this.accountInventoryService.listPlatformInventory();
    const evidence = await this.accountInventoryService.listAccountEvidence();
    const desktop = this.inspectDesktop(runtimeConfig);
    const worker = this.inspectWorker();
    const queue = this.inspectQueue(databasePath, store);
    const recentFailedJobs = this.readRecentFailedJobs(databasePath, store);
    const activeLoginSessions = this.readActiveLoginSessions(runtimePaths.root);
    const checks = this.buildChecks({
      activeLoginSessions,
      accounts,
      databaseExists,
      databasePath,
      desktop,
      evidenceCount: evidence.length,
      platforms,
      profileRoot: runtimeConfig.profileRoot,
      queue,
      recentFailedJobs,
      store,
      worker
    });

    return {
      activeLoginSessions,
      checks,
      desktop,
      evidenceCount: evidence.length,
      generatedAt: nowIso(),
      nextActions: this.buildNextActions({
        activeLoginSessions,
        databaseExists,
        desktop,
        platforms,
        queue,
        recentFailedJobs,
        worker
      }),
      queue,
      recentFailedJobs,
      runtime: {
        dataRoot: runtimePaths.dataRoot,
        databaseExists,
        databasePath,
        profileRoot: runtimeConfig.profileRoot,
        runtimeRoot: runtimePaths.root,
        store
      },
      summary: {
        accountStatusCounts: this.countAccountStatuses(accounts.map((account) => account.status)),
        checkStatusCounts: summarizeChecks(checks),
        platformSupportStateCounts: this.countPlatformSupportStates(platforms.map((platform) => platform.supportState))
      },
      worker
    };
  }

  private buildChecks(input: {
    activeLoginSessions: ManagedLoginSessionRecord[];
    accounts: Array<{ accountId: string; platform: PlatformId; status: AccountStatus }>;
    databaseExists: boolean;
    databasePath: string;
    desktop: DesktopReadinessRecord;
    evidenceCount: number;
    platforms: Array<{
      authenticatedModes: string[];
      platform: PlatformId;
      readyModes: string[];
      supportState: PlatformSupportState;
    }>;
    profileRoot: string;
    queue: QueueReadinessRecord;
    recentFailedJobs: FailedJobDigestRecord[];
    store: "memory" | "sqlite";
    worker: WorkerReadinessRecord;
  }): PreflightCheckItem[] {
    const checks: PreflightCheckItem[] = [];

    checks.push({
      key: "publishing-store",
      message:
        input.store === "sqlite"
          ? input.databaseExists
            ? `sqlite publishing store is present at ${input.databasePath}`
            : `sqlite publishing store is configured but ${input.databasePath} does not exist yet`
          : "memory publishing store is configured; restart-safe runtime proof will not persist",
      status:
        input.store === "memory"
          ? "warn"
          : input.databaseExists
            ? "ok"
            : "warn"
    });

    checks.push({
      key: "managed-profiles",
      details:
        input.accounts.length > 0
          ? input.accounts.map((account) => `${account.platform}/${account.accountId}: ${account.status}`)
          : undefined,
      message:
        input.accounts.length > 0
          ? `${input.accounts.length} managed browser profile account(s) were discovered under ${input.profileRoot}`
          : `no managed browser profiles were discovered under ${input.profileRoot}`,
      status: input.accounts.length > 0 ? "ok" : "warn"
    });

    checks.push({
      key: "worker-timer",
      message: input.worker.systemctlAvailable
        ? input.worker.timerActive
          ? `${input.worker.timerUnit} is active`
          : input.worker.timerInstalled
            ? `${input.worker.timerUnit} is installed but not active`
            : `${input.worker.timerUnit} is not installed`
        : "systemctl is not available, so worker timer status could not be inspected",
      status:
        !input.worker.systemctlAvailable
          ? "warn"
          : input.worker.timerActive
            ? "ok"
            : input.queue.dueQueuedCount > 0
              ? "error"
              : "warn"
    });

    checks.push({
      key: "desktop-browser",
      message: input.desktop.browserExecutablePath
        ? input.desktop.browserExecutableExists
          ? `desktop browser executable is available at ${input.desktop.browserExecutablePath}`
          : `desktop browser executable is configured but missing at ${input.desktop.browserExecutablePath}`
        : "desktop browser executable could not be resolved from the current runtime configuration",
      status: input.desktop.browserExecutableExists ? "ok" : "error"
    });

    checks.push({
      key: "desktop-surface",
      details: [
        `display=${input.desktop.vncDisplay}`,
        `novnc=${input.desktop.novncLocalUrl}`
      ],
      message: !input.desktop.systemctlAvailable
        ? "systemctl is not available, so the shared desktop service state could not be inspected"
        : input.desktop.vncServiceActive && input.desktop.novncServiceActive
          ? `${input.desktop.vncServiceUnit} and ${input.desktop.novncServiceUnit} are active`
          : input.desktop.vncServiceInstalled || input.desktop.novncServiceInstalled
            ? "the shared desktop services are installed but not fully active"
            : "the shared desktop services are not installed",
      status: !input.desktop.systemctlAvailable
        ? "warn"
        : input.desktop.vncServiceActive && input.desktop.novncServiceActive
          ? "ok"
          : "warn"
    });

    checks.push({
      key: "queue-backlog",
      details: [
        `queued=${input.queue.queuedCount}`,
        `due_queued=${input.queue.dueQueuedCount}`,
        `running=${input.queue.runningCount}`,
        `awaiting_approval=${input.queue.awaitingApprovalCount}`,
        `failed=${input.queue.failedCount}`
      ],
      message:
        input.queue.totalCount > 0
          ? `${input.queue.totalCount} publish job(s) are persisted in the queue`
          : "no persisted publish jobs are waiting in the queue",
      status:
        input.queue.dueQueuedCount > 0 && !input.worker.timerActive
          ? "error"
          : input.queue.failedCount > 0 || input.queue.awaitingApprovalCount > 0
            ? "warn"
            : "ok"
    });

    checks.push({
      key: "failed-jobs",
      details: input.recentFailedJobs.map((job) => `${job.jobId}: retryable=${job.canRetry}`),
      message:
        input.recentFailedJobs.length > 0
          ? `${input.recentFailedJobs.length} recent failed job(s) are still recorded`
          : "no recent failed jobs are recorded in the publish store",
      status: input.recentFailedJobs.length > 0 ? "warn" : "ok"
    });

    const authenticatedPlatforms = input.platforms.filter((platform) => platform.supportState === "authenticated");
    const implementedPlatforms = input.platforms.filter((platform) => platform.supportState === "implemented");

    checks.push({
      key: "readiness-evidence",
      details: authenticatedPlatforms.map(
        (platform) => `${platform.platform}: authenticated=${platform.authenticatedModes.join(",")}`
      ),
      message:
        authenticatedPlatforms.length > 0
          ? `${authenticatedPlatforms.length} platform(s) have authenticated accounts but still need publish-ready evidence`
          : `no platform is currently stuck between authenticated and ready; ${input.evidenceCount} evidence record(s) are stored`,
      status: authenticatedPlatforms.length > 0 ? "warn" : "ok"
    });

    checks.push({
      key: "implemented-platforms",
      details: implementedPlatforms.map((platform) => `${platform.platform}`),
      message:
        implementedPlatforms.length > 0
          ? `${implementedPlatforms.length} implemented platform(s) still need a managed login verification step`
          : "every implemented platform has at least authenticated or ready runtime evidence",
      status: implementedPlatforms.length > 0 ? "warn" : "ok"
    });

    checks.push({
      key: "active-login-sessions",
      details: input.activeLoginSessions.map(
        (session) => `${session.platform}/${session.profileId}: ${session.state}${session.novncUrl ? ` ${session.novncUrl}` : ""}`
      ),
      message:
        input.activeLoginSessions.length > 0
          ? `${input.activeLoginSessions.length} managed browser login session(s) are still present`
          : "no temporary browser login sessions are currently active",
      status:
        input.activeLoginSessions.some((session) => session.state === "active")
          ? "warn"
          : input.activeLoginSessions.length > 0
            ? "warn"
            : "ok"
    });

    return checks;
  }

  private buildNextActions(input: {
    activeLoginSessions: ManagedLoginSessionRecord[];
    databaseExists: boolean;
    desktop: DesktopReadinessRecord;
    platforms: Array<{ platform: PlatformId; supportState: PlatformSupportState }>;
    queue: QueueReadinessRecord;
    recentFailedJobs: FailedJobDigestRecord[];
    worker: WorkerReadinessRecord;
  }): string[] {
    const actions: string[] = [];

    if (!input.databaseExists) {
      actions.push("Create a first draft or run a publish rehearsal so the sqlite runtime store is initialized.");
    }

    if (input.queue.dueQueuedCount > 0 && !input.worker.timerActive) {
      actions.push("Enable the worker timer with `pnpm services:worker:install` before leaving due queued jobs unattended.");
    }

    const retryableFailedJobIds = input.recentFailedJobs.filter((job) => job.canRetry).map((job) => job.jobId);
    if (retryableFailedJobIds.length > 0) {
      actions.push(`Review retryable failed jobs before the next live proof: ${retryableFailedJobIds.join(", ")}.`);
    }

    if (input.activeLoginSessions.some((session) => session.state === "active")) {
      actions.push("Close and stop temporary browser login sessions before running real publish jobs so the persistent profile is not still in use.");
    }

    if (!input.desktop.browserExecutableExists) {
      actions.push("Set `ASP_BROWSER_EXECUTABLE_PATH` to a valid Chrome or Chromium binary before the next managed login or desktop-assisted publish proof.");
    }

    if (
      input.desktop.systemctlAvailable &&
      (!input.desktop.vncServiceActive || !input.desktop.novncServiceActive)
    ) {
      actions.push("Install or inspect the shared desktop surface with `pnpm services:desktop:install` and `pnpm services:desktop:status` before the next managed login session.");
    }

    if (input.desktop.headless) {
      actions.push("Set `ASP_BROWSER_HEADLESS=false` before the next managed login or live-proof session so the shared desktop browser surface is actually visible.");
    }

    const authenticatedPlatforms = input.platforms
      .filter((platform) => platform.supportState === "authenticated")
      .map((platform) => platform.platform);
    if (authenticatedPlatforms.length > 0) {
      actions.push(
        `Run a deliberate live-proof publish for authenticated platform(s): ${authenticatedPlatforms.join(", ")}; then record \`publish_verified\` evidence.`
      );
    }

    const implementedPlatforms = input.platforms
      .filter((platform) => platform.supportState === "implemented")
      .map((platform) => platform.platform);
    if (implementedPlatforms.length > 0) {
      actions.push(
        `Use \`open_platform_login_page\` and \`record_account_evidence\` with \`login_verified\` for remaining implemented platform(s): ${implementedPlatforms.join(", ")}.`
      );
    }

    if (actions.length === 0) {
      actions.push("The runtime is structurally ready; the next high-value step is a deliberate live publish proof on a platform you are comfortable validating.");
    }

    return actions;
  }

  private countAccountStatuses(statuses: readonly AccountStatus[]): Record<AccountStatus, number> {
    const counts = makeEmptyCountMap(accountStatuses);
    for (const status of statuses) {
      incrementCount(counts, status);
    }
    return counts;
  }

  private countPlatformSupportStates(
    states: readonly PlatformSupportState[]
  ): Record<PlatformSupportState, number> {
    const counts = makeEmptyCountMap(platformSupportStates);
    for (const state of states) {
      incrementCount(counts, state);
    }
    return counts;
  }

  private inspectWorker(): WorkerReadinessRecord {
    const systemctlProbe = this.runCommand("systemctl", ["--user", "--version"]);
    if (systemctlProbe.status !== 0) {
      return {
        serviceActive: false,
        serviceInstalled: false,
        serviceUnit: workerServiceUnit,
        systemctlAvailable: false,
        timerActive: false,
        timerInstalled: false,
        timerUnit: workerTimerUnit
      };
    }

    const timerInstalled = this.runCommand("systemctl", ["--user", "is-enabled", workerTimerUnit]).status === 0;
    const timerActive = this.runCommand("systemctl", ["--user", "is-active", workerTimerUnit]).status === 0;
    const serviceInstalled = this.runCommand("systemctl", ["--user", "is-enabled", workerServiceUnit]).status === 0;
    const serviceActive = this.runCommand("systemctl", ["--user", "is-active", workerServiceUnit]).status === 0;

    return {
      serviceActive,
      serviceInstalled,
      serviceUnit: workerServiceUnit,
      systemctlAvailable: true,
      timerActive,
      timerInstalled,
      timerUnit: workerTimerUnit
    };
  }

  private inspectDesktop(runtimeConfig: ReturnType<typeof resolveBrowserRuntimeConfig>): DesktopReadinessRecord {
    const browserExecutablePath = runtimeConfig.browserExecutablePath;
    const browserExecutableExists = Boolean(browserExecutablePath && existsSync(browserExecutablePath));
    const vncDisplay = this.env.ASP_VNC_DISPLAY?.trim() || defaultDesktopDisplay;
    const novncLocalUrl = this.env.ASP_NOVNC_LOCAL_URL?.trim() || defaultDesktopUrl;
    const systemctlProbe = this.runCommand("systemctl", ["--user", "--version"]);

    if (systemctlProbe.status !== 0) {
      return {
        browserExecutableExists,
        browserExecutablePath,
        headless: runtimeConfig.headless,
        novncLocalUrl,
        novncServiceActive: false,
        novncServiceInstalled: false,
        novncServiceUnit: desktopNovncServiceUnit,
        runtimeMode: runtimeConfig.runtimeMode,
        systemctlAvailable: false,
        vncDisplay,
        vncServiceActive: false,
        vncServiceInstalled: false,
        vncServiceUnit: desktopVncServiceUnit
      };
    }

    const vncServiceInstalled = this.runCommand("systemctl", ["--user", "is-enabled", desktopVncServiceUnit]).status === 0;
    const vncServiceActive = this.runCommand("systemctl", ["--user", "is-active", desktopVncServiceUnit]).status === 0;
    const novncServiceInstalled =
      this.runCommand("systemctl", ["--user", "is-enabled", desktopNovncServiceUnit]).status === 0;
    const novncServiceActive =
      this.runCommand("systemctl", ["--user", "is-active", desktopNovncServiceUnit]).status === 0;

    return {
      browserExecutableExists,
      browserExecutablePath,
      headless: runtimeConfig.headless,
      novncLocalUrl,
      novncServiceActive,
      novncServiceInstalled,
      novncServiceUnit: desktopNovncServiceUnit,
      runtimeMode: runtimeConfig.runtimeMode,
      systemctlAvailable: true,
      vncDisplay,
      vncServiceActive,
      vncServiceInstalled,
      vncServiceUnit: desktopVncServiceUnit
    };
  }

  private inspectQueue(databasePath: string, store: "memory" | "sqlite"): QueueReadinessRecord {
    if (store !== "sqlite" || !existsSync(databasePath)) {
      return {
        awaitingApprovalCount: 0,
        dueQueuedCount: 0,
        failedCount: 0,
        queuedCount: 0,
        runningCount: 0,
        totalCount: 0
      };
    }

    const db = new DatabaseSync(databasePath, { readOnly: true });
    try {
      const hasJobs = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'jobs'")
        .get() as { 1: number } | undefined;
      if (!hasJobs) {
        return {
          awaitingApprovalCount: 0,
          dueQueuedCount: 0,
          failedCount: 0,
          queuedCount: 0,
          runningCount: 0,
          totalCount: 0
        };
      }

      const counts = db
        .prepare("SELECT status, COUNT(*) as count FROM jobs GROUP BY status")
        .all() as Array<{ count: number; status: string }>;
      const jobColumns = new Set(
        (
          db.prepare("PRAGMA table_info(jobs)").all() as Array<{
            name: string;
          }>
        ).map((column) => column.name)
      );
      const dueQueuedConditions = ["status = 'queued'"];
      const dueQueuedParams: string[] = [];

      if (jobColumns.has("attempt_count")) {
        dueQueuedConditions.push("attempt_count = 0");
      }

      if (jobColumns.has("scheduled_for")) {
        dueQueuedConditions.push("(scheduled_for IS NULL OR scheduled_for <= ?)");
        dueQueuedParams.push(nowIso());
      }

      const getCount = (status: string) => counts.find((row) => row.status === status)?.count ?? 0;
      const dueQueued = db
        .prepare(
          `
            SELECT COUNT(*) as count
            FROM jobs
            WHERE ${dueQueuedConditions.join("\n              AND ")}
          `
        )
        .get(...dueQueuedParams) as { count: number };

      const totalCount = counts.reduce((sum, row) => sum + row.count, 0);

      return {
        awaitingApprovalCount: getCount("awaiting_approval"),
        dueQueuedCount: dueQueued.count ?? 0,
        failedCount: getCount("failed") + getCount("partial_failure"),
        queuedCount: getCount("queued"),
        runningCount: getCount("running"),
        totalCount
      };
    } finally {
      db.close();
    }
  }

  private readRecentFailedJobs(databasePath: string, store: "memory" | "sqlite", limit = 5): FailedJobDigestRecord[] {
    if (store !== "sqlite" || !existsSync(databasePath)) {
      return [];
    }

    const db = new DatabaseSync(databasePath, { readOnly: true });
    try {
      const hasJobs = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'jobs'")
        .get() as { 1: number } | undefined;
      const hasDrafts = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'drafts'")
        .get() as { 1: number } | undefined;
      if (!hasJobs || !hasDrafts) {
        return [];
      }

      const rows = db
        .prepare(
          `
            SELECT
              j.id,
              j.updated_at,
              j.last_error,
              d.title,
              d.text,
              d.targets_json,
              r.results_json
            FROM jobs j
            INNER JOIN drafts d ON d.id = j.draft_id
            LEFT JOIN receipts r ON r.job_id = j.id
            WHERE j.status = 'failed'
            ORDER BY j.updated_at DESC, j.created_at DESC
            LIMIT ?
          `
        )
        .all(limit) as Array<{
          id: string;
          last_error: string | null;
          results_json: string | null;
          targets_json: string;
          text: string;
          title: string | null;
          updated_at: string;
        }>;

      return rows.map((row) => {
        const targets = JSON.parse(row.targets_json) as Array<{ platform: PlatformId }>;
        const results = row.results_json
          ? (JSON.parse(row.results_json) as Array<{ error?: string; status: string }>)
          : [];

        return {
          canRetry: results.length > 0 && results.every((result) => result.status === "failed"),
          jobId: row.id,
          lastError: row.last_error ?? results.find((result) => result.error)?.error,
          targetPlatforms: [...new Set(targets.map((target) => target.platform))],
          textPreview: buildTextPreview(row.text),
          title: row.title ?? undefined,
          updatedAt: row.updated_at
        };
      });
    } finally {
      db.close();
    }
  }

  private readActiveLoginSessions(runtimeRoot: string): ManagedLoginSessionRecord[] {
    const loginRoot = path.join(runtimeRoot, "browser-login");
    if (!existsSync(loginRoot)) {
      return [];
    }

    const sessions: ManagedLoginSessionRecord[] = [];

    for (const platformEntry of readdirSync(loginRoot, { withFileTypes: true })) {
      if (!platformEntry.isDirectory()) {
        continue;
      }

      const platform = platformEntry.name;
      if (!platformIds.includes(platform as PlatformId)) {
        continue;
      }

      const platformRoot = path.join(loginRoot, platform);
      for (const profileEntry of readdirSync(platformRoot, { withFileTypes: true })) {
        if (!profileEntry.isDirectory()) {
          continue;
        }

        const sessionDir = path.join(platformRoot, profileEntry.name);
        const statusFile = path.join(sessionDir, "status.env");
        if (!existsSync(statusFile)) {
          continue;
        }

        const status = parseStatusEnv(statusFile);
        const websockifyPidFile = path.join(sessionDir, "pids", "websockify.pid");
        const pidText = existsSync(websockifyPidFile) ? readFileSync(websockifyPidFile, "utf8") : undefined;

        sessions.push({
          display: status.STATUS_DISPLAY,
          entryUrl: status.STATUS_ENTRY_URL,
          novncUrl: status.STATUS_NOVNC_URL,
          platform: platform as PlatformId,
          profileId: status.STATUS_PROFILE_ID ?? profileEntry.name,
          sessionDir,
          state: isPidAlive(pidText) ? "active" : "stale"
        });
      }
    }

    return sessions.sort((left, right) => {
      const byPlatform = left.platform.localeCompare(right.platform);
      if (byPlatform !== 0) {
        return byPlatform;
      }
      return left.profileId.localeCompare(right.profileId);
    });
  }
}
