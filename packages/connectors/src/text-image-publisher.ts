import { randomUUID } from "node:crypto";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  buildBrowserProfileId,
  resolveBrowserRuntimeConfig,
  SocialCardService,
  type BrowserRuntimeEnv
} from "../../core/src/index.js";
import type {
  DraftMedia,
  DraftRecord,
  DraftStatus,
  PublishTextImageRequest,
  PublishTextImageResult,
  RenderTextImageCardRequest
} from "../../schemas/src/index.js";
import { ConnectorRegistry } from "./registry.js";

function nowIso(): string {
  return new Date().toISOString();
}

function createDraftId(): string {
  return `draft_text_image_${randomUUID()}`;
}

function createDraftRecord(
  request: PublishTextImageRequest,
  media: DraftMedia[],
  accountId: string
): DraftRecord {
  const timestamp = nowIso();
  const status: DraftStatus = "draft";

  return {
    approvalPolicy: request.approvalPolicy,
    createdAt: timestamp,
    id: createDraftId(),
    media,
    operatorNote: request.operatorNote,
    status,
    tags: request.tags,
    targets: [
      {
        accountId,
        mode: "text_image",
        platform: request.platform
      }
    ],
    text: request.text,
    title: request.title,
    updatedAt: timestamp
  };
}

function withDisplay<T>(display: string, callback: () => Promise<T>): Promise<T> {
  const previousDisplay = process.env.DISPLAY;
  process.env.DISPLAY = display;

  return callback().finally(() => {
    if (previousDisplay === undefined) {
      delete process.env.DISPLAY;
      return;
    }

    process.env.DISPLAY = previousDisplay;
  });
}

function ensureProfileIsAvailableForPlaywright(
  platform: string,
  accountId: string,
  cwd: string
): void {
  const runtimeConfig = resolveBrowserRuntimeConfig(
    { ...process.env, ASP_BROWSER_HEADLESS: "false" },
    cwd
  );
  const profileId = buildBrowserProfileId(platform, accountId);
  const profilePath = path.join(runtimeConfig.profileRoot, platform, profileId);
  const result = spawnSync("ps", ["-eo", "args"], {
    encoding: "utf8"
  });

  if (result.status !== 0) {
    return;
  }

  const hasActiveBrowser = result.stdout
    .split("\n")
    .some((line) => line.includes(profilePath) && (line.includes("google-chrome") || line.includes("/chrome")));

  if (hasActiveBrowser) {
    throw new Error(
      `browser profile is currently open: ${profilePath}. Close the server-side Chrome window for this account before running publish_text_image_post.`
    );
  }
}

export class TextImagePublishingService {
  private readonly cardService: SocialCardService;

  private readonly connectorRegistry: ConnectorRegistry;

  constructor(
    private readonly cwd = process.cwd(),
    env: BrowserRuntimeEnv = process.env
  ) {
    this.cardService = new SocialCardService(cwd);
    this.connectorRegistry = new ConnectorRegistry(
      { ...env, ASP_BROWSER_HEADLESS: "false" },
      cwd
    );
  }

  async renderCard(request: RenderTextImageCardRequest) {
    return this.cardService.render(request);
  }

  async publish(request: PublishTextImageRequest): Promise<PublishTextImageResult> {
    const accountId = request.accountId ?? "main";
    ensureProfileIsAvailableForPlaywright(request.platform, accountId, this.cwd);

    const generatedAssets: DraftMedia[] = [];
    const media: DraftMedia[] = [...request.images];

    if (request.generatedCard || media.length === 0) {
      const generatedCard = await this.cardService.render({
        card: request.generatedCard,
        text: request.text,
        title: request.title
      });

      generatedAssets.push(generatedCard.asset);

      if (media.length === 0 || request.generatedCard) {
        media.push(generatedCard.asset);
      }
    }

    const draft = createDraftRecord(request, media, accountId);
    const connector = this.connectorRegistry.resolveTextImageConnector(request.platform, {
      enableSubmit: !request.dryRun
    });
    const usedConnector = (await connector.buildPublishPlan(draft)).connectorId;
    const receipt = await withDisplay(":1", () => connector.publish(draft));

    return {
      draft,
      generatedAssets,
      receipt,
      usedConnector
    };
  }
}
