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

const BAIJIAHAO_ENTRY_URL = "https://baijiahao.baidu.com/builder/rc/home";
const BAIJIAHAO_LOGIN_URL = "https://baijiahao.baidu.com/builder/theme/bjh/login";
const BAIJIAHAO_TITLE_SELECTORS = [
  'input[placeholder*="标题"]',
  'input[placeholder*="请输入标题"]',
  'input[maxlength]'
];
const BAIJIAHAO_EDITOR_SELECTORS = [
  'textarea[placeholder*="正文"]',
  'textarea[placeholder*="内容"]',
  'div[contenteditable="true"][data-placeholder*="正文"]',
  'div[contenteditable="true"][data-placeholder*="内容"]',
  'div[contenteditable="true"]'
];
const BAIJIAHAO_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="image"]',
  'input[type="file"]'
];
const BAIJIAHAO_PUBLISH_BUTTON_LABELS = ["发布", "发表", "发布文章"];
const BAIJIAHAO_LOGIN_MARKERS = ["登录", "扫码登录", "手机号登录", "验证码登录", "百家号登录"];
const BAIJIAHAO_READY_MARKERS = ["发布", "图文", "正文", "上传图片"];
const BAIJIAHAO_QUEUED_MARKERS = ["发布中", "处理中", "上传中", "审核中"];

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

function getBaijiahaoCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "baijiahao");
  if (!capability) {
    throw new Error("baijiahao capability is not defined");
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

function isBaijiahaoSurface(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.hostname === "baijiahao.baidu.com";
  } catch {
    return false;
  }
}

async function hasReadySurface(page: Page): Promise<boolean> {
  try {
    await waitForAttachedLocator(page, BAIJIAHAO_FILE_INPUT_SELECTORS, 1_000);
    return true;
  } catch {
    const bodyText = await readBodyText(page);
    return BAIJIAHAO_READY_MARKERS.some((marker) => bodyText.includes(marker));
  }
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!isBaijiahaoSurface(currentUrl)) {
    return true;
  }

  const bodyText = await readBodyText(page);
  return BAIJIAHAO_LOGIN_MARKERS.some((marker) => bodyText.includes(marker)) && !(await hasReadySurface(page));
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error(
      "baijiahao browser profile is not logged in; complete login once with the persistent profile and retry"
    );
  }

  try {
    await waitForVisibleLocator(page, BAIJIAHAO_TITLE_SELECTORS, timeoutMs);
    await waitForVisibleLocator(page, BAIJIAHAO_EDITOR_SELECTORS, timeoutMs);
    await waitForAttachedLocator(page, BAIJIAHAO_FILE_INPUT_SELECTORS, timeoutMs);
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error(
        "baijiahao browser profile is not logged in; complete login once with the persistent profile and retry"
      );
    }

    throw new Error(
      "baijiahao composer surface was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

function buildBaijiahaoTitle(draft: DraftRecord): string {
  const explicitTitle = draft.title?.trim();
  if (explicitTitle) {
    return explicitTitle.slice(0, 64);
  }

  const fallback = draft.text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  if (!fallback) {
    throw new Error("baijiahao requires a title or non-empty text");
  }

  return fallback.slice(0, 64);
}

async function fillTitle(page: Page, title: string, timeoutMs: number): Promise<void> {
  const input = await waitForVisibleLocator(page, BAIJIAHAO_TITLE_SELECTORS, timeoutMs);
  await input.click();
  await input.fill(title);
}

async function fillEditor(page: Page, text: string, timeoutMs: number): Promise<void> {
  const editor = await waitForVisibleLocator(page, BAIJIAHAO_EDITOR_SELECTORS, timeoutMs);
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

async function attachImages(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, BAIJIAHAO_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await page.waitForTimeout(3_000);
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
    const button = await waitForTextLocator(page, BAIJIAHAO_PUBLISH_BUTTON_LABELS, 2_000);
    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("baijiahao publish button never became enabled");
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

    if (bodyText.includes("发布成功") || bodyText.includes("发表成功")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (BAIJIAHAO_QUEUED_MARKERS.some((marker) => bodyText.includes(marker))) {
      return {
        status: "queued",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && isBaijiahaoSurface(currentUrl)) {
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

export interface BaijiahaoBrowserConnectorOptions {
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

export class BaijiahaoBrowserConnector implements BrowserAutomationConnector {
  readonly id = "baijiahao";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: BaijiahaoBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BAIJIAHAO_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit = options.enableSubmit ?? parseBooleanEnv(process.env.ASP_BAIJIAHAO_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BAIJIAHAO_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BAIJIAHAO_BROWSER_UPLOAD_TIMEOUT_MS, 45_000);
  }

  getCapabilities(): PlatformCapability {
    return getBaijiahaoCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a Baijiahao target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("baijiahao requires non-empty text or title");
    }

    for (const target of targets) {
      if (target.mode !== "text_image") {
        errors.push("baijiahao browser connector currently supports text_image mode only");
        continue;
      }

      if (imageCount === 0) {
        errors.push("baijiahao text_image publishing requires at least one image");
      }

      if (imageCount > 18) {
        errors.push("baijiahao supports at most 18 images in text_image mode");
      }

      if (videoCount > 0) {
        errors.push("baijiahao text_image publishing does not accept video assets");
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
      throw new Error("draft does not include a Baijiahao target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "baijiahao-browser",
      entryUrl: BAIJIAHAO_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open the Baijiahao creator home or login-redirect page",
        "verify the persistent browser profile is logged in",
        "upload images through the native file input",
        "fill title and body content into the composer",
        this.enableSubmit ? "submit the post when the publish control is enabled" : "stop before submit for dry-run safety"
      ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`baijiahao browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const images = draft.media.filter((item) => item.kind === "image");
    const title = buildBaijiahaoTitle(draft);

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
          await fillTitle(page, title, this.editorTimeoutMs);
          await fillEditor(page, draft.text, this.editorTimeoutMs);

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

export const baijiahaoBrowserDefaults = {
  entryUrl: BAIJIAHAO_ENTRY_URL,
  loginUrl: BAIJIAHAO_LOGIN_URL
};
