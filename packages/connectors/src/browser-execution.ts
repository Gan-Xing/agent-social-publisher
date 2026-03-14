import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  buildBrowserProfileId,
  resolveBrowserRuntimeConfig
} from "../../core/src/index.js";

export function withDisplay<T>(display: string, callback: () => Promise<T>): Promise<T> {
  const previousDisplay = process.env.DISPLAY;
  process.env.DISPLAY = display;

  return callback().finally(() => {
    if (previousDisplay === undefined) {
      delete process.env.DISPLAY;
      return;
    }

    process.env.DISPLAY = previousDisplay;
  });
}

export function ensureProfileIsAvailableForPlaywright(
  platform: string,
  accountId: string,
  cwd: string
): void {
  const runtimeConfig = resolveBrowserRuntimeConfig(
    { ...process.env, ASP_BROWSER_HEADLESS: "false" },
    cwd
  );
  const profileId = buildBrowserProfileId(platform, accountId);
  const profilePath = path.join(runtimeConfig.profileRoot, platform, profileId);
  const result = spawnSync("ps", ["-eo", "args"], {
    encoding: "utf8"
  });

  if (result.status !== 0) {
    return;
  }

  const hasActiveBrowser = result.stdout
    .split("\n")
    .some((line) => line.includes(profilePath) && (line.includes("google-chrome") || line.includes("/chrome")));

  if (hasActiveBrowser) {
    throw new Error(
      `browser profile is currently open: ${profilePath}. Close the server-side Chrome window for this account before publishing.`
    );
  }
}
