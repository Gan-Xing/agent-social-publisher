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
import { TextImagePublishingService } from "./text-image-publisher.js";

export class ProjectUpdatePublishingService {
  private readonly cardService: SocialCardService;

  private readonly textImagePublishingService: TextImagePublishingService;

  constructor(
    private readonly cwd = process.cwd(),
    env: BrowserRuntimeEnv = process.env
  ) {
    this.cardService = new SocialCardService(cwd);
    this.textImagePublishingService = new TextImagePublishingService(cwd, env);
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
