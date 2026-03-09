import type { PlatformId } from "../../schemas/src/index.js";
import {
  BrowserManager,
  type BrowserRuntimeEnv,
  resolveBrowserRuntimeConfig
} from "../../core/src/index.js";
import { XiaohongshuBrowserConnector } from "./xiaohongshu/browser.js";
import { XBrowserConnector } from "./x/browser.js";

export interface TextImageConnectorOptions {
  enableSubmit?: boolean;
}

export class ConnectorRegistry {
  private readonly browserManager: BrowserManager;

  constructor(
    env: BrowserRuntimeEnv = process.env,
    cwd = process.cwd()
  ) {
    this.browserManager = new BrowserManager(resolveBrowserRuntimeConfig(env, cwd));
  }

  resolveTextImageConnector(
    platform: PlatformId,
    options: TextImageConnectorOptions = {}
  ) {
    switch (platform) {
      case "x":
        return new XBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "xiaohongshu":
        return new XiaohongshuBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      default:
        throw new Error(`text-image connector is not implemented for platform: ${platform}`);
    }
  }
}
