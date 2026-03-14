import {
  type BrowserRuntimeEnv,
  SocialCardService,
  buildProjectUpdateCardRequest,
  composeProjectUpdateText
} from "../../core/src/index.js";
import type {
  PlatformId,
  PublishProjectUpdateRequest,
  PublishProjectUpdateResult
} from "../../schemas/src/index.js";
import { TextImagePublishingService, type TextImagePublishingServiceOptions } from "./text-image-publisher.js";

export interface ProjectUpdatePublishingServiceOptions {
  cardService?: Pick<SocialCardService, "render">;
  textImagePublishingService?: Pick<TextImagePublishingService, "publish">;
  textImagePublishingOptions?: TextImagePublishingServiceOptions;
}

export class ProjectUpdatePublishingService {
  private readonly cardService: Pick<SocialCardService, "render">;

  private readonly textImagePublishingService: Pick<TextImagePublishingService, "publish">;

  constructor(
    private readonly cwd = process.cwd(),
    env: BrowserRuntimeEnv = process.env,
    options: ProjectUpdatePublishingServiceOptions = {}
  ) {
    this.cardService = options.cardService ?? new SocialCardService(cwd);
    this.textImagePublishingService =
      options.textImagePublishingService ??
      new TextImagePublishingService(cwd, env, options.textImagePublishingOptions);
  }

  async publishToPlatform(
    platform: PlatformId,
    request: PublishProjectUpdateRequest
  ): Promise<PublishProjectUpdateResult> {
    const text = composeProjectUpdateText(request);
    const card = await this.cardService.render(buildProjectUpdateCardRequest(request));
    const publish = await this.textImagePublishingService.publish({
      accountId: request.accountId,
      approvalPolicy: request.approvalPolicy,
      dryRun: request.dryRun,
      generatedCardMode: "fallback",
      images: [card.asset],
      operatorNote: request.operatorNote,
      platform,
      tags: request.tags,
      text,
      title: request.title
    });

    return {
      card,
      publish,
      text
    };
  }

  publishToX(request: PublishProjectUpdateRequest): Promise<PublishProjectUpdateResult> {
    return this.publishToPlatform("x", request);
  }
}
