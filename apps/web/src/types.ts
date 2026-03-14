export type MediaAssetKind = "video" | "image" | "audio" | "other";
export type IdeaEntrySource = "manual" | "telegram" | "agent";
export type PlatformId =
  | "x"
  | "tiktok"
  | "douyin"
  | "xiaohongshu"
  | "bilibili"
  | "weibo"
  | "baijiahao"
  | "wechat_official_account"
  | "wechat_channels"
  | "xueqiu";
export type ContentMode = "text_image" | "video";
export type PlatformSupportState = "ready" | "authenticated" | "implemented" | "planned";
export type ApprovalPolicy = "manual" | "auto";
export type PublishJobStatus =
  | "draft"
  | "validated"
  | "awaiting_approval"
  | "queued"
  | "running"
  | "published"
  | "partial_failure"
  | "failed"
  | "cancelled";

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

export interface IdeaEntryRecord {
  createdAt: string;
  id: string;
  linkedMediaAssetIds: string[];
  source: IdeaEntrySource;
  sourceDate: string;
  tags: string[];
  text: string;
  title?: string;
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

export interface PlatformReadinessPlanRecord {
  accountIds: string[];
  action: "none" | "bootstrap_login" | "verify_login" | "run_live_proof";
  actionSummary: string;
  authenticatedAccountIds: string[];
  blockedReason?: string;
  currentState: PlatformSupportState;
  mode: ContentMode;
  platform: PlatformId;
  readyAccountIds: string[];
  recommendedAccountId?: string;
  requiredEvidenceType?: "login_verified" | "publish_verified";
  steps: string[];
}

export interface PublishValidationResult {
  capabilityMatches: PlatformCapability[];
  draftId: string;
  errors: string[];
  ok: boolean;
}

export interface DraftPayload {
  approvalPolicy: ApprovalPolicy;
  media: Array<{
    kind: "image" | "video";
    localPath: string;
    mimeType?: string;
    durationSec?: number;
    coverImagePath?: string;
  }>;
  operatorNote?: string;
  platformOptions?: {
    bilibili?: {
      copyright?: 1 | 2;
      dynamic?: string;
      nativeScheduledFor?: string;
      source?: string;
      subtitleLan?: string;
      subtitleOpen?: boolean;
      tid?: number;
    };
  };
  tags: string[];
  targets: Array<{
    accountId?: string;
    mode: ContentMode;
    platform: PlatformId;
  }>;
  text: string;
  title?: string;
}

export interface PublishReceipt {
  auditId: string;
  jobId: string;
  results: Array<{
    accountId?: string;
    connectorId?: string;
    error?: string;
    externalId?: string;
    platform: PlatformId;
    status: "published" | "queued" | "skipped" | "failed";
    url?: string;
  }>;
  status: string;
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
    mediaKinds: Array<"image" | "video">;
    targetAccounts: string[];
    targetModes: ContentMode[];
    targetPlatforms: PlatformId[];
    textPreview: string;
    title?: string;
  };
  isDue: boolean;
  job: {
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
  };
  nextAction?: "approve_publish_job" | "run_publish_job" | "retry_publish_job" | "inspect_receipt";
  receipt?: PublishJobReceiptSummary;
}
