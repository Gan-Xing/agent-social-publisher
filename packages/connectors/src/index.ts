import type {
  BrowserPublishPlan,
  DraftRecord,
  PlatformCapability,
  PlatformId,
  PublishReceipt
} from "../../schemas/src/index.js";

export interface ConnectorValidationResult {
  errors: string[];
  ok: boolean;
}

export interface PlatformConnector {
  id: PlatformId;
  getCapabilities(): PlatformCapability;
  publish(draft: DraftRecord): Promise<PublishReceipt>;
  validate(draft: DraftRecord): Promise<ConnectorValidationResult>;
}

export interface BrowserAutomationConnector extends PlatformConnector {
  buildPublishPlan(draft: DraftRecord): Promise<BrowserPublishPlan>;
}

export const plannedConnectorKinds = [
  "official_api",
  "browser_automation",
  "extension_bridge"
] as const;

export type PlannedConnectorKind = (typeof plannedConnectorKinds)[number];

export { BaijiahaoBrowserConnector } from "./baijiahao/browser.js";
export { BilibiliBrowserConnector } from "./bilibili/browser.js";
export { ConnectorRegistry } from "./registry.js";
export { DouyinBrowserConnector } from "./douyin/browser.js";
export { ProjectUpdatePublishingService } from "./project-update-publisher.js";
export { StoredDraftPublishingService } from "./stored-draft-publisher.js";
export { TextImagePublishingService } from "./text-image-publisher.js";
export { TiktokBrowserConnector } from "./tiktok/browser.js";
export { WechatOfficialAccountBrowserConnector } from "./wechat-official-account/browser.js";
export { WechatChannelsBrowserConnector } from "./wechat-channels/browser.js";
export { WeiboBrowserConnector } from "./weibo/browser.js";
export { XiaohongshuBrowserConnector } from "./xiaohongshu/browser.js";
export { XBrowserConnector } from "./x/browser.js";
export { XueqiuBrowserConnector } from "./xueqiu/browser.js";
