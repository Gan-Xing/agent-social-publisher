import { randomUUID } from "node:crypto";

import type {
  DraftRecord,
  PlatformId,
  PublishJobRecord,
  PublishJobStatus,
  PublishReceipt,
  PublishResult,
  PublishTarget
} from "../../schemas/src/index.js";
import type {
  StoredDraftPublishExecution,
  StoredDraftPublishExecutor
} from "../../core/src/index.js";
import type { BrowserRuntimeEnv } from "../../core/src/index.js";
import { ensureProfileIsAvailableForPlaywright, withDisplay } from "./browser-execution.js";
import { ConnectorRegistry, type BrowserConnectorOptions } from "./registry.js";

interface DraftConnectorLike {
  buildPublishPlan(draft: DraftRecord): Promise<{ connectorId: string }>;
  publish(draft: DraftRecord): Promise<PublishReceipt>;
  reconcileQueuedResult?(draft: DraftRecord, result: PublishResult): Promise<PublishResult | undefined>;
  validate(draft: DraftRecord): Promise<{ errors: string[]; ok: boolean }>;
}

interface DraftConnectorResolver {
  resolveDraftConnector(
    target: Pick<PublishTarget, "mode" | "platform">,
    options?: BrowserConnectorOptions
  ): DraftConnectorLike;
}

export interface StoredDraftPublishingServiceOptions {
  connectorRegistry?: DraftConnectorResolver;
  cwd?: string;
  env?: BrowserRuntimeEnv & NodeJS.ProcessEnv;
}

function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function buildTargetLabel(target: PublishTarget): string {
  const accountSuffix = target.accountId ? `/${target.accountId}` : "";
  return `${target.platform}${accountSuffix}:${target.mode}`;
}

function buildTargetScopedDraft(draft: DraftRecord, target: PublishTarget): DraftRecord {
  return {
    ...draft,
    media: [...draft.media],
    tags: [...draft.tags],
    targets: [{ ...target }]
  };
}

function inferExternalId(platform: PlatformId, url: string | undefined): string | undefined {
  if (!url) {
    return undefined;
  }

  try {
    const parsed = new URL(url);

    if (platform === "x") {
      const match = /\/status\/(\d+)/.exec(parsed.pathname);
      return match?.[1];
    }

    if (platform === "xiaohongshu") {
      const noteId = parsed.searchParams.get("noteId");
      if (noteId) {
        return noteId;
      }

      const segments = parsed.pathname.split("/").filter(Boolean);
      const lastSegment = segments.at(-1);
      if (lastSegment && !["publish", "success", "new", "note-manager"].includes(lastSegment)) {
        return lastSegment;
      }
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function summarizeExecutionStatus(results: PublishResult[]): PublishJobStatus {
  if (results.length === 0) {
    return "failed";
  }

  const failedCount = results.filter((result) => result.status === "failed").length;
  if (failedCount === results.length) {
    return "failed";
  }

  if (failedCount > 0) {
    return "partial_failure";
  }

  if (results.every((result) => result.status === "published")) {
    return "published";
  }

  return "queued";
}

function normalizeConnectorResults(
  target: PublishTarget,
  connectorId: string,
  receipt: PublishReceipt
): PublishResult[] {
  return receipt.results.map((result) => ({
    accountId: target.accountId,
    connectorId,
    externalId: result.externalId ?? inferExternalId(target.platform, result.url),
    platform: target.platform,
    status: result.status,
    url: result.url
  }));
}

export class StoredDraftPublishingService implements StoredDraftPublishExecutor {
  private readonly connectorRegistry: DraftConnectorResolver;

  private readonly cwd: string;

  constructor(options: StoredDraftPublishingServiceOptions = {}) {
    const env: BrowserRuntimeEnv & NodeJS.ProcessEnv = options.env ?? process.env;

    this.cwd = options.cwd ?? process.cwd();
    this.connectorRegistry =
      options.connectorRegistry ??
      new ConnectorRegistry(
        {
          ...env,
          ASP_BROWSER_HEADLESS: "false"
        },
        this.cwd
      );
  }

  async validateDraft(draft: DraftRecord): Promise<string[]> {
    const errors: string[] = [];

    for (const target of draft.targets) {
      const targetLabel = buildTargetLabel(target);
      try {
        const connector = this.connectorRegistry.resolveDraftConnector(target, {
          enableSubmit: true,
          fallbackTimelineVerify: target.platform === "x" ? true : undefined
        });
        const scopedDraft = buildTargetScopedDraft(draft, target);
        const validation = await connector.validate(scopedDraft);
        errors.push(...validation.errors.map((message) => `${targetLabel} ${message}`));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${targetLabel} ${message}`);
      }
    }

    return errors;
  }

  async publishDraft(draft: DraftRecord, _job: PublishJobRecord): Promise<StoredDraftPublishExecution> {
    const aggregatedResults: PublishResult[] = [];

    for (const target of draft.targets) {
      const accountId = target.accountId ?? "main";
      try {
        ensureProfileIsAvailableForPlaywright(target.platform, accountId, this.cwd);

        const scopedDraft = buildTargetScopedDraft(draft, {
          ...target,
          accountId
        });
        const connector = this.connectorRegistry.resolveDraftConnector(target, {
          enableSubmit: true,
          fallbackTimelineVerify: target.platform === "x" ? true : undefined
        });
        const plan = await connector.buildPublishPlan(scopedDraft);
        const receipt = await withDisplay(":1", () => connector.publish(scopedDraft));

        aggregatedResults.push(...normalizeConnectorResults(scopedDraft.targets[0], plan.connectorId, receipt));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        aggregatedResults.push({
          accountId,
          error: message,
          platform: target.platform,
          status: "failed"
        });
      }
    }

    return {
      auditId: createId("audit"),
      results: aggregatedResults,
      status: summarizeExecutionStatus(aggregatedResults)
    };
  }

  async reconcileReceipt(
    draft: DraftRecord,
    _job: PublishJobRecord,
    receipt: PublishReceipt
  ): Promise<StoredDraftPublishExecution | undefined> {
    let changed = false;
    const nextResults: PublishResult[] = [];

    for (const result of receipt.results) {
      const target = draft.targets.find(
        (candidate) =>
          candidate.platform === result.platform &&
          (candidate.accountId ?? "main") === (result.accountId ?? "main")
      );

      if (!target || result.status !== "queued") {
        nextResults.push(result);
        continue;
      }

      try {
        const connector = this.connectorRegistry.resolveDraftConnector(target, {
          enableSubmit: true,
          fallbackTimelineVerify: target.platform === "x" ? true : undefined
        });
        const scopedDraft = buildTargetScopedDraft(draft, {
          ...target,
          accountId: target.accountId ?? "main"
        });

        if (!connector.reconcileQueuedResult) {
          nextResults.push(result);
          continue;
        }

        const reconciledResult = await withDisplay(":1", () => connector.reconcileQueuedResult!(scopedDraft, result));
        if (!reconciledResult) {
          nextResults.push(result);
          continue;
        }

        changed = true;
        nextResults.push({
          ...reconciledResult,
          accountId: reconciledResult.accountId ?? target.accountId ?? "main",
          connectorId: reconciledResult.connectorId ?? result.connectorId,
          externalId: reconciledResult.externalId ?? inferExternalId(result.platform, reconciledResult.url),
          platform: result.platform
        });
      } catch {
        nextResults.push(result);
      }
    }

    if (!changed) {
      return undefined;
    }

    return {
      auditId: receipt.auditId,
      results: nextResults,
      status: summarizeExecutionStatus(nextResults)
    };
  }
}
