import { lstat, mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

import type { PlatformId, PlatformLoginRequest, PlatformLoginSessionInfo } from "../../schemas/src/index.js";
import { buildBrowserProfileId } from "./browser-manager.js";
import { resolveBrowserRuntimeConfig } from "./browser-runtime.js";

type BrowserLoginTargetConfig = {
  display: string;
  remoteDesktopUrl: string;
  startUrl: string;
};

const defaultRemoteDesktopUrl =
  "http://127.0.0.1:6080/vnc_lite.html?autoconnect=1&resize=remote&path=websockify";

function getBrowserLoginTarget(platform: PlatformId): BrowserLoginTargetConfig {
  switch (platform) {
    case "bilibili":
      return {
        display: process.env.ASP_BILIBILI_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://member.bilibili.com/platform/upload/video/frame"
      };
    case "baijiahao":
      return {
        display: process.env.ASP_BAIJIAHAO_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://baijiahao.baidu.com/builder/rc/home"
      };
    case "douyin":
      return {
        display: process.env.ASP_DOUYIN_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://creator.douyin.com/creator-micro/content/upload"
      };
    case "tiktok":
      return {
        display: process.env.ASP_TIKTOK_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://www.tiktok.com/tiktokstudio/upload?from=upload"
      };
    case "x":
      return {
        display: process.env.ASP_X_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://x.com/home"
      };
    case "weibo":
      return {
        display: process.env.ASP_WEIBO_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://weibo.com/u/0/home"
      };
    case "wechat_channels":
      return {
        display: process.env.ASP_WECHAT_CHANNELS_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://channels.weixin.qq.com/platform/post/create"
      };
    case "wechat_official_account":
      return {
        display: process.env.ASP_WECHAT_OFFICIAL_ACCOUNT_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&isNew=1&lang=zh_CN"
      };
    case "xueqiu":
      return {
        display: process.env.ASP_XUEQIU_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://xueqiu.com/"
      };
    case "xiaohongshu":
      return {
        display: process.env.ASP_XIAOHONGSHU_DESKTOP_DISPLAY ?? ":1",
        remoteDesktopUrl: process.env.ASP_NOVNC_LOCAL_URL ?? defaultRemoteDesktopUrl,
        startUrl: "https://creator.xiaohongshu.com/publish/publish?target=image"
      };
    default:
      throw new Error(`browser login flow is not configured for platform: ${platform}`);
  }
}

async function removeIfExists(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

function isDisplayAvailable(display: string): boolean {
  const result = spawnSync("/usr/bin/env", ["DISPLAY=" + display, "xset", "q"], {
    encoding: "utf8"
  });

  return result.status === 0;
}

function hasLiveProfileProcess(profilePath: string): boolean {
  const result = spawnSync("ps", ["-eo", "args"], {
    encoding: "utf8"
  });

  return result.status === 0 && result.stdout.includes(profilePath);
}

async function clearStaleSingletonLocks(profilePath: string): Promise<void> {
  if (hasLiveProfileProcess(profilePath)) {
    return;
  }

  await Promise.all([
    removeIfExists(path.join(profilePath, "SingletonCookie")),
    removeIfExists(path.join(profilePath, "SingletonLock")),
    removeIfExists(path.join(profilePath, "SingletonSocket"))
  ]);
}

export class BrowserLoginService {
  constructor(private readonly cwd = process.cwd()) {}

  async openPlatformLoginPage(request: PlatformLoginRequest): Promise<PlatformLoginSessionInfo> {
    const target = getBrowserLoginTarget(request.platform);
    if (!isDisplayAvailable(target.display)) {
      throw new Error(`display is not available for ${request.platform}: ${target.display}`);
    }

    const runtimeConfig = resolveBrowserRuntimeConfig(
      { ...process.env, ASP_BROWSER_HEADLESS: "false" },
      this.cwd
    );

    if (!runtimeConfig.browserExecutablePath) {
      throw new Error("browser executable path could not be resolved");
    }

    const accountId = request.accountId?.trim() || "main";
    const profileId = buildBrowserProfileId(request.platform, accountId);
    const profilePath = path.join(runtimeConfig.profileRoot, request.platform, profileId);
    await mkdir(profilePath, { recursive: true });
    await clearStaleSingletonLocks(profilePath);

    const startUrl = request.startUrl ?? target.startUrl;
    const child = spawn(
      runtimeConfig.browserExecutablePath,
      [
        `--user-data-dir=${profilePath}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--password-store=basic",
        "--disable-dev-shm-usage",
        "--new-window",
        startUrl
      ],
      {
        detached: true,
        env: {
          ...process.env,
          DISPLAY: target.display
        },
        stdio: "ignore"
      }
    );

    child.unref();

    return {
      accountId,
      browserExecutablePath: runtimeConfig.browserExecutablePath,
      display: target.display,
      launched: true,
      platform: request.platform,
      profileId,
      profilePath,
      remoteDesktopUrl: target.remoteDesktopUrl,
      startUrl
    };
  }
}
