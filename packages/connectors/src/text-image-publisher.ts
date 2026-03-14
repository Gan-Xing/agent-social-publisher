import { randomUUID } from "node:crypto";

import {
  createPublishingService,
  resolveBrowserRuntimeConfig,
  SocialCardService,
  type BrowserRuntimeEnv,
  type PublishingService
} from "../../core/src/index.js";
import type {
  DraftMedia,
  DraftInput,
  DraftRecord,
  DraftStatus,
  PublishReceipt,
  PublishTextImageRequest,
  PublishTextImageResult,
  RenderTextImageCardResult,
  RenderTextImageCardRequest
} from "../../schemas/src/index.js";
import {
  ensureProfileIsAvailableForPlaywright,
  withDisplay
} from "./browser-execution.js";
import { ConnectorRegistry } from "./registry.js";
import { StoredDraftPublishingService } from "./stored-draft-publisher.js";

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

function createDraftInput(
  request: PublishTextImageRequest,
  media: DraftMedia[],
  accountId: string
): DraftInput {
  return {
    approvalPolicy: request.approvalPolicy,
    media,
    operatorNote: request.operatorNote,
    tags: request.tags,
    targets: [
      {
        accountId,
        mode: "text_image",
        platform: request.platform
      }
    ],
    text: request.text,
    title: request.title
  };
}

interface CardRendererLike {
  render(request: RenderTextImageCardRequest): Promise<RenderTextImageCardResult>;
}

interface TextImageConnectorLike {
  buildPublishPlan(draft: DraftRecord): Promise<{ connectorId: string }>;
  publish(draft: DraftRecord): Promise<PublishReceipt>;
}

interface TextImageConnectorResolverLike {
  resolveTextImageConnector(
    platform: PublishTextImageRequest["platform"],
    options?: { enableSubmit?: boolean; fallbackTimelineVerify?: boolean }
  ): TextImageConnectorLike;
}

export interface TextImagePublishingServiceOptions {
  cardService?: CardRendererLike;
  connectorRegistry?: TextImageConnectorResolverLike;
  publishingService?: PublishingService;
}

export class TextImagePublishingService {
  private readonly cardService: CardRendererLike;

  private readonly connectorRegistry: TextImageConnectorResolverLike;

  private readonly publishingService: PublishingService;

  constructor(
    private readonly cwd = process.cwd(),
    env: BrowserRuntimeEnv = process.env,
    options: TextImagePublishingServiceOptions = {}
  ) {
    const browserEnv = { ...process.env, ...env, ASP_BROWSER_HEADLESS: "false" };
    this.cardService = options.cardService ?? new SocialCardService(cwd);
    this.connectorRegistry = options.connectorRegistry ?? new ConnectorRegistry(browserEnv, cwd);
    this.publishingService =
      options.publishingService ??
      createPublishingService(cwd, browserEnv, {
        publishExecutor: new StoredDraftPublishingService({
          cwd,
          env: browserEnv
        })
      });
  }

  async renderCard(request: RenderTextImageCardRequest) {
    return this.cardService.render(request);
  }

  async publish(request: PublishTextImageRequest): Promise<PublishTextImageResult> {
    const accountId = request.accountId ?? "main";
    const generatedAssets: DraftMedia[] = [];
    const media: DraftMedia[] = [...request.images];
    const hadExplicitImages = media.length > 0;

    if (request.generatedCard || media.length === 0) {
      const generatedCard = await this.cardService.render({
        card: request.generatedCard,
        text: request.text,
        title: request.title
      });

      generatedAssets.push(generatedCard.asset);

      if (!hadExplicitImages || request.generatedCardMode === "append") {
        media.push(generatedCard.asset);
      }
    }

    if (request.dryRun) {
      ensureProfileIsAvailableForPlaywright(request.platform, accountId, this.cwd);
      const draft = createDraftRecord(request, media, accountId);
      const connector = this.connectorRegistry.resolveTextImageConnector(request.platform, {
        enableSubmit: false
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

    const draft = this.publishingService.createDraft(createDraftInput(request, media, accountId));
    const connector = this.connectorRegistry.resolveTextImageConnector(request.platform, {
      enableSubmit: true,
      fallbackTimelineVerify: request.platform === "x" ? true : undefined
    });
    const usedConnector = (await connector.buildPublishPlan(draft)).connectorId;
    const publishResult = await this.publishingService.publishNow(draft.id);
    const receipt = publishResult.receipt
      ? await this.publishingService.getReceipt(publishResult.job.id).catch(() => publishResult.receipt)
      : undefined;

    return {
      draft: this.publishingService.getDraft(draft.id),
      generatedAssets,
      job: this.publishingService.getJob(publishResult.job.id),
      nextAction: publishResult.nextAction,
      receipt,
      validation: publishResult.validation,
      usedConnector
    };
  }
}
