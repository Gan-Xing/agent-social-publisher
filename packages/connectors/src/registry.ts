import type { PlatformId, PublishTarget } from "../../schemas/src/index.js";
import {
  BrowserManager,
  type BrowserRuntimeEnv,
  resolveBrowserRuntimeConfig
} from "../../core/src/index.js";
import { BaijiahaoBrowserConnector } from "./baijiahao/browser.js";
import { BilibiliBrowserConnector } from "./bilibili/browser.js";
import { DouyinBrowserConnector } from "./douyin/browser.js";
import { TiktokBrowserConnector } from "./tiktok/browser.js";
import { WechatOfficialAccountBrowserConnector } from "./wechat-official-account/browser.js";
import { WechatChannelsBrowserConnector } from "./wechat-channels/browser.js";
import { WeiboBrowserConnector } from "./weibo/browser.js";
import { XiaohongshuBrowserConnector } from "./xiaohongshu/browser.js";
import { XBrowserConnector } from "./x/browser.js";
import { XueqiuBrowserConnector } from "./xueqiu/browser.js";

export interface BrowserConnectorOptions {
  enableSubmit?: boolean;
  fallbackTimelineVerify?: boolean;
}

export class ConnectorRegistry {
  private readonly browserManager: BrowserManager;

  constructor(
    env: BrowserRuntimeEnv = process.env,
    cwd = process.cwd()
  ) {
    this.browserManager = new BrowserManager(resolveBrowserRuntimeConfig(env, cwd));
  }

  resolveDraftConnector(
    target: Pick<PublishTarget, "mode" | "platform">,
    options: BrowserConnectorOptions = {}
  ) {
    switch (target.platform) {
      case "bilibili":
        if (target.mode !== "video") {
          throw new Error("bilibili connector currently supports video mode only");
        }
        return new BilibiliBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "baijiahao":
        return new BaijiahaoBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "douyin":
        return new DouyinBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "tiktok":
        if (target.mode !== "video") {
          throw new Error("tiktok connector currently supports video mode only");
        }
        return new TiktokBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "wechat_official_account":
        return new WechatOfficialAccountBrowserConnector(
          this.browserManager,
          this.browserManager.getRuntimeConfig(),
          {
            enableSubmit: options.enableSubmit ?? true
          }
        );
      case "wechat_channels":
        return new WechatChannelsBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "x":
        return new XBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true,
          fallbackTimelineVerify: options.fallbackTimelineVerify
        });
      case "weibo":
        return new WeiboBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "xueqiu":
        return new XueqiuBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      case "xiaohongshu":
        return new XiaohongshuBrowserConnector(this.browserManager, this.browserManager.getRuntimeConfig(), {
          enableSubmit: options.enableSubmit ?? true
        });
      default:
        throw new Error(`shared browser connector is not implemented for platform: ${target.platform}`);
    }
  }

  resolveTextImageConnector(
    platform: PlatformId,
    options: BrowserConnectorOptions = {}
  ) {
    return this.resolveDraftConnector(
      {
        mode: "text_image",
        platform
      },
      options
    );
  }
}
