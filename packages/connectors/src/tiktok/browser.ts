import path from "node:path";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import type { Locator, Page } from "playwright-core";

import { BrowserManager, buildBrowserProfileId } from "../../../core/src/browser-manager.js";
import { resolveBrowserRuntimeConfig } from "../../../core/src/browser-runtime.js";
import type { BrowserAutomationConnector, ConnectorValidationResult } from "../index.js";
import {
  type BrowserPublishPlan,
  type BrowserRuntimeConfig,
  type DraftMedia,
  type DraftRecord,
  type PlatformCapability,
  type PublishReceipt,
  getPlatformCapabilities
} from "../../../schemas/src/index.js";

const TIKTOK_ENTRY_URL = "https://www.tiktok.com/tiktokstudio/upload?from=upload";
const TIKTOK_LOGIN_URL = "https://www.tiktok.com/login";
const TIKTOK_CAPTION_SELECTORS = [
  'div[contenteditable="true"][data-e2e*="caption"]',
  'div[data-e2e*="caption"] div[contenteditable="true"]',
  'textarea[placeholder*="Describe"]',
  'textarea[placeholder*="caption"]',
  'div[contenteditable="true"]'
];
const TIKTOK_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="video"]',
  'input[type="file"]'
];
const TIKTOK_PUBLISH_BUTTON_LABELS = ["Post", "Publish"];
const TIKTOK_LOGIN_MARKERS = [
  "Log in to TikTok",
  "Login to TikTok",
  "Use phone / email / username",
  "QR code"
];
const TIKTOK_READY_MARKERS = ["Upload video", "Post", "Caption", "Video"];
const TIKTOK_QUEUED_MARKERS = ["Uploading", "Processing", "Checking", "Posting", "Reviewing"];
const TIKTOK_CAPTION_MAX_LENGTH = 2200;

type MemoryFilePayload = {
  buffer: Buffer;
  mimeType: string;
  name: string;
};

function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  throw new Error(`invalid boolean env value: ${value}`);
}

function parseTimeoutEnv(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`invalid timeout env value: ${value}`);
  }

  return parsed;
}

function getTiktokCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "tiktok");
  if (!capability) {
    throw new Error("tiktok capability is not defined");
  }

  return capability;
}

function inferFileName(media: DraftMedia, index: number): string {
  if (media.localPath) {
    return path.basename(media.localPath);
  }

  if (media.url) {
    try {
      const url = new URL(media.url);
      const base = path.basename(url.pathname);
      if (base) {
        return base;
      }
    } catch {
      // ignore malformed URL and fall through
    }
  }

  return `video-${index + 1}.mp4`;
}

async function buildFilePayload(media: DraftMedia, index: number): Promise<MemoryFilePayload> {
  if (media.localPath) {
    return {
      buffer: await readFile(media.localPath),
      mimeType: media.mimeType ?? "video/mp4",
      name: inferFileName(media, index)
    };
  }

  if (!media.url) {
    throw new Error(`media[${index}] is missing localPath and url`);
  }

  const response = await fetch(media.url);
  if (!response.ok) {
    throw new Error(`failed to fetch remote media: ${media.url} (${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  return {
    buffer,
    mimeType: media.mimeType ?? response.headers.get("content-type") ?? "video/mp4",
    name: inferFileName(media, index)
  };
}

async function waitForVisibleLocator(page: Page, selectors: readonly string[], timeoutMs: number): Promise<Locator> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if (await locator.count()) {
        try {
          await locator.waitFor({ state: "visible", timeout: 500 });
          return locator;
        } catch {
          // continue probing other selectors
        }
      }
    }

    await page.waitForTimeout(250);
  }

  throw new Error(`no visible locator matched selectors: ${selectors.join(" | ")}`);
}

async function waitForAttachedLocator(page: Page, selectors: readonly string[], timeoutMs: number): Promise<Locator> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if (await locator.count()) {
        return locator;
      }
    }

    await page.waitForTimeout(250);
  }

  throw new Error(`no attached locator matched selectors: ${selectors.join(" | ")}`);
}

function buildTextPattern(labels: readonly string[]): RegExp {
  const escaped = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(escaped.join("|"));
}

async function waitForTextLocator(page: Page, labels: readonly string[], timeoutMs: number): Promise<Locator> {
  const selectors = ["button", '[role="button"]', "a", "span", "div"];
  const pattern = buildTextPattern(labels);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const nodes = page.locator(selector);
      const count = await nodes.count();

      for (let index = 0; index < count; index += 1) {
        const locator = nodes.nth(index);
        const text = (await locator.textContent().catch(() => ""))?.trim() ?? "";
        if (!text || !pattern.test(text)) {
          continue;
        }

        try {
          await locator.waitFor({ state: "visible", timeout: 500 });
          return locator;
        } catch {
          // continue probing
        }
      }
    }

    await page.waitForTimeout(250);
  }

  throw new Error(`no visible text target matched labels: ${labels.join(", ")}`);
}

async function readBodyText(page: Page): Promise<string> {
  return ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, 10_000);
}

function isTiktokSurface(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.hostname === "www.tiktok.com" || url.hostname.endsWith(".tiktok.com");
  } catch {
    return false;
  }
}

async function hasReadySurface(page: Page): Promise<boolean> {
  try {
    await waitForAttachedLocator(page, TIKTOK_FILE_INPUT_SELECTORS, 1_000);
    return true;
  } catch {
    const bodyText = await readBodyText(page);
    return TIKTOK_READY_MARKERS.some((marker) => bodyText.includes(marker));
  }
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!isTiktokSurface(currentUrl)) {
    return true;
  }

  const bodyText = await readBodyText(page);
  return TIKTOK_LOGIN_MARKERS.some((marker) => bodyText.includes(marker)) && !(await hasReadySurface(page));
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error("tiktok browser profile is not logged in; complete login once with the persistent profile and retry");
  }

  try {
    await waitForAttachedLocator(page, TIKTOK_FILE_INPUT_SELECTORS, timeoutMs);
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error("tiktok browser profile is not logged in; complete login once with the persistent profile and retry");
    }

    throw new Error(
      "tiktok upload surface was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

async function attachVideo(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, TIKTOK_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await page.waitForTimeout(3_000);
}

async function fillCaption(page: Page, text: string, timeoutMs: number): Promise<void> {
  if (!text.trim()) {
    return;
  }

  const editor = await waitForVisibleLocator(page, TIKTOK_CAPTION_SELECTORS, timeoutMs);
  await editor.click();

  const tagName = await editor.evaluate((node) => node.tagName.toLowerCase()).catch(() => "div");
  if (tagName === "textarea" || tagName === "input") {
    await editor.fill(text);
    return;
  }

  const selectAllShortcut = process.platform === "darwin" ? "Meta+A" : "Control+A";
  await page.keyboard.press(selectAllShortcut);
  await page.keyboard.press("Delete");
  await page.keyboard.insertText(text);
}

async function isLocatorDisabled(locator: Locator): Promise<boolean> {
  const ariaDisabled = await locator.getAttribute("aria-disabled");
  if (ariaDisabled === "true") {
    return true;
  }

  try {
    return await locator.isDisabled();
  } catch {
    return false;
  }
}

async function waitUntilPublishButtonReady(page: Page, timeoutMs: number): Promise<Locator> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const button = await waitForTextLocator(page, TIKTOK_PUBLISH_BUTTON_LABELS, 2_000);
    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("tiktok publish button never became enabled");
}

async function submitPublishButton(button: Locator): Promise<void> {
  try {
    await button.click({ timeout: 10_000 });
    return;
  } catch {
    await button.click({
      force: true,
      timeout: 10_000
    });
  }
}

async function waitForPublishResult(page: Page, timeoutMs: number): Promise<{ status: "published" | "queued"; url: string }> {
  const startUrl = page.url();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const currentUrl = page.url();
    const bodyText = await readBodyText(page);

    if (
      bodyText.includes("Uploaded") ||
      bodyText.includes("posted") ||
      bodyText.includes("published") ||
      bodyText.includes("successfully")
    ) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (TIKTOK_QUEUED_MARKERS.some((marker) => bodyText.includes(marker))) {
      return {
        status: "queued",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && isTiktokSurface(currentUrl)) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    await page.waitForTimeout(500);
  }

  return {
    status: "queued",
    url: page.url()
  };
}

function truncateCaption(value: string): string {
  if (value.length <= TIKTOK_CAPTION_MAX_LENGTH) {
    return value;
  }

  return value.slice(0, TIKTOK_CAPTION_MAX_LENGTH).trimEnd();
}

export function buildTiktokCaption(draft: DraftRecord): string {
  const parts = [draft.title?.trim(), draft.text.trim()].filter(Boolean);
  const caption = parts.join("\n").trim();
  if (!caption) {
    throw new Error("tiktok requires non-empty text or title");
  }

  return truncateCaption(caption);
}

export interface TiktokBrowserConnectorOptions {
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

export class TiktokBrowserConnector implements BrowserAutomationConnector {
  readonly id = "tiktok";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: TiktokBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ?? parseTimeoutEnv(process.env.ASP_TIKTOK_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit =
      options.enableSubmit ?? parseBooleanEnv(process.env.ASP_TIKTOK_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ?? parseTimeoutEnv(process.env.ASP_TIKTOK_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_TIKTOK_BROWSER_UPLOAD_TIMEOUT_MS, 45_000);
  }

  getCapabilities(): PlatformCapability {
    return getTiktokCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a TikTok target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("tiktok requires non-empty text or title");
    }

    for (const target of targets) {
      if (target.mode !== "video") {
        errors.push("tiktok browser connector currently supports video mode only");
        continue;
      }

      if (videoCount === 0) {
        errors.push("tiktok video publishing requires a single video asset");
      }

      if (videoCount > 1) {
        errors.push("tiktok video publishing currently supports a single video asset");
      }

      if (imageCount > 0) {
        errors.push("tiktok video publishing does not accept image assets");
      }
    }

    return {
      errors,
      ok: errors.length === 0
    };
  }

  async buildPublishPlan(draft: DraftRecord): Promise<BrowserPublishPlan> {
    const target = draft.targets.find((item) => item.platform === this.id);
    if (!target) {
      throw new Error("draft does not include a TikTok target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "tiktok-browser",
      entryUrl: TIKTOK_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open the TikTok Studio upload surface",
        "verify the persistent browser profile is logged in",
        "upload the video through the native file input",
        "fill the combined title and body into the caption editor",
        this.enableSubmit ? "submit the video when the post control is enabled" : "stop before submit for dry-run safety"
      ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`tiktok browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const videos = draft.media.filter((item) => item.kind === "video");
    const caption = buildTiktokCaption(draft);

    const session = await this.browserManager.acquireSession({
      accountKey: plan.accountKey,
      platform: this.id,
      preferredProfileId: plan.profileId,
      runtimeMode: plan.runtimeMode,
      writeAccess: true
    });

    try {
      const browserPage = await session.openPage(plan.entryUrl);
      try {
        const publishResult = await browserPage.run(async (pageHandle) => {
          const page = pageHandle as Page;

          await assertLoggedIn(page, this.editorTimeoutMs);
          await attachVideo(page, videos, this.uploadTimeoutMs);
          await fillCaption(page, caption, this.editorTimeoutMs);

          const publishButton = await waitUntilPublishButtonReady(page, this.uploadTimeoutMs);
          if (this.enableSubmit) {
            await submitPublishButton(publishButton);
            return waitForPublishResult(page, this.publishTimeoutMs);
          }

          return {
            status: "queued" as const,
            url: page.url()
          };
        });

        return {
          auditId: createId("audit"),
          jobId: createId("job"),
          results: [
            {
              connectorId: "tiktok-browser",
              externalId:
                this.enableSubmit && publishResult.status === "published" ? createId("tiktok") : undefined,
              platform: this.id,
              status: publishResult.status,
              url: publishResult.url || TIKTOK_LOGIN_URL
            }
          ],
          status: this.enableSubmit && publishResult.status === "published" ? "published" : "queued"
        };
      } finally {
        await browserPage.close();
      }
    } finally {
      await session.release();
    }
  }
}

export const tiktokBrowserDefaults = {
  entryUrl: TIKTOK_ENTRY_URL,
  loginUrl: TIKTOK_LOGIN_URL
};
