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

const WECHAT_OFFICIAL_ACCOUNT_ENTRY_URL =
  "https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&isNew=1&lang=zh_CN";
const WECHAT_OFFICIAL_ACCOUNT_LOGIN_URL = "https://mp.weixin.qq.com/";
const WECHAT_OFFICIAL_ACCOUNT_TITLE_SELECTORS = [
  'input[placeholder*="标题"]',
  'textarea[placeholder*="标题"]',
  'input[maxlength][type="text"]'
];
const WECHAT_OFFICIAL_ACCOUNT_EDITOR_SELECTORS = [
  'div[role="textbox"][contenteditable="true"]',
  'div[contenteditable="true"].ql-editor',
  'div[contenteditable="true"].ProseMirror',
  'div[contenteditable="true"][data-placeholder]',
  'div[contenteditable="true"]'
];
const WECHAT_OFFICIAL_ACCOUNT_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="image"]',
  'input[type="file"][accept*="png"]',
  'input[type="file"]'
];
const WECHAT_OFFICIAL_ACCOUNT_PUBLISH_BUTTON_LABELS = ["保存并群发", "群发", "发表", "发布", "保存"];
const WECHAT_OFFICIAL_ACCOUNT_LOGIN_MARKERS = [
  "微信公众平台",
  "扫码登录",
  "请使用微信扫一扫",
  "微信号/QQ号/邮箱"
];
const WECHAT_OFFICIAL_ACCOUNT_READY_MARKERS = [
  "请在这里输入标题",
  "写新图文",
  "正文",
  "保存并群发",
  "封面和摘要"
];
const WECHAT_OFFICIAL_ACCOUNT_QUEUED_MARKERS = ["保存中", "处理中", "发布中", "群发中", "上传中", "审核中"];
const WECHAT_OFFICIAL_ACCOUNT_MAX_IMAGES = 10;
const WECHAT_OFFICIAL_ACCOUNT_TITLE_MAX_LENGTH = 64;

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

function getWechatOfficialAccountCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "wechat_official_account");
  if (!capability) {
    throw new Error("wechat_official_account capability is not defined");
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

function isWechatOfficialAccountSurface(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.hostname === "mp.weixin.qq.com";
  } catch {
    return false;
  }
}

async function hasReadySurface(page: Page): Promise<boolean> {
  try {
    await waitForVisibleLocator(page, WECHAT_OFFICIAL_ACCOUNT_TITLE_SELECTORS, 1_000);
    return true;
  } catch {
    const bodyText = await readBodyText(page);
    return WECHAT_OFFICIAL_ACCOUNT_READY_MARKERS.some((marker) => bodyText.includes(marker));
  }
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!isWechatOfficialAccountSurface(currentUrl)) {
    return true;
  }

  const bodyText = await readBodyText(page);
  return (
    WECHAT_OFFICIAL_ACCOUNT_LOGIN_MARKERS.some((marker) => bodyText.includes(marker)) &&
    !(await hasReadySurface(page))
  );
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error(
      "wechat official account browser profile is not logged in; complete login once with the persistent profile and retry"
    );
  }

  try {
    await waitForVisibleLocator(page, WECHAT_OFFICIAL_ACCOUNT_TITLE_SELECTORS, timeoutMs);
    await waitForVisibleLocator(page, WECHAT_OFFICIAL_ACCOUNT_EDITOR_SELECTORS, timeoutMs);
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error(
        "wechat official account browser profile is not logged in; complete login once with the persistent profile and retry"
      );
    }

    throw new Error(
      "wechat official account editor surface was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

async function attachImages(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  if (media.length === 0) {
    return;
  }

  const fileInput = await waitForAttachedLocator(page, WECHAT_OFFICIAL_ACCOUNT_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await page.waitForTimeout(3_000);
}

async function fillTitle(page: Page, title: string, timeoutMs: number): Promise<void> {
  const titleInput = await waitForVisibleLocator(page, WECHAT_OFFICIAL_ACCOUNT_TITLE_SELECTORS, timeoutMs);
  await titleInput.click();
  await titleInput.fill(title);
}

async function fillBody(page: Page, body: string, timeoutMs: number): Promise<void> {
  const editor = await waitForVisibleLocator(page, WECHAT_OFFICIAL_ACCOUNT_EDITOR_SELECTORS, timeoutMs);
  await editor.click();

  const tagName = await editor.evaluate((node) => node.tagName.toLowerCase()).catch(() => "div");
  if (tagName === "textarea" || tagName === "input") {
    await editor.fill(body);
    return;
  }

  const selectAllShortcut = process.platform === "darwin" ? "Meta+A" : "Control+A";
  await page.keyboard.press(selectAllShortcut);
  await page.keyboard.press("Delete");
  await page.keyboard.insertText(body);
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
    const button = await waitForTextLocator(page, WECHAT_OFFICIAL_ACCOUNT_PUBLISH_BUTTON_LABELS, 2_000);
    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("wechat official account publish button never became enabled");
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
      bodyText.includes("发表成功") ||
      bodyText.includes("发布成功") ||
      bodyText.includes("群发成功") ||
      bodyText.includes("保存成功")
    ) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (WECHAT_OFFICIAL_ACCOUNT_QUEUED_MARKERS.some((marker) => bodyText.includes(marker))) {
      return {
        status: "queued",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && isWechatOfficialAccountSurface(currentUrl)) {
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

function truncateTitle(value: string): string {
  if (value.length <= WECHAT_OFFICIAL_ACCOUNT_TITLE_MAX_LENGTH) {
    return value;
  }

  return value.slice(0, WECHAT_OFFICIAL_ACCOUNT_TITLE_MAX_LENGTH).trimEnd();
}

export function buildWechatOfficialAccountTitle(draft: DraftRecord): string {
  const explicitTitle = draft.title?.trim();
  if (explicitTitle) {
    return truncateTitle(explicitTitle);
  }

  const firstLine = draft.text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  if (!firstLine) {
    throw new Error("wechat official account requires non-empty text or title");
  }

  return truncateTitle(firstLine);
}

export function buildWechatOfficialAccountBody(draft: DraftRecord): string {
  const body = draft.text.trim();
  if (body) {
    return body;
  }

  const title = draft.title?.trim();
  if (title) {
    return title;
  }

  throw new Error("wechat official account requires non-empty text or title");
}

export interface WechatOfficialAccountBrowserConnectorOptions {
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

export class WechatOfficialAccountBrowserConnector implements BrowserAutomationConnector {
  readonly id = "wechat_official_account";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: WechatOfficialAccountBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ??
      parseTimeoutEnv(process.env.ASP_WECHAT_OFFICIAL_ACCOUNT_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit =
      options.enableSubmit ?? parseBooleanEnv(process.env.ASP_WECHAT_OFFICIAL_ACCOUNT_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ??
      parseTimeoutEnv(process.env.ASP_WECHAT_OFFICIAL_ACCOUNT_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ??
      parseTimeoutEnv(process.env.ASP_WECHAT_OFFICIAL_ACCOUNT_BROWSER_UPLOAD_TIMEOUT_MS, 45_000);
  }

  getCapabilities(): PlatformCapability {
    return getWechatOfficialAccountCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a WeChat Official Account target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("wechat official account requires non-empty text or title");
    }

    for (const target of targets) {
      if (target.mode !== "text_image") {
        errors.push("wechat official account browser connector currently supports text_image mode only");
        continue;
      }

      if (imageCount === 0) {
        errors.push("wechat official account text_image publishing requires at least one image");
      }

      if (imageCount > WECHAT_OFFICIAL_ACCOUNT_MAX_IMAGES) {
        errors.push("wechat official account supports at most 10 images in text_image mode");
      }

      if (videoCount > 0) {
        errors.push("wechat official account text_image publishing does not accept video assets");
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
      throw new Error("draft does not include a WeChat Official Account target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "wechat-official-account-browser",
      entryUrl: WECHAT_OFFICIAL_ACCOUNT_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open the WeChat Official Account article editor",
        "verify the persistent browser profile is logged in",
        "upload article images through the native file input",
        "fill the article title and body into the editor",
        this.enableSubmit
          ? "submit the article when the publish control is enabled"
          : "stop before submit for dry-run safety"
      ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`wechat official account browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const images = draft.media.filter((item) => item.kind === "image");
    const articleTitle = buildWechatOfficialAccountTitle(draft);
    const articleBody = buildWechatOfficialAccountBody(draft);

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
          await fillTitle(page, articleTitle, this.editorTimeoutMs);
          await fillBody(page, articleBody, this.editorTimeoutMs);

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
              connectorId: "wechat-official-account-browser",
              externalId:
                this.enableSubmit && publishResult.status === "published"
                  ? createId("wechat_official_account")
                  : undefined,
              platform: this.id,
              status: publishResult.status,
              url: publishResult.url || WECHAT_OFFICIAL_ACCOUNT_LOGIN_URL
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
