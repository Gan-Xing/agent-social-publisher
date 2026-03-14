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

const WEIBO_ENTRY_URL = "https://weibo.com/u/0/home";
const WEIBO_LOGIN_URL = "https://weibo.com/";
const WEIBO_EDITOR_SELECTORS = [
  'textarea[placeholder*="分享新鲜事"]',
  'textarea[placeholder*="有什么新鲜事"]',
  'textarea[aria-label*="微博"]',
  'div[contenteditable="true"][role="textbox"]',
  'div[contenteditable="true"][node-type="textEl"]',
  'div[contenteditable="true"]'
];
const WEIBO_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="image"]',
  'input[type="file"]'
];
const WEIBO_PUBLISH_BUTTON_LABELS = ["发布", "发送", "发微博"];
const WEIBO_LOGIN_MARKERS = ["登录", "登录注册更精彩", "扫码登录", "手机号登录", "验证码登录"];
const WEIBO_READY_MARKERS = ["有什么新鲜事想分享给大家", "分享新鲜事", "发微博", "图片"];
const WEIBO_QUEUED_MARKERS = ["发布中", "发送中", "处理中", "上传中"];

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

function getWeiboCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "weibo");
  if (!capability) {
    throw new Error("weibo capability is not defined");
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

  return `image-${index + 1}.png`;
}

async function buildFilePayload(media: DraftMedia, index: number): Promise<MemoryFilePayload> {
  if (media.localPath) {
    return {
      buffer: await readFile(media.localPath),
      mimeType: media.mimeType ?? "image/png",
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
    mimeType: media.mimeType ?? response.headers.get("content-type") ?? "image/png",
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

function isWeiboSurface(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.hostname === "weibo.com" || url.hostname === "www.weibo.com";
  } catch {
    return false;
  }
}

async function hasReadySurface(page: Page): Promise<boolean> {
  try {
    await waitForAttachedLocator(page, WEIBO_FILE_INPUT_SELECTORS, 1_000);
    return true;
  } catch {
    const bodyText = await readBodyText(page);
    return WEIBO_READY_MARKERS.some((marker) => bodyText.includes(marker));
  }
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!isWeiboSurface(currentUrl)) {
    return true;
  }

  const bodyText = await readBodyText(page);
  return WEIBO_LOGIN_MARKERS.some((marker) => bodyText.includes(marker)) && !(await hasReadySurface(page));
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error("weibo browser profile is not logged in; complete login once with the persistent profile and retry");
  }

  try {
    await waitForVisibleLocator(page, WEIBO_EDITOR_SELECTORS, timeoutMs);
    await waitForAttachedLocator(page, WEIBO_FILE_INPUT_SELECTORS, timeoutMs);
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error("weibo browser profile is not logged in; complete login once with the persistent profile and retry");
    }

    throw new Error(
      "weibo composer surface was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

async function attachImages(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, WEIBO_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await page.waitForTimeout(3_000);
}

async function fillComposer(page: Page, text: string, timeoutMs: number): Promise<void> {
  const editor = await waitForVisibleLocator(page, WEIBO_EDITOR_SELECTORS, timeoutMs);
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
    const button = await waitForTextLocator(page, WEIBO_PUBLISH_BUTTON_LABELS, 2_000);
    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("weibo publish button never became enabled");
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

    if (bodyText.includes("发布成功") || bodyText.includes("发送成功")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (WEIBO_QUEUED_MARKERS.some((marker) => bodyText.includes(marker))) {
      return {
        status: "queued",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && isWeiboSurface(currentUrl)) {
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

export function buildWeiboStatusText(draft: DraftRecord): string {
  const parts = [draft.title?.trim(), draft.text.trim()].filter(Boolean);
  const status = parts.join("\n").trim();
  if (!status) {
    throw new Error("weibo requires non-empty text or title");
  }

  return status;
}

export interface WeiboBrowserConnectorOptions {
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

export class WeiboBrowserConnector implements BrowserAutomationConnector {
  readonly id = "weibo";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: WeiboBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ?? parseTimeoutEnv(process.env.ASP_WEIBO_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit = options.enableSubmit ?? parseBooleanEnv(process.env.ASP_WEIBO_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ?? parseTimeoutEnv(process.env.ASP_WEIBO_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_WEIBO_BROWSER_UPLOAD_TIMEOUT_MS, 45_000);
  }

  getCapabilities(): PlatformCapability {
    return getWeiboCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a Weibo target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("weibo requires non-empty text or title");
    }

    for (const target of targets) {
      if (target.mode !== "text_image") {
        errors.push("weibo browser connector currently supports text_image mode only");
        continue;
      }

      if (imageCount === 0) {
        errors.push("weibo text_image publishing requires at least one image");
      }

      if (imageCount > 18) {
        errors.push("weibo supports at most 18 images in text_image mode");
      }

      if (videoCount > 0) {
        errors.push("weibo text_image publishing does not accept video assets");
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
      throw new Error("draft does not include a Weibo target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "weibo-browser",
      entryUrl: WEIBO_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open the Weibo home composer surface",
        "verify the persistent browser profile is logged in",
        "upload images through the native file input",
        "fill the combined title and body into the composer",
        this.enableSubmit ? "submit the post when the publish control is enabled" : "stop before submit for dry-run safety"
      ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`weibo browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const images = draft.media.filter((item) => item.kind === "image");
    const statusText = buildWeiboStatusText(draft);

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
          await attachImages(page, images, this.uploadTimeoutMs);
          await fillComposer(page, statusText, this.editorTimeoutMs);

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
              platform: this.id,
              status: publishResult.status,
              url: publishResult.url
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

export const weiboBrowserDefaults = {
  entryUrl: WEIBO_ENTRY_URL,
  loginUrl: WEIBO_LOGIN_URL
};
