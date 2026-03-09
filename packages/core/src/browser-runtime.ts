import { existsSync } from "node:fs";
import path from "node:path";

import {
  type BrowserChannel,
  type BrowserEngine,
  type BrowserRuntimeConfig,
  type BrowserRuntimeMode,
  browserChannels,
  browserEngines,
  browserRuntimeModes
} from "../../schemas/src/index.js";

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) {
    return defaultValue;
  }

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  throw new Error(`invalid boolean value: ${value}`);
}

function parseEnumValue<T extends string>(
  value: string | undefined,
  fallback: T,
  allowedValues: readonly T[],
  fieldName: string
): T {
  if (!value) {
    return fallback;
  }

  if (!allowedValues.includes(value as T)) {
    throw new Error(`${fieldName} must be one of: ${allowedValues.join(", ")}`);
  }

  return value as T;
}

function parseStringList(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function parsePositiveInteger(value: string | undefined, fallback: number, fieldName: string): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return parsed;
}

export interface BrowserRuntimeEnv {
  ASP_BROWSER_CHANNEL?: string;
  ASP_BROWSER_CONNECT_TIMEOUT_MS?: string;
  ASP_BROWSER_ENGINE?: string;
  ASP_BROWSER_EXECUTABLE_PATH?: string;
  ASP_BROWSER_EXTENSION_ID?: string;
  ASP_BROWSER_HEADLESS?: string;
  ASP_BROWSER_LAUNCH_ARGS?: string;
  ASP_BROWSER_PROFILE_ROOT?: string;
  ASP_BROWSER_PROXY_PROFILE?: string;
  ASP_BROWSER_RUNTIME_MODE?: string;
}

function detectSystemBrowserPath(): string | undefined {
  const candidates = [
    process.platform === "linux" ? "/usr/bin/google-chrome-stable" : "",
    process.platform === "linux" ? "/usr/bin/google-chrome" : "",
    process.platform === "linux" ? "/usr/bin/chromium" : "",
    process.platform === "linux" ? "/usr/bin/chromium-browser" : "",
    process.platform === "linux" ? "/usr/bin/microsoft-edge" : "",
    process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : "",
    process.platform === "darwin" ? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" : "",
    process.platform === "win32"
      ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
      : "",
    process.platform === "win32"
      ? "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
      : "",
    process.platform === "win32"
      ? "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
      : "",
    process.platform === "win32"
      ? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
      : ""
  ].filter(Boolean);

  return candidates.find((candidate) => existsSync(candidate));
}

export function resolveBrowserRuntimeConfig(
  env: BrowserRuntimeEnv = process.env,
  cwd = process.cwd()
): BrowserRuntimeConfig {
  const engine = parseEnumValue<BrowserEngine>(
    env.ASP_BROWSER_ENGINE,
    "chromium",
    browserEngines,
    "ASP_BROWSER_ENGINE"
  );

  const runtimeMode = parseEnumValue<BrowserRuntimeMode>(
    env.ASP_BROWSER_RUNTIME_MODE,
    "managed_persistent",
    browserRuntimeModes,
    "ASP_BROWSER_RUNTIME_MODE"
  );

  const browserChannel = env.ASP_BROWSER_CHANNEL
    ? parseEnumValue<BrowserChannel>(
        env.ASP_BROWSER_CHANNEL,
        "chromium",
        browserChannels,
        "ASP_BROWSER_CHANNEL"
      )
    : undefined;

  return {
    browserChannel,
    browserExecutablePath: env.ASP_BROWSER_EXECUTABLE_PATH?.trim() || detectSystemBrowserPath(),
    connectTimeoutMs: parsePositiveInteger(
      env.ASP_BROWSER_CONNECT_TIMEOUT_MS,
      30_000,
      "ASP_BROWSER_CONNECT_TIMEOUT_MS"
    ),
    engine,
    extensionId: env.ASP_BROWSER_EXTENSION_ID?.trim() || undefined,
    headless: parseBoolean(env.ASP_BROWSER_HEADLESS, false),
    launchArgs: parseStringList(env.ASP_BROWSER_LAUNCH_ARGS),
    profileRoot:
      env.ASP_BROWSER_PROFILE_ROOT?.trim() ||
      path.join(cwd, "runtime", "browsers", "profiles"),
    proxyProfile: env.ASP_BROWSER_PROXY_PROFILE?.trim() || undefined,
    runtimeMode
  };
}
