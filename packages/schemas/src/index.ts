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

export const mediaAssetKinds = ["video", "image", "audio", "other"] as const;

export type MediaAssetKind = (typeof mediaAssetKinds)[number];

export interface MediaAssetRecord {
  codecName?: string;
  createdAt: string;
  durationSec?: number;
  height?: number;
  id: string;
  kind: MediaAssetKind;
  mimeType: string;
  originalFilename: string;
  sha256: string;
  sizeBytes: number;
  storedPath: string;
  updatedAt: string;
  width?: number;
}

export const ideaEntrySources = ["manual", "telegram", "agent"] as const;

export type IdeaEntrySource = (typeof ideaEntrySources)[number];

export interface IdeaEntryInput {
  linkedMediaAssetIds: string[];
  source: IdeaEntrySource;
  sourceDate: string;
  tags: string[];
  text: string;
  title?: string;
}

export interface IdeaEntryRecord extends IdeaEntryInput {
  createdAt: string;
  id: string;
  updatedAt: string;
}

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

export interface BilibiliDraftPlatformOptions {
  copyright?: 1 | 2;
  dynamic?: string;
  nativeScheduledFor?: string;
  source?: string;
  subtitleLan?: string;
  subtitleOpen?: boolean;
  tid?: number;
}

export interface DraftPlatformOptions {
  bilibili?: BilibiliDraftPlatformOptions;
}

export interface DraftInput {
  approvalPolicy: ApprovalPolicy;
  operatorNote?: string;
  platformOptions?: DraftPlatformOptions;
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

export const accountStatuses = ["discovered", "authenticated", "ready", "missing_profile"] as const;

export type AccountStatus = (typeof accountStatuses)[number];

export const platformSupportStates = ["ready", "authenticated", "implemented", "planned"] as const;

export type PlatformSupportState = (typeof platformSupportStates)[number];

export const accountEvidenceTypes = ["login_verified", "publish_verified"] as const;

export type AccountEvidenceType = (typeof accountEvidenceTypes)[number];

export interface AccountEvidenceRecord {
  accountId: string;
  createdAt: string;
  evidenceType: AccountEvidenceType;
  id: string;
  mode: ContentMode;
  note?: string;
  observedAt: string;
  platform: PlatformId;
  updatedAt: string;
  url?: string;
}

export interface RecordAccountEvidenceInput {
  accountId: string;
  evidenceType: AccountEvidenceType;
  mode: ContentMode;
  note?: string;
  observedAt?: string;
  platform: PlatformId;
  url?: string;
}

export const bilibiliAuthSources = ["browser_profile", "qr_login"] as const;

export type BilibiliAuthSource = (typeof bilibiliAuthSources)[number];

export const bilibiliQrLoginStatuses = ["pending", "scanned", "confirmed", "expired", "failed"] as const;

export type BilibiliQrLoginStatus = (typeof bilibiliQrLoginStatuses)[number];

export interface BilibiliAuthCredentialRecord {
  accountId: string;
  cookieNames: string[];
  createdAt: string;
  expiresAt?: string;
  hasAccessToken: boolean;
  id: string;
  platform: "bilibili";
  source: BilibiliAuthSource;
  updatedAt: string;
}

export interface BilibiliQrLoginSessionRecord {
  accountId: string;
  createdAt: string;
  expiresAt?: string;
  id: string;
  lastError?: string;
  lastPollAt?: string;
  platform: "bilibili";
  qrUrl: string;
  status: BilibiliQrLoginStatus;
  updatedAt: string;
}

export interface StartBilibiliQrLoginRequest {
  accountId?: string;
}

export interface FinishBilibiliQrLoginRequest {
  sessionId: string;
  waitSeconds?: number;
}

export interface AccountRecord {
  accountId: string;
  authenticatedModes: ContentMode[];
  createdAt: string;
  id: string;
  lastEvidenceAt?: string;
  lastPublishedAt?: string;
  lastReceiptJobId?: string;
  lastSeenAt?: string;
  platform: PlatformId;
  profileId: string;
  profilePath: string;
  readyModes: ContentMode[];
  source: "login_session" | "profile_scan";
  status: AccountStatus;
  updatedAt: string;
}

export interface PlatformInventoryRecord {
  accountIds: string[];
  authenticatedAccountIds: string[];
  authenticatedModes: ContentMode[];
  blockedReason?: string;
  capabilities: PlatformCapability;
  implementedModes: ContentMode[];
  platform: PlatformId;
  readyAccountIds: string[];
  readyModes: ContentMode[];
  supportState: PlatformSupportState;
}

export const readinessActionKinds = ["none", "bootstrap_login", "verify_login", "run_live_proof"] as const;

export type ReadinessActionKind = (typeof readinessActionKinds)[number];

export interface PlatformReadinessPlanRecord {
  accountIds: string[];
  action: ReadinessActionKind;
  actionSummary: string;
  authenticatedAccountIds: string[];
  blockedReason?: string;
  currentState: PlatformSupportState;
  mode: ContentMode;
  platform: PlatformId;
  readyAccountIds: string[];
  recommendedAccountId?: string;
  requiredEvidenceType?: AccountEvidenceType;
  steps: string[];
}

export const preflightCheckStatuses = ["ok", "warn", "error"] as const;

export type PreflightCheckStatus = (typeof preflightCheckStatuses)[number];

export interface PreflightCheckItem {
  details?: string[];
  key: string;
  message: string;
  status: PreflightCheckStatus;
}

export interface ManagedLoginSessionRecord {
  display?: string;
  entryUrl?: string;
  novncUrl?: string;
  platform: PlatformId;
  profileId: string;
  sessionDir: string;
  state: "active" | "stale";
}

export interface WorkerReadinessRecord {
  serviceActive: boolean;
  serviceInstalled: boolean;
  serviceUnit: string;
  systemctlAvailable: boolean;
  timerActive: boolean;
  timerInstalled: boolean;
  timerUnit: string;
}

export interface DesktopReadinessRecord {
  browserExecutableExists: boolean;
  browserExecutablePath?: string;
  headless: boolean;
  novncLocalUrl: string;
  novncServiceActive: boolean;
  novncServiceInstalled: boolean;
  novncServiceUnit: string;
  runtimeMode: BrowserRuntimeMode;
  systemctlAvailable: boolean;
  vncDisplay: string;
  vncServiceActive: boolean;
  vncServiceInstalled: boolean;
  vncServiceUnit: string;
}

export interface QueueReadinessRecord {
  awaitingApprovalCount: number;
  dueQueuedCount: number;
  failedCount: number;
  queuedCount: number;
  runningCount: number;
  totalCount: number;
}

export interface FailedJobDigestRecord {
  canRetry: boolean;
  jobId: string;
  lastError?: string;
  targetPlatforms: PlatformId[];
  textPreview: string;
  title?: string;
  updatedAt: string;
}

export interface ListPublishJobsInput {
  limit: number;
  status?: PublishJobStatus;
}

export interface PublishJobReceiptSummary {
  auditId: string;
  failedCount: number;
  primaryUrl?: string;
  publishedCount: number;
  queuedCount: number;
  skippedCount: number;
  status: PublishJobStatus;
}

export interface PublishJobOverview {
  canCancel: boolean;
  canRetry: boolean;
  draft: {
    approvalPolicy: ApprovalPolicy;
    mediaKinds: Array<DraftMedia["kind"]>;
    targetAccounts: string[];
    targetModes: ContentMode[];
    targetPlatforms: PlatformId[];
    textPreview: string;
    title?: string;
  };
  isDue: boolean;
  job: PublishJobRecord;
  nextAction?: "approve_publish_job" | "run_publish_job" | "retry_publish_job" | "inspect_receipt";
  receipt?: PublishJobReceiptSummary;
}

export interface PreflightReport {
  activeLoginSessions: ManagedLoginSessionRecord[];
  checks: PreflightCheckItem[];
  desktop: DesktopReadinessRecord;
  evidenceCount: number;
  generatedAt: string;
  nextActions: string[];
  queue: QueueReadinessRecord;
  recentFailedJobs: FailedJobDigestRecord[];
  runtime: {
    dataRoot: string;
    databaseExists: boolean;
    databasePath: string;
    profileRoot: string;
    runtimeRoot: string;
    store: "memory" | "sqlite";
  };
  summary: {
    accountStatusCounts: Record<AccountStatus, number>;
    checkStatusCounts: Record<PreflightCheckStatus, number>;
    platformSupportStateCounts: Record<PlatformSupportState, number>;
  };
  worker: WorkerReadinessRecord;
}

export interface PublishValidationResult {
  capabilityMatches: PlatformCapability[];
  draftId: string;
  errors: string[];
  ok: boolean;
}

export interface PublishJobRecord {
  attemptCount: number;
  completedAt?: string;
  createdAt: string;
  draftId: string;
  id: string;
  idempotencyKey: string;
  lastAttemptAt?: string;
  lastError?: string;
  requiresApproval: boolean;
  retryOfJobId?: string;
  scheduledFor?: string;
  startedAt?: string;
  status: PublishJobStatus;
  targetCount: number;
  updatedAt: string;
}

export interface PublishResult {
  accountId?: string;
  connectorId?: string;
  error?: string;
  externalId?: string;
  platform: PlatformId;
  status: "published" | "queued" | "skipped" | "failed";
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
  job?: PublishJobRecord;
  nextAction?: "approve_publish_job";
  receipt?: PublishReceipt;
  usedConnector: string;
  validation?: PublishValidationResult;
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

function optionalBoolean(value: unknown, fieldName: string): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean`);
  }

  return value;
}

function optionalPositiveInteger(value: unknown, fieldName: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return value;
}

function parsePositiveInteger(value: unknown, fieldName: string, fallback: number): number {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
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

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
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
  const scheduledFor = optionalString(target.scheduledFor, `${fieldName}.scheduledFor`);
  if (scheduledFor) {
    const parsed = new Date(scheduledFor);
    if (Number.isNaN(parsed.valueOf())) {
      throw new Error(`${fieldName}.scheduledFor must be a valid datetime string`);
    }
  }
  return {
    accountId: optionalString(target.accountId, `${fieldName}.accountId`),
    mode: parseContentMode(target.mode, `${fieldName}.mode`),
    platform: parsePlatformId(target.platform, `${fieldName}.platform`),
    scheduledFor
  };
}

function parseBilibiliDraftPlatformOptions(
  value: unknown,
  fieldName = "platformOptions.bilibili"
): BilibiliDraftPlatformOptions | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const options = expectPlainObject(value, fieldName);
  const copyright = options.copyright === undefined ? undefined : optionalPositiveInteger(options.copyright, `${fieldName}.copyright`);
  if (copyright !== undefined && copyright !== 1 && copyright !== 2) {
    throw new Error(`${fieldName}.copyright must be 1 or 2`);
  }

  const nativeScheduledFor = optionalString(options.nativeScheduledFor, `${fieldName}.nativeScheduledFor`);
  if (nativeScheduledFor) {
    const parsed = new Date(nativeScheduledFor);
    if (Number.isNaN(parsed.valueOf())) {
      throw new Error(`${fieldName}.nativeScheduledFor must be a valid datetime string`);
    }
  }

  const source = optionalString(options.source, `${fieldName}.source`);
  if (source && copyright !== 2) {
    throw new Error(`${fieldName}.source requires ${fieldName}.copyright=2`);
  }

  if (copyright === 2 && !source) {
    throw new Error(`${fieldName}.copyright=2 requires ${fieldName}.source`);
  }

  return {
    copyright,
    dynamic: optionalString(options.dynamic, `${fieldName}.dynamic`),
    nativeScheduledFor,
    source,
    subtitleLan: optionalString(options.subtitleLan, `${fieldName}.subtitleLan`),
    subtitleOpen: optionalBoolean(options.subtitleOpen, `${fieldName}.subtitleOpen`),
    tid: optionalPositiveInteger(options.tid, `${fieldName}.tid`)
  };
}

function parseDraftPlatformOptions(value: unknown, fieldName = "platformOptions"): DraftPlatformOptions | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const options = expectPlainObject(value, fieldName);
  const bilibili = parseBilibiliDraftPlatformOptions(options.bilibili, `${fieldName}.bilibili`);
  if (!bilibili) {
    return undefined;
  }

  return {
    bilibili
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
    platformOptions: parseDraftPlatformOptions(draft.platformOptions, "platformOptions"),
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

export function parseCreateIdeaEntryRequest(value: unknown): IdeaEntryInput {
  const request = expectPlainObject(value, "request");
  const sourceDate = optionalString(request.sourceDate, "sourceDate") ?? todayUtcDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
    throw new Error("sourceDate must use YYYY-MM-DD format");
  }
  const parsedSourceDate = new Date(`${sourceDate}T00:00:00.000Z`);
  if (Number.isNaN(parsedSourceDate.valueOf()) || parsedSourceDate.toISOString().slice(0, 10) !== sourceDate) {
    throw new Error("sourceDate must be a valid UTC date");
  }

  return {
    linkedMediaAssetIds: expectStringArray(request.linkedMediaAssetIds, "linkedMediaAssetIds"),
    source:
      request.source === undefined || request.source === null
        ? "manual"
        : parseEnumValue(request.source, "source", ideaEntrySources),
    sourceDate,
    tags: expectStringArray(request.tags, "tags"),
    text: expectString(request.text, "text"),
    title: optionalString(request.title, "title")
  };
}

export function parseRecordAccountEvidenceRequest(value: unknown): RecordAccountEvidenceInput {
  const request = expectPlainObject(value, "request");
  const observedAt = optionalString(request.observedAt, "observedAt");

  if (observedAt) {
    const parsed = new Date(observedAt);
    if (Number.isNaN(parsed.valueOf())) {
      throw new Error("observedAt must be a valid datetime string");
    }
  }

  return {
    accountId: expectString(request.accountId, "accountId"),
    evidenceType: parseEnumValue(request.evidenceType, "evidenceType", accountEvidenceTypes),
    mode: parseContentMode(request.mode, "mode"),
    note: optionalString(request.note, "note"),
    observedAt,
    platform: parsePlatformId(request.platform, "platform"),
    url: optionalString(request.url, "url")
  };
}

export function parseStartBilibiliQrLoginRequest(value: unknown): StartBilibiliQrLoginRequest {
  const request = expectPlainObject(value, "request");

  return {
    accountId: optionalString(request.accountId, "accountId")
  };
}

export function parseFinishBilibiliQrLoginRequest(value: unknown): FinishBilibiliQrLoginRequest {
  const request = expectPlainObject(value, "request");

  return {
    sessionId: expectString(request.sessionId, "sessionId"),
    waitSeconds:
      request.waitSeconds === undefined || request.waitSeconds === null
        ? undefined
        : parsePositiveInteger(request.waitSeconds, "waitSeconds", 180)
  };
}

export function parseListPublishJobsRequest(value: unknown): ListPublishJobsInput {
  const request = expectPlainObject(value, "request");

  return {
    limit: parsePositiveInteger(request.limit, "limit", 20),
    status:
      request.status === undefined || request.status === null
        ? undefined
        : parseEnumValue(request.status, "status", jobStatuses)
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
      platformOptions: {
        type: "object",
        additionalProperties: false,
        properties: {
          bilibili: {
            type: "object",
            additionalProperties: false,
            properties: {
              copyright: { type: "integer" },
              dynamic: { type: "string" },
              nativeScheduledFor: { type: "string" },
              source: { type: "string" },
              subtitleLan: { type: "string" },
              subtitleOpen: { type: "boolean" },
              tid: { type: "integer" }
            }
          }
        }
      },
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
  cancel_publish_job: {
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
  retry_publish_job: {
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
  list_accounts: {
    type: "object",
    additionalProperties: false,
    properties: {}
  },
  list_platform_readiness_plan: {
    type: "object",
    additionalProperties: false,
    properties: {}
  },
  list_publish_jobs: {
    type: "object",
    additionalProperties: false,
    properties: {
      limit: { type: "integer" },
      status: {
        type: "string",
        enum: jobStatuses
      }
    }
  },
  run_preflight_check: {
    type: "object",
    additionalProperties: false,
    properties: {}
  },
  list_account_evidence: {
    type: "object",
    additionalProperties: false,
    properties: {}
  },
  start_bilibili_qr_login: {
    type: "object",
    additionalProperties: false,
    properties: {
      accountId: { type: "string" }
    }
  },
  finish_bilibili_qr_login: {
    type: "object",
    additionalProperties: false,
    required: ["sessionId"],
    properties: {
      sessionId: { type: "string" },
      waitSeconds: { type: "integer" }
    }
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
  run_publish_job: {
    type: "object",
    additionalProperties: false,
    required: ["jobId"],
    properties: {
      force: { type: "boolean" },
      jobId: { type: "string" }
    }
  },
  schedule_publish: {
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
  record_account_evidence: {
    type: "object",
    additionalProperties: false,
    required: ["platform", "accountId", "mode", "evidenceType"],
    properties: {
      accountId: { type: "string" },
      evidenceType: {
        type: "string",
        enum: accountEvidenceTypes
      },
      mode: {
        type: "string",
        enum: contentModes
      },
      note: { type: "string" },
      observedAt: { type: "string" },
      platform: {
        type: "string",
        enum: platformIds
      },
      url: { type: "string" }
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
