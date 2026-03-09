export const platformIds = [
  "x",
  "tiktok",
  "douyin",
  "xiaohongshu",
  "bilibili",
  "weibo",
  "baijiahao",
  "wechat_official_account",
  "wechat_channels",
  "xueqiu"
] as const;

export type PlatformId = (typeof platformIds)[number];

export const contentModes = ["text_image", "video"] as const;

export type ContentMode = (typeof contentModes)[number];

export const approvalPolicies = ["manual", "auto"] as const;

export type ApprovalPolicy = (typeof approvalPolicies)[number];

export const draftStatuses = ["draft", "validated", "scheduled", "published", "failed"] as const;

export type DraftStatus = (typeof draftStatuses)[number];

export const jobStatuses = [
  "draft",
  "validated",
  "awaiting_approval",
  "queued",
  "running",
  "published",
  "partial_failure",
  "failed",
  "cancelled"
] as const;

export type PublishJobStatus = (typeof jobStatuses)[number];

export type JsonSchema = {
  additionalProperties?: boolean;
  description?: string;
  enum?: readonly string[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  type: "array" | "boolean" | "integer" | "number" | "object" | "string";
};

export interface DraftMedia {
  kind: "image" | "video";
  alt?: string;
  coverImagePath?: string;
  durationSec?: number;
  localPath?: string;
  mimeType?: string;
  url?: string;
}

export interface PublishTarget {
  accountId?: string;
  mode: ContentMode;
  platform: PlatformId;
  scheduledFor?: string;
}

export interface DraftInput {
  approvalPolicy: ApprovalPolicy;
  operatorNote?: string;
  tags: string[];
  targets: PublishTarget[];
  text: string;
  title?: string;
  media: DraftMedia[];
}

export interface DraftRecord extends DraftInput {
  createdAt: string;
  id: string;
  status: DraftStatus;
  updatedAt: string;
}

export interface PlatformCapability {
  maxImages?: number;
  maxVideoDurationSec?: number;
  notes: string[];
  platform: PlatformId;
  supportsApprovalGate: boolean;
  supportedModes: ContentMode[];
}

export interface PublishValidationResult {
  capabilityMatches: PlatformCapability[];
  draftId: string;
  errors: string[];
  ok: boolean;
}

export interface PublishJobRecord {
  createdAt: string;
  draftId: string;
  id: string;
  idempotencyKey: string;
  requiresApproval: boolean;
  status: PublishJobStatus;
  targetCount: number;
  updatedAt: string;
}

export interface PublishResult {
  externalId?: string;
  platform: PlatformId;
  status: "published" | "queued" | "skipped";
  url?: string;
}

export interface PublishReceipt {
  auditId: string;
  jobId: string;
  results: PublishResult[];
  status: PublishJobStatus;
}

export const generatedCardModes = ["fallback", "append"] as const;

export type GeneratedCardMode = (typeof generatedCardModes)[number];

export const socialCardLayouts = ["landscape", "portrait"] as const;

export type SocialCardLayout = (typeof socialCardLayouts)[number];

export const socialCardThemes = ["default", "soft_post"] as const;

export type SocialCardTheme = (typeof socialCardThemes)[number];

export interface SocialCardInput {
  bullets?: string[];
  eyebrow?: string;
  footer?: string;
  layout?: SocialCardLayout;
  outputPath?: string;
  subtitle?: string;
  theme?: SocialCardTheme;
  title?: string;
}

export interface ResolvedSocialCardSpec {
  bullets: string[];
  eyebrow?: string;
  footer?: string;
  height: number;
  layout: SocialCardLayout;
  outputPath: string;
  subtitle?: string;
  theme: SocialCardTheme;
  title: string;
  width: number;
}

export interface PlatformLoginRequest {
  accountId?: string;
  platform: PlatformId;
  startUrl?: string;
}

export interface PlatformLoginSessionInfo {
  accountId: string;
  browserExecutablePath?: string;
  display: string;
  launched: boolean;
  platform: PlatformId;
  profileId: string;
  profilePath: string;
  remoteDesktopUrl: string;
  startUrl: string;
}

export interface RenderTextImageCardRequest {
  card?: SocialCardInput;
  outputPath?: string;
  text: string;
  title?: string;
}

export interface RenderTextImageCardResult {
  asset: DraftMedia;
  spec: ResolvedSocialCardSpec;
}

export interface PublishTextImageRequest {
  accountId?: string;
  approvalPolicy: ApprovalPolicy;
  dryRun: boolean;
  generatedCard?: SocialCardInput;
  generatedCardMode: GeneratedCardMode;
  images: DraftMedia[];
  operatorNote?: string;
  platform: PlatformId;
  tags: string[];
  text: string;
  title?: string;
}

export interface PublishTextImageResult {
  draft: DraftRecord;
  generatedAssets: DraftMedia[];
  receipt: PublishReceipt;
  usedConnector: string;
}

export interface PublishProjectUpdateRequest {
  accountId?: string;
  approvalPolicy: ApprovalPolicy;
  bullets: string[];
  card?: SocialCardInput;
  dryRun: boolean;
  hashtags: string[];
  operatorNote?: string;
  summary: string;
  tags: string[];
  title: string;
}

export interface PublishProjectUpdateResult {
  card: RenderTextImageCardResult;
  publish: PublishTextImageResult;
  text: string;
}

export const browserEngines = ["chromium", "firefox", "webkit"] as const;

export type BrowserEngine = (typeof browserEngines)[number];

export const browserRuntimeModes = ["managed_persistent", "extension_bridge"] as const;

export type BrowserRuntimeMode = (typeof browserRuntimeModes)[number];

export const browserChannels = ["chrome", "msedge", "chromium", "firefox"] as const;

export type BrowserChannel = (typeof browserChannels)[number];

export interface BrowserRuntimeConfig {
  browserChannel?: BrowserChannel;
  browserExecutablePath?: string;
  connectTimeoutMs: number;
  engine: BrowserEngine;
  extensionId?: string;
  headless: boolean;
  launchArgs: string[];
  profileRoot: string;
  proxyProfile?: string;
  runtimeMode: BrowserRuntimeMode;
}

export interface BrowserProfile {
  accountKey: string;
  directoryPath: string;
  platform: PlatformId;
  profileId: string;
}

export interface BrowserLeaseRequest {
  accountKey: string;
  platform: PlatformId;
  preferredProfileId?: string;
  runtimeMode?: BrowserRuntimeMode;
  writeAccess: boolean;
}

export interface BrowserPageLease {
  close(): Promise<void>;
  currentUrl(): Promise<string>;
  goto(url: string): Promise<void>;
  pageId: string;
  run<T>(handler: (pageHandle: unknown) => Promise<T>): Promise<T>;
  sessionId: string;
  title(): Promise<string>;
  url: string;
}

export interface BrowserSessionLease {
  openPage(url: string): Promise<BrowserPageLease>;
  profile: BrowserProfile;
  release(): Promise<void>;
  runtimeConfig: BrowserRuntimeConfig;
  runtimeMode: BrowserRuntimeMode;
  sessionId: string;
}

export interface BrowserSessionSnapshot {
  openedPageCount: number;
  profile: BrowserProfile;
  runtimeMode: BrowserRuntimeMode;
  sessionId: string;
  writeAccess: boolean;
}

export interface BrowserPublishPlan {
  accountKey: string;
  connectorId: string;
  entryUrl: string;
  platform: PlatformId;
  profileId: string;
  runtimeMode: BrowserRuntimeMode;
  steps: string[];
}

type PlainObject = Record<string, unknown>;

const capabilityCatalog: Record<PlatformId, PlatformCapability> = {
  x: {
    platform: "x",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 4,
    maxVideoDurationSec: 140,
    notes: ["API-first candidate for global distribution."]
  },
  tiktok: {
    platform: "tiktok",
    supportedModes: ["video"],
    supportsApprovalGate: true,
    maxVideoDurationSec: 600,
    notes: ["Short-video first.", "Official API path should be preferred when possible."]
  },
  douyin: {
    platform: "douyin",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 18,
    maxVideoDurationSec: 900,
    notes: ["Automation-first connector is likely required for V0."]
  },
  xiaohongshu: {
    platform: "xiaohongshu",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 18,
    maxVideoDurationSec: 900,
    notes: ["Strong candidate for browser automation or extension bridge."]
  },
  bilibili: {
    platform: "bilibili",
    supportedModes: ["video"],
    supportsApprovalGate: true,
    maxVideoDurationSec: 21600,
    notes: ["Video-first distribution.", "Browser automation is likely the first connector path."]
  },
  weibo: {
    platform: "weibo",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 18,
    maxVideoDurationSec: 900,
    notes: ["Account type may affect the preferred connector path."]
  },
  baijiahao: {
    platform: "baijiahao",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 18,
    maxVideoDurationSec: 3600,
    notes: ["Automation-first candidate."]
  },
  wechat_official_account: {
    platform: "wechat_official_account",
    supportedModes: ["text_image"],
    supportsApprovalGate: true,
    maxImages: 10,
    notes: ["Long-form content path may diverge later from short-form publishing."]
  },
  wechat_channels: {
    platform: "wechat_channels",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 9,
    maxVideoDurationSec: 1800,
    notes: ["Automation-first connector is likely required."]
  },
  xueqiu: {
    platform: "xueqiu",
    supportedModes: ["text_image", "video"],
    supportsApprovalGate: true,
    maxImages: 9,
    maxVideoDurationSec: 900,
    notes: ["Optional priority outside finance-focused workflows."]
  }
};

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectPlainObject(value: unknown, fieldName: string): PlainObject {
  if (!isPlainObject(value)) {
    throw new Error(`${fieldName} must be an object`);
  }
  return value;
}

function expectString(value: unknown, fieldName: string): string {
  if (typeof value !== "string") {
    throw new Error(`${fieldName} must be a string`);
  }

  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${fieldName} must not be empty`);
  }

  return trimmed;
}

function optionalString(value: unknown, fieldName: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return expectString(value, fieldName);
}

function optionalNumber(value: unknown, fieldName: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "number" || Number.isNaN(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative number`);
  }

  return value;
}

function parseBoolean(value: unknown, fieldName: string, fallback: boolean): boolean {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean`);
  }

  return value;
}

function parseEnumValue<const T extends readonly string[]>(
  value: unknown,
  fieldName: string,
  allowedValues: T
): T[number] {
  const parsed = expectString(value, fieldName);
  if (!allowedValues.includes(parsed)) {
    throw new Error(`${fieldName} must be one of: ${allowedValues.join(", ")}`);
  }

  return parsed as T[number];
}

function expectStringArray(value: unknown, fieldName: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`${fieldName} must be an array`);
  }

  return value.map((item, index) => expectString(item, `${fieldName}[${index}]`));
}

export function parsePlatformId(value: unknown, fieldName = "platform"): PlatformId {
  const platform = expectString(value, fieldName);
  if (!platformIds.includes(platform as PlatformId)) {
    throw new Error(`${fieldName} must be one of: ${platformIds.join(", ")}`);
  }
  return platform as PlatformId;
}

export function parseContentMode(value: unknown, fieldName = "mode"): ContentMode {
  const mode = expectString(value, fieldName);
  if (!contentModes.includes(mode as ContentMode)) {
    throw new Error(`${fieldName} must be one of: ${contentModes.join(", ")}`);
  }
  return mode as ContentMode;
}

export function parseApprovalPolicy(value: unknown, fieldName = "approvalPolicy"): ApprovalPolicy {
  if (value === undefined || value === null) {
    return "manual";
  }

  const policy = expectString(value, fieldName);
  if (!approvalPolicies.includes(policy as ApprovalPolicy)) {
    throw new Error(`${fieldName} must be one of: ${approvalPolicies.join(", ")}`);
  }
  return policy as ApprovalPolicy;
}

export function parseGeneratedCardMode(
  value: unknown,
  fieldName = "generatedCardMode"
): GeneratedCardMode {
  if (value === undefined || value === null) {
    return "fallback";
  }

  const mode = expectString(value, fieldName);
  if (!generatedCardModes.includes(mode as GeneratedCardMode)) {
    throw new Error(`${fieldName} must be one of: ${generatedCardModes.join(", ")}`);
  }

  return mode as GeneratedCardMode;
}

export function parseDraftMedia(value: unknown, fieldName = "media item"): DraftMedia {
  const media = expectPlainObject(value, fieldName);
  const kind = expectString(media.kind, `${fieldName}.kind`);
  if (kind !== "image" && kind !== "video") {
    throw new Error(`${fieldName}.kind must be image or video`);
  }

  const localPath = optionalString(media.localPath, `${fieldName}.localPath`);
  const url = optionalString(media.url, `${fieldName}.url`);
  if (!localPath && !url) {
    throw new Error(`${fieldName} must include localPath or url`);
  }

  return {
    kind,
    alt: optionalString(media.alt, `${fieldName}.alt`),
    coverImagePath: optionalString(media.coverImagePath, `${fieldName}.coverImagePath`),
    durationSec: optionalNumber(media.durationSec, `${fieldName}.durationSec`),
    localPath,
    mimeType: optionalString(media.mimeType, `${fieldName}.mimeType`),
    url
  };
}

export function parseImageDraftMedia(value: unknown, fieldName = "image"): DraftMedia {
  const media = parseDraftMedia(value, fieldName);
  if (media.kind !== "image") {
    throw new Error(`${fieldName}.kind must be image for text-image publishing`);
  }

  return media;
}

export function parsePublishTarget(value: unknown, fieldName = "target"): PublishTarget {
  const target = expectPlainObject(value, fieldName);
  return {
    accountId: optionalString(target.accountId, `${fieldName}.accountId`),
    mode: parseContentMode(target.mode, `${fieldName}.mode`),
    platform: parsePlatformId(target.platform, `${fieldName}.platform`),
    scheduledFor: optionalString(target.scheduledFor, `${fieldName}.scheduledFor`)
  };
}

export function parseDraftInput(value: unknown): DraftInput {
  const draft = expectPlainObject(value, "draft");
  const text = expectString(draft.text, "text");

  const media = Array.isArray(draft.media)
    ? draft.media.map((item, index) => parseDraftMedia(item, `media[${index}]`))
    : [];

  if (!Array.isArray(draft.targets) || draft.targets.length === 0) {
    throw new Error("targets must be a non-empty array");
  }

  const targets = draft.targets.map((item, index) => parsePublishTarget(item, `targets[${index}]`));

  return {
    approvalPolicy: parseApprovalPolicy(draft.approvalPolicy),
    operatorNote: optionalString(draft.operatorNote, "operatorNote"),
    tags: expectStringArray(draft.tags, "tags"),
    targets,
    text,
    title: optionalString(draft.title, "title"),
    media
  };
}

export function parseSocialCardInput(value: unknown, fieldName = "card"): SocialCardInput | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const card = expectPlainObject(value, fieldName);

  return {
    bullets: card.bullets === undefined ? undefined : expectStringArray(card.bullets, `${fieldName}.bullets`),
    eyebrow: optionalString(card.eyebrow, `${fieldName}.eyebrow`),
    footer: optionalString(card.footer, `${fieldName}.footer`),
    layout:
      card.layout === undefined || card.layout === null
        ? undefined
        : parseEnumValue(card.layout, `${fieldName}.layout`, socialCardLayouts),
    outputPath: optionalString(card.outputPath, `${fieldName}.outputPath`),
    subtitle: optionalString(card.subtitle, `${fieldName}.subtitle`),
    theme:
      card.theme === undefined || card.theme === null
        ? undefined
        : parseEnumValue(card.theme, `${fieldName}.theme`, socialCardThemes),
    title: optionalString(card.title, `${fieldName}.title`)
  };
}

export function parsePlatformLoginRequest(value: unknown): PlatformLoginRequest {
  const request = expectPlainObject(value, "request");

  return {
    accountId: optionalString(request.accountId, "accountId"),
    platform: parsePlatformId(request.platform, "platform"),
    startUrl: optionalString(request.startUrl, "startUrl")
  };
}

export function parseRenderTextImageCardRequest(value: unknown): RenderTextImageCardRequest {
  const request = expectPlainObject(value, "request");

  return {
    card: parseSocialCardInput(request.card, "card"),
    outputPath: optionalString(request.outputPath, "outputPath"),
    text: expectString(request.text, "text"),
    title: optionalString(request.title, "title")
  };
}

export function parsePublishTextImageRequest(value: unknown): PublishTextImageRequest {
  const request = expectPlainObject(value, "request");
  const images = Array.isArray(request.images)
    ? request.images.map((item, index) => parseImageDraftMedia(item, `images[${index}]`))
    : [];

  return {
    accountId: optionalString(request.accountId, "accountId"),
    approvalPolicy: parseApprovalPolicy(request.approvalPolicy),
    dryRun: parseBoolean(request.dryRun, "dryRun", false),
    generatedCard: parseSocialCardInput(request.generatedCard, "generatedCard"),
    generatedCardMode: parseGeneratedCardMode(request.generatedCardMode),
    images,
    operatorNote: optionalString(request.operatorNote, "operatorNote"),
    platform: parsePlatformId(request.platform, "platform"),
    tags: expectStringArray(request.tags, "tags"),
    text: expectString(request.text, "text"),
    title: optionalString(request.title, "title")
  };
}

export function parsePublishProjectUpdateRequest(value: unknown): PublishProjectUpdateRequest {
  const request = expectPlainObject(value, "request");

  return {
    accountId: optionalString(request.accountId, "accountId"),
    approvalPolicy: parseApprovalPolicy(request.approvalPolicy),
    bullets: expectStringArray(request.bullets, "bullets"),
    card: parseSocialCardInput(request.card, "card"),
    dryRun: parseBoolean(request.dryRun, "dryRun", false),
    hashtags: expectStringArray(request.hashtags, "hashtags"),
    operatorNote: optionalString(request.operatorNote, "operatorNote"),
    summary: expectString(request.summary, "summary"),
    tags: expectStringArray(request.tags, "tags"),
    title: expectString(request.title, "title")
  };
}

export function getPlatformCapabilities(): PlatformCapability[] {
  return platformIds.map((platform) => capabilityCatalog[platform]);
}

export function buildDraftToolInputSchema(): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["text", "targets"],
    properties: {
      approvalPolicy: {
        type: "string",
        enum: approvalPolicies
      },
      media: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["kind"],
          properties: {
            alt: { type: "string" },
            coverImagePath: { type: "string" },
            durationSec: { type: "number" },
            kind: {
              type: "string",
              enum: ["image", "video"]
            },
            localPath: { type: "string" },
            mimeType: { type: "string" },
            url: { type: "string" }
          }
        }
      },
      operatorNote: { type: "string" },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      targets: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["platform", "mode"],
          properties: {
            accountId: { type: "string" },
            mode: {
              type: "string",
              enum: contentModes
            },
            platform: {
              type: "string",
              enum: platformIds
            },
            scheduledFor: { type: "string" }
          }
        }
      },
      text: { type: "string" },
      title: { type: "string" }
    }
  };
}

function buildImageMediaToolSchema(): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["kind"],
    properties: {
      alt: { type: "string" },
      kind: {
        type: "string",
        enum: ["image"]
      },
      localPath: { type: "string" },
      mimeType: { type: "string" },
      url: { type: "string" }
    }
  };
}

function buildSocialCardToolSchema(): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      bullets: {
        type: "array",
        items: { type: "string" }
      },
      eyebrow: { type: "string" },
      footer: { type: "string" },
      layout: {
        type: "string",
        enum: socialCardLayouts
      },
      outputPath: { type: "string" },
      subtitle: { type: "string" },
      theme: {
        type: "string",
        enum: socialCardThemes
      },
      title: { type: "string" }
    }
  };
}

export const toolInputSchemas = {
  approve_publish_job: {
    type: "object",
    additionalProperties: false,
    required: ["jobId"],
    properties: {
      jobId: { type: "string" }
    }
  },
  create_draft: buildDraftToolInputSchema(),
  get_publish_receipt: {
    type: "object",
    additionalProperties: false,
    required: ["jobId"],
    properties: {
      jobId: { type: "string" }
    }
  },
  get_publish_status: {
    type: "object",
    additionalProperties: false,
    required: ["jobId"],
    properties: {
      jobId: { type: "string" }
    }
  },
  list_platform_capabilities: {
    type: "object",
    additionalProperties: false,
    properties: {}
  },
  open_platform_login_page: {
    type: "object",
    additionalProperties: false,
    required: ["platform"],
    properties: {
      accountId: { type: "string" },
      platform: {
        type: "string",
        enum: platformIds
      },
      startUrl: { type: "string" }
    }
  },
  publish_now: {
    type: "object",
    additionalProperties: false,
    required: ["draftId"],
    properties: {
      draftId: { type: "string" }
    }
  },
  publish_project_update_to_x: {
    type: "object",
    additionalProperties: false,
    required: ["title", "summary"],
    properties: {
      accountId: { type: "string" },
      approvalPolicy: {
        type: "string",
        enum: approvalPolicies
      },
      bullets: {
        type: "array",
        items: { type: "string" }
      },
      card: buildSocialCardToolSchema(),
      dryRun: { type: "boolean" },
      hashtags: {
        type: "array",
        items: { type: "string" }
      },
      operatorNote: { type: "string" },
      summary: { type: "string" },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      title: { type: "string" }
    }
  },
  publish_text_image_post: {
    type: "object",
    additionalProperties: false,
    required: ["platform", "text"],
    properties: {
      accountId: { type: "string" },
      approvalPolicy: {
        type: "string",
        enum: approvalPolicies
      },
      dryRun: { type: "boolean" },
      generatedCard: buildSocialCardToolSchema(),
      generatedCardMode: {
        type: "string",
        enum: generatedCardModes
      },
      images: {
        type: "array",
        items: buildImageMediaToolSchema()
      },
      operatorNote: { type: "string" },
      platform: {
        type: "string",
        enum: platformIds
      },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      text: { type: "string" },
      title: { type: "string" }
    }
  },
  render_text_image_card: {
    type: "object",
    additionalProperties: false,
    required: ["text"],
    properties: {
      card: buildSocialCardToolSchema(),
      outputPath: { type: "string" },
      text: { type: "string" },
      title: { type: "string" }
    }
  },
  validate_publish_targets: {
    type: "object",
    additionalProperties: false,
    required: ["draftId"],
    properties: {
      draftId: { type: "string" }
    }
  }
} satisfies Record<string, JsonSchema>;
