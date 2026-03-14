export { BrowserManager, buildBrowserProfileId } from "./browser-manager.js";
export { resolveBrowserRuntimeConfig, type BrowserRuntimeEnv } from "./browser-runtime.js";
export { AccountInventoryService } from "./account-inventory-service.js";
export { BilibiliAuthService } from "./bilibili-auth-service.js";
export { InMemoryPublishingService } from "./memory-publishing-service.js";
export { IdeaEntryService } from "./idea-entry-service.js";
export { MediaAssetService } from "./media-asset-service.js";
export { PreflightService } from "./preflight-service.js";
export { BrowserLoginService } from "./platform-browser-login.js";
export {
  BasePublishingService,
  canTransitionJob,
  isJobDue,
  isJobRunnable,
  type PublishNowResult,
  type PublishingService,
  type RunDueJobsResult,
  type StoredDraftPublishExecution,
  type StoredDraftPublishExecutor
} from "./publishing-service.js";
export { buildProjectUpdateCardRequest, composeProjectUpdateText } from "./project-update.js";
export { createOutboxFilePath, resolveRuntimePaths } from "./runtime-paths.js";
export { buildResolvedSocialCardSpec, SocialCardService } from "./social-card.js";
export { SqlitePublishingService } from "./sqlite-publishing-service.js";
import { InMemoryPublishingService } from "./memory-publishing-service.js";
import { SqlitePublishingService } from "./sqlite-publishing-service.js";
import type { PublishingService, StoredDraftPublishExecutor } from "./publishing-service.js";

export interface CreatePublishingServiceOptions {
  publishExecutor?: StoredDraftPublishExecutor;
}

export function createPublishingService(
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
  options: CreatePublishingServiceOptions = {}
): PublishingService {
  const store = (env.ASP_PUBLISHING_STORE ?? "sqlite").trim().toLowerCase();

  switch (store) {
    case "memory":
      return new InMemoryPublishingService(options.publishExecutor);
    case "sqlite":
      return new SqlitePublishingService({
        cwd,
        databasePath: env.ASP_DATABASE_PATH,
        publishExecutor: options.publishExecutor
      });
    default:
      throw new Error(`unsupported publishing store: ${store}`);
  }
}
