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

export { ConnectorRegistry } from "./registry.js";
export { ProjectUpdatePublishingService } from "./project-update-publisher.js";
export { TextImagePublishingService } from "./text-image-publisher.js";
export { XiaohongshuBrowserConnector } from "./xiaohongshu/browser.js";
export { XBrowserConnector } from "./x/browser.js";
