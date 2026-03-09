export { BrowserManager, buildBrowserProfileId } from "./browser-manager.js";
export { resolveBrowserRuntimeConfig, type BrowserRuntimeEnv } from "./browser-runtime.js";
export { InMemoryPublishingService } from "./memory-publishing-service.js";
export { BrowserLoginService } from "./platform-browser-login.js";
export {
  BasePublishingService,
  canTransitionJob,
  type PublishNowResult,
  type PublishingService
} from "./publishing-service.js";
export { buildProjectUpdateCardRequest, composeProjectUpdateText } from "./project-update.js";
export { createOutboxFilePath, resolveRuntimePaths } from "./runtime-paths.js";
export { buildResolvedSocialCardSpec, SocialCardService } from "./social-card.js";
export { SqlitePublishingService } from "./sqlite-publishing-service.js";
import { InMemoryPublishingService } from "./memory-publishing-service.js";
import { SqlitePublishingService } from "./sqlite-publishing-service.js";
import type { PublishingService } from "./publishing-service.js";

export function createPublishingService(
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env
): PublishingService {
  const store = (env.ASP_PUBLISHING_STORE ?? "sqlite").trim().toLowerCase();

  switch (store) {
    case "memory":
      return new InMemoryPublishingService();
    case "sqlite":
      return new SqlitePublishingService({
        cwd,
        databasePath: env.ASP_DATABASE_PATH
      });
    default:
      throw new Error(`unsupported publishing store: ${store}`);
  }
}
