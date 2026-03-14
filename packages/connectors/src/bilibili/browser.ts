import path from "node:path";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import type { Locator, Page } from "playwright-core";

import { BilibiliAuthService } from "../../../core/src/bilibili-auth-service.js";
import { BrowserManager, buildBrowserProfileId } from "../../../core/src/browser-manager.js";
import { resolveBrowserRuntimeConfig } from "../../../core/src/browser-runtime.js";
import type { BrowserAutomationConnector, ConnectorValidationResult } from "../index.js";
import { extractRequiredBilibiliCookies, publishVideoViaBilibiliApi } from "./api.js";
import {
  type BilibiliDraftPlatformOptions,
  type BrowserPublishPlan,
  type BrowserRuntimeConfig,
  type DraftMedia,
  type DraftRecord,
  type PlatformCapability,
  type PublishReceipt,
  getPlatformCapabilities
} from "../../../schemas/src/index.js";

const BILIBILI_ENTRY_URL = "https://member.bilibili.com/platform/upload/video/frame";
const BILIBILI_LOGIN_URL = "https://member.bilibili.com/";
const BILIBILI_TITLE_SELECTORS = [
  'input.input-val[type="text"][maxlength="80"]',
  'input[placeholder*="标题"]',
  'input[placeholder*="稿件标题"]',
  'input[maxlength]'
];
const BILIBILI_EDITOR_SELECTORS = [
  'div.ql-editor[contenteditable="true"]',
  'textarea[placeholder*="简介"]',
  'textarea[placeholder*="描述"]',
  'div[contenteditable="true"][data-placeholder*="简介"]',
  'div[contenteditable="true"][data-placeholder*="描述"]',
  'div[contenteditable="true"]'
];
const BILIBILI_FILE_INPUT_SELECTORS = [
  "input[name='buploader'][accept*='.mp4']",
  "input[name='buploader'][multiple]",
  'input[type="file"][accept*="video"]',
  'input[type="file"]'
];
const BILIBILI_COVER_TRIGGER_SELECTORS = [
  "div.cover-main-img > div.img",
  ".cover-main-img .img",
  '[class*="cover-main-img"] [class*="img"]'
];
const BILIBILI_COVER_FILE_INPUT_SELECTORS = [
  "div.bcc-upload-wrapper input[type='file'][accept*='image']",
  "div.bcc-upload-wrapper input[type='file']",
  "input[type='file'][accept*='image/png']",
  "input[type='file'][accept*='image/jpeg']",
  "input[type='file'][accept*='image']"
];
const BILIBILI_COVER_DONE_BUTTON_SELECTOR = "div.cover-select-footer-pick button";
const BILIBILI_COVER_UPLOAD_TAB_LABELS = ["上传封面", "上传图片"];
const BILIBILI_COVER_DONE_LABELS = ["完成"];
const BILIBILI_TAG_INPUT_SELECTORS = [
  'input[placeholder="按回车键Enter创建标签"]',
  'input[placeholder*="创建标签"]',
  'input[placeholder*="标签"]'
];
const BILIBILI_EXISTING_TAG_SELECTORS = [
  "div.tag-pre-wrp > div.label-item-v2-container",
  "div.label-item-v2-container"
];
const BILIBILI_EXISTING_TAG_CLOSE_SELECTOR = ".label-item-v2-close";
const BILIBILI_HOT_TAG_SELECTOR = ".hot-tag-item";
const BILIBILI_PUBLISH_BUTTON_SELECTORS = [
  "span.submit-add",
  "button span.submit-add",
  "button:has(span.submit-add)"
];
const BILIBILI_PUBLISH_BUTTON_LABELS = ["立即投稿", "投稿", "发布"];
const BILIBILI_NOTIFICATION_DIALOG_SELECTOR = ".videoup-notification-dialog";
const BILIBILI_NOTIFICATION_BUTTON_LABELS = ["我知道了", "知道了", "继续投稿", "继续创作", "确认", "关闭"];
const BILIBILI_LOCAL_DRAFT_MARKERS = ["未提交的视频", "继续编辑", "不用了"];
const BILIBILI_LOCAL_DRAFT_DISMISS_LABELS = ["不用了", "放弃", "取消"];
const BILIBILI_LOGIN_MARKERS = ["登录", "扫码登录", "手机登录", "请先登录"];
const BILIBILI_READY_MARKERS = ["上传视频", "稿件标题", "投稿", "视频文件"];
const BILIBILI_QUEUED_MARKERS = ["上传中", "处理中", "转码中", "审核中"];
const BILIBILI_UPLOAD_COMPLETE_MARKERS = ["上传完成"];

type MemoryFilePayload = {
  buffer: Buffer;
  mimeType: string;
  name: string;
};

type BilibiliPublishStrategy = "api" | "browser";

type BilibiliCookieRecord = {
  name: string;
  value: string;
};

type BilibiliAuthStore = Pick<BilibiliAuthService, "getCookies" | "saveCookies">;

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

function parseIntegerEnv(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`invalid integer env value: ${value}`);
  }

  return parsed;
}

function parseStrategyEnv(value: string | undefined, fallback: BilibiliPublishStrategy): BilibiliPublishStrategy {
  if (!value) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "api" || normalized === "browser") {
    return normalized;
  }

  throw new Error(`invalid bilibili publish strategy: ${value}`);
}

function getBilibiliCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "bilibili");
  if (!capability) {
    throw new Error("bilibili capability is not defined");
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

function inferMimeTypeFromPath(filePath: string, fallbackMimeType: string): string {
  const extension = path.extname(filePath).toLowerCase();
  switch (extension) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".mp4":
      return "video/mp4";
    case ".mov":
      return "video/quicktime";
    default:
      return fallbackMimeType;
  }
}

async function buildPathPayload(filePath: string, fallbackMimeType: string): Promise<MemoryFilePayload> {
  return {
    buffer: await readFile(filePath),
    mimeType: inferMimeTypeFromPath(filePath, fallbackMimeType),
    name: path.basename(filePath)
  };
}

async function buildFilePayload(media: DraftMedia, index: number): Promise<MemoryFilePayload> {
  if (media.localPath) {
    const payload = await buildPathPayload(media.localPath, media.mimeType ?? "video/mp4");
    return {
      ...payload,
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

async function waitForButtonByText(page: Page, labels: readonly string[], timeoutMs: number): Promise<Locator> {
  const pattern = new RegExp(labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"));
  const selectors = ["button", '[role="button"]', "div", "span", "a"];
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const candidates = page.locator(selector);
      const count = await candidates.count();

      for (let index = 0; index < count; index += 1) {
        const locator = candidates.nth(index);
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

async function waitForScopedButtonByText(
  root: Locator,
  labels: readonly string[],
  timeoutMs: number
): Promise<Locator> {
  const pattern = new RegExp(labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"));
  const deadline = Date.now() + timeoutMs;
  const candidates = root.locator("button, [role='button'], div, span, a");

  while (Date.now() < deadline) {
    const count = await candidates.count();
    for (let index = 0; index < count; index += 1) {
      const locator = candidates.nth(index);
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

    await root.page().waitForTimeout(250);
  }

  throw new Error(`no visible scoped text target matched labels: ${labels.join(", ")}`);
}

async function readBodyText(page: Page): Promise<string> {
  return ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, 10_000);
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!currentUrl.startsWith("https://member.bilibili.com/")) {
    return true;
  }

  const bodyText = await readBodyText(page);
  return BILIBILI_LOGIN_MARKERS.some((marker) => bodyText.includes(marker)) &&
    !BILIBILI_READY_MARKERS.some((marker) => bodyText.includes(marker));
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error("bilibili browser profile is not logged in; complete login once with the persistent profile and retry");
  }

  try {
    await waitForAttachedLocator(page, BILIBILI_FILE_INPUT_SELECTORS, timeoutMs);
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error("bilibili browser profile is not logged in; complete login once with the persistent profile and retry");
    }

    throw new Error(
      "bilibili upload surface was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

async function dismissLocalDraftPrompt(page: Page, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + Math.min(timeoutMs, 8_000);

  while (Date.now() < deadline) {
    const dismissButton = page.getByText("不用了", { exact: true }).first();
    if (await dismissButton.count()) {
      try {
        await dismissButton.waitFor({ state: "visible", timeout: 500 });
        await dismissButton.click({ force: true, timeout: 5_000 });
        await page.waitForTimeout(1_000);
        return;
      } catch {
        // continue probing until the prompt becomes stable
      }
    }

    const bodyText = await readBodyText(page);
    if (!BILIBILI_LOCAL_DRAFT_MARKERS.some((marker) => bodyText.includes(marker))) {
      await page.waitForTimeout(250);
      continue;
    }

    const fallbackDismiss = await waitForButtonByText(page, BILIBILI_LOCAL_DRAFT_DISMISS_LABELS, 1_000).catch(() => null);
    if (fallbackDismiss) {
      await fallbackDismiss.click({ force: true, timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(1_000);
      return;
    }

    await page.waitForTimeout(250);
  }
}

async function attachVideo(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForVisibleLocator(page, BILIBILI_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await waitForUploadCompletion(page, timeoutMs);
}

async function setLocatorValue(locator: Locator, value: string): Promise<void> {
  await locator.evaluate(
    (element, nextValue) => {
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
        descriptor?.set?.call(element, nextValue);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }

      if (element instanceof HTMLElement && element.isContentEditable) {
        element.focus();
        element.textContent = nextValue;
        element.dispatchEvent(new InputEvent("input", { bubbles: true, data: nextValue, inputType: "insertText" }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }

      throw new Error("unsupported element type for value injection");
    },
    value
  );
}

async function dismissNotificationDialog(page: Page): Promise<boolean> {
  const dialog = page.locator(BILIBILI_NOTIFICATION_DIALOG_SELECTOR).first();
  if (!(await dialog.count())) {
    return false;
  }

  const buttons = dialog.locator("button, [role='button']");
  const buttonCount = await buttons.count();
  for (let index = 0; index < buttonCount; index += 1) {
    const button = buttons.nth(index);
    const text = ((await button.textContent().catch(() => "")) ?? "").trim();
    if (!BILIBILI_NOTIFICATION_BUTTON_LABELS.some((label) => text.includes(label))) {
      continue;
    }

    try {
      await button.click({ force: true, timeout: 2_000 });
      await dialog.waitFor({ state: "hidden", timeout: 2_000 }).catch(() => undefined);
      break;
    } catch {
      // Fall through to DOM cleanup below.
    }
  }

  if (await dialog.count()) {
    await page.evaluate((selector) => {
      document.querySelectorAll(selector).forEach((dialogNode) => {
        const wrapper = dialogNode.closest(".bcc-dialog__wrap-mask");
        if (wrapper) {
          wrapper.remove();
          return;
        }

        dialogNode.remove();
      });
    }, BILIBILI_NOTIFICATION_DIALOG_SELECTOR);
    await page.waitForTimeout(300);
  }

  return true;
}

async function fillTitle(page: Page, title: string, timeoutMs: number): Promise<void> {
  await dismissNotificationDialog(page);
  const input = await waitForVisibleLocator(page, BILIBILI_TITLE_SELECTORS, timeoutMs);
  await setLocatorValue(input, title);
}

async function fillDescription(page: Page, text: string, timeoutMs: number): Promise<void> {
  if (!text.trim()) {
    return;
  }

  await dismissNotificationDialog(page);
  const editor = await waitForVisibleLocator(page, BILIBILI_EDITOR_SELECTORS, timeoutMs);
  await setLocatorValue(editor, text);
}

async function fillTags(page: Page, tags: readonly string[], timeoutMs: number): Promise<void> {
  await dismissNotificationDialog(page);

  const existingTags = page.locator(BILIBILI_EXISTING_TAG_SELECTORS.join(", "));
  const existingCount = await existingTags.count();
  for (let index = 0; index < existingCount; index += 1) {
    const tag = existingTags.nth(index);
    const closeButton = tag.locator(BILIBILI_EXISTING_TAG_CLOSE_SELECTOR).first();
    if (!(await closeButton.count())) {
      continue;
    }

    await closeButton.click({ force: true, timeout: 2_000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }

  if (tags.length === 0) {
    const hotTags = page.locator(BILIBILI_HOT_TAG_SELECTOR);
    const hotTagCount = await hotTags.count();
    for (let index = 0; index < Math.min(hotTagCount, 3); index += 1) {
      await hotTags.nth(index).click({ force: true, timeout: 2_000 }).catch(() => undefined);
      await page.waitForTimeout(500);
    }
    return;
  }

  const input = await waitForVisibleLocator(page, BILIBILI_TAG_INPUT_SELECTORS, timeoutMs);
  for (const tag of tags.slice(0, 10)) {
    const trimmed = tag.trim();
    if (!trimmed) {
      continue;
    }

    await setLocatorValue(input, trimmed);
    await input.press("Enter").catch(() => undefined);
    await page.waitForTimeout(500);
  }
}

export function resolveBilibiliCoverImagePath(draft: DraftRecord): string | undefined {
  return draft.media.find((item) => item.kind === "video" && item.coverImagePath?.trim())?.coverImagePath?.trim();
}

async function waitForUploadCompletion(page: Page, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const bodyText = await readBodyText(page);
    if (BILIBILI_UPLOAD_COMPLETE_MARKERS.some((marker) => bodyText.includes(marker))) {
      return;
    }

    await page.waitForTimeout(1_000);
  }

  throw new Error("bilibili video upload did not reach an 上传完成 state before timeout");
}

async function uploadCover(page: Page, coverImagePath: string, timeoutMs: number): Promise<void> {
  await dismissNotificationDialog(page);

  const coverTrigger = await waitForVisibleLocator(page, BILIBILI_COVER_TRIGGER_SELECTORS, timeoutMs);
  await coverTrigger.click({ force: true, timeout: 5_000 });

  const uploadTab = await waitForButtonByText(page, BILIBILI_COVER_UPLOAD_TAB_LABELS, timeoutMs).catch(() => null);
  if (uploadTab) {
    await uploadTab.click({ force: true, timeout: 5_000 }).catch(() => undefined);
  }

  const fileInput = await waitForAttachedLocator(page, BILIBILI_COVER_FILE_INPUT_SELECTORS, timeoutMs);
  const payload = await buildPathPayload(coverImagePath, "image/png");
  await fileInput.setInputFiles(payload);
  await page.waitForTimeout(2_000);

  const footer = page.locator(BILIBILI_COVER_DONE_BUTTON_SELECTOR).first();
  const doneButton = (await footer.count())
    ? await waitForScopedButtonByText(page.locator("div.cover-select-footer-pick").first(), BILIBILI_COVER_DONE_LABELS, timeoutMs)
    : await waitForButtonByText(page, BILIBILI_COVER_DONE_LABELS, timeoutMs);
  await doneButton.click({ force: true, timeout: 5_000 });
  await page.waitForTimeout(1_000);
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
    await dismissNotificationDialog(page);
    const button = await waitForVisibleLocator(page, BILIBILI_PUBLISH_BUTTON_SELECTORS, 1_000)
      .catch(() => waitForButtonByText(page, BILIBILI_PUBLISH_BUTTON_LABELS, 1_000))
      .catch(() => null);
    if (!button) {
      await page.waitForTimeout(500);
      continue;
    }

    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("bilibili publish button never became enabled");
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

    if (bodyText.includes("稿件投递成功") || bodyText.includes("投稿成功")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (BILIBILI_QUEUED_MARKERS.some((marker) => bodyText.includes(marker))) {
      return {
        status: "queued",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && !currentUrl.includes("/platform/upload/video/frame")) {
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

export function buildBilibiliVideoTitle(draft: DraftRecord): string {
  const explicitTitle = draft.title?.trim();
  if (explicitTitle) {
    return explicitTitle.slice(0, 80);
  }

  const fallback = draft.text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  if (!fallback) {
    throw new Error("bilibili requires a title or non-empty text");
  }

  return fallback.slice(0, 80);
}

function resolveBilibiliPlatformOptions(draft: DraftRecord): BilibiliDraftPlatformOptions | undefined {
  return draft.platformOptions?.bilibili;
}

function listConfiguredBilibiliPlatformOptionKeys(
  options: BilibiliDraftPlatformOptions | undefined
): string[] {
  if (!options) {
    return [];
  }

  const configured: string[] = [];
  if (options.tid !== undefined) {
    configured.push("tid");
  }
  if (options.copyright !== undefined) {
    configured.push("copyright");
  }
  if (options.source !== undefined) {
    configured.push("source");
  }
  if (options.dynamic !== undefined) {
    configured.push("dynamic");
  }
  if (options.subtitleOpen !== undefined) {
    configured.push("subtitleOpen");
  }
  if (options.subtitleLan !== undefined) {
    configured.push("subtitleLan");
  }
  if (options.nativeScheduledFor !== undefined) {
    configured.push("nativeScheduledFor");
  }

  return configured;
}

function resolveBilibiliNativeScheduledAt(nativeScheduledFor: string | undefined): number | undefined {
  if (!nativeScheduledFor) {
    return undefined;
  }

  const parsed = new Date(nativeScheduledFor);
  if (Number.isNaN(parsed.valueOf())) {
    throw new Error("platformOptions.bilibili.nativeScheduledFor must be a valid datetime string");
  }

  const unixTime = Math.floor(parsed.valueOf() / 1000);
  const minAllowedUnixTime = Math.floor(Date.now() / 1000) + 7_200;
  if (unixTime <= minAllowedUnixTime) {
    throw new Error("platformOptions.bilibili.nativeScheduledFor must be at least 2 hours in the future");
  }

  return unixTime;
}

function collectBilibiliPlatformOptionErrors(
  draft: DraftRecord,
  publishStrategy: BilibiliPublishStrategy
): string[] {
  const options = resolveBilibiliPlatformOptions(draft);
  if (!options) {
    return [];
  }

  const errors: string[] = [];
  if (publishStrategy === "browser") {
    for (const fieldName of listConfiguredBilibiliPlatformOptionKeys(options)) {
      errors.push(
        `bilibili browser strategy does not support platformOptions.bilibili.${fieldName}; switch to API strategy`
      );
    }
    return errors;
  }

  if (options.source && options.copyright !== 2) {
    errors.push("platformOptions.bilibili.source requires platformOptions.bilibili.copyright=2");
  }

  if (options.copyright === 2 && !options.source?.trim()) {
    errors.push("platformOptions.bilibili.copyright=2 requires platformOptions.bilibili.source");
  }

  if (options.nativeScheduledFor) {
    try {
      resolveBilibiliNativeScheduledAt(options.nativeScheduledFor);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  return errors;
}

function resolveBilibiliApiPublishOptions(draft: DraftRecord, defaultTid: number) {
  const options = resolveBilibiliPlatformOptions(draft);

  return {
    copyright: options?.copyright,
    dtime: resolveBilibiliNativeScheduledAt(options?.nativeScheduledFor),
    dynamic: options?.dynamic,
    source: options?.source,
    subtitle: {
      lan: options?.subtitleLan,
      open: options?.subtitleOpen ?? false
    },
    tid: options?.tid ?? defaultTid
  };
}

export interface BilibiliBrowserConnectorOptions {
  apiPublish?: typeof publishVideoViaBilibiliApi;
  authService?: BilibiliAuthStore;
  defaultTid?: number;
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  publishStrategy?: BilibiliPublishStrategy;
  uploadTimeoutMs?: number;
}

export class BilibiliBrowserConnector implements BrowserAutomationConnector {
  readonly id = "bilibili";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly publishStrategy: BilibiliPublishStrategy;

  private readonly defaultTid: number;

  private readonly uploadTimeoutMs: number;

  private readonly apiPublish: typeof publishVideoViaBilibiliApi;

  private readonly authService: BilibiliAuthStore;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: BilibiliBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BILIBILI_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit = options.enableSubmit ?? parseBooleanEnv(process.env.ASP_BILIBILI_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BILIBILI_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.publishStrategy = options.publishStrategy ?? parseStrategyEnv(process.env.ASP_BILIBILI_PUBLISH_STRATEGY, "api");
    this.defaultTid = options.defaultTid ?? parseIntegerEnv(process.env.ASP_BILIBILI_DEFAULT_TID, 231);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_BILIBILI_BROWSER_UPLOAD_TIMEOUT_MS, 60_000);
    this.apiPublish = options.apiPublish ?? publishVideoViaBilibiliApi;
    this.authService = options.authService ?? new BilibiliAuthService({ cwd: process.cwd() });
  }

  getCapabilities(): PlatformCapability {
    return getBilibiliCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a Bilibili target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("bilibili requires a title or non-empty text");
    }

    for (const target of targets) {
      if (target.mode !== "video") {
        errors.push("bilibili browser connector currently supports video mode only");
        continue;
      }

      if (videoCount === 0) {
        errors.push("bilibili video publishing requires at least one video");
      }

      if (videoCount > 1) {
        errors.push("bilibili browser connector currently supports a single video asset");
      }

      if (imageCount > 0) {
        errors.push("bilibili video publishing currently ignores image assets; upload a single video only");
      }
    }

    errors.push(...collectBilibiliPlatformOptionErrors(draft, this.publishStrategy));

    return {
      errors,
      ok: errors.length === 0
    };
  }

  async buildPublishPlan(draft: DraftRecord): Promise<BrowserPublishPlan> {
    const target = draft.targets.find((item) => item.platform === this.id);
    if (!target) {
      throw new Error("draft does not include a Bilibili target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "bilibili-browser",
      entryUrl: BILIBILI_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open the Bilibili creator upload page",
        "verify the persistent browser profile is logged in",
        this.enableSubmit && this.publishStrategy === "api"
          ? "reuse the authenticated browser profile cookies for the Bilibili creator APIs"
          : "upload a single video through the native file input",
        this.enableSubmit && this.publishStrategy === "api"
          ? "upload the video and optional cover through the Bilibili creator APIs"
          : "fill the title and optional description fields",
        this.enableSubmit && this.publishStrategy === "api"
          ? "submit the稿件 through the Bilibili creator API and capture the final BV id"
          : this.enableSubmit
            ? "submit the稿件 when the publish control is enabled"
            : "stop before submit for dry-run safety"
      ]
    };
  }

  private async publishViaBrowserComposer(
    page: Page,
    draft: DraftRecord,
    videos: DraftMedia[],
    coverImagePath: string | undefined,
    title: string
  ): Promise<{ externalId?: string; status: "published" | "queued"; url: string }> {
    await dismissLocalDraftPrompt(page, this.editorTimeoutMs);
    await attachVideo(page, videos, this.uploadTimeoutMs);
    await fillTitle(page, title, this.editorTimeoutMs);
    await fillDescription(page, draft.text, this.editorTimeoutMs);
    await fillTags(page, draft.tags, this.editorTimeoutMs);
    if (coverImagePath) {
      await uploadCover(page, coverImagePath, this.editorTimeoutMs);
    }

    const publishButton = await waitUntilPublishButtonReady(page, this.uploadTimeoutMs);
    if (!this.enableSubmit) {
      return {
        status: "queued",
        url: page.url()
      };
    }

    await submitPublishButton(publishButton);
    return waitForPublishResult(page, this.publishTimeoutMs);
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`bilibili browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const videos = draft.media.filter((item) => item.kind === "video");
    const coverImagePath = resolveBilibiliCoverImagePath(draft);
    const title = buildBilibiliVideoTitle(draft);
    const videoPayload = await buildFilePayload(videos[0]!, 0);
    const coverPayload = coverImagePath ? await buildPathPayload(coverImagePath, "image/png") : undefined;

    if (this.enableSubmit && this.publishStrategy === "api") {
      const storedCookies = this.authService.getCookies(plan.accountKey);
      if (storedCookies?.length) {
        try {
          const apiResult = await this.publishViaManagedApiAuth(storedCookies, draft, videoPayload, coverPayload, title);
          return {
            auditId: createId("audit"),
            jobId: createId("job"),
            results: [
              {
                externalId: apiResult.externalId,
                platform: this.id,
                status: apiResult.status,
                url: apiResult.url
              }
            ],
            status: "published"
          };
        } catch (error) {
          // Stored API auth is a fast path. Fall back to the managed browser profile before failing.
          void error;
        }
      }
    }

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

          if (this.enableSubmit && this.publishStrategy === "api") {
            const cookies = extractRequiredBilibiliCookies(
              await page.context().cookies([BILIBILI_LOGIN_URL, BILIBILI_ENTRY_URL])
            );
            await this.authService.saveCookies({
              accountId: plan.accountKey,
              cookies,
              source: "browser_profile"
            });
            return this.publishViaManagedApiAuth(cookies, draft, videoPayload, coverPayload, title);
          }

          return this.publishViaBrowserComposer(page, draft, videos, coverImagePath, title);
        });

        return {
          auditId: createId("audit"),
          jobId: createId("job"),
          results: [
            {
              externalId: publishResult.externalId,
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

  private async publishViaManagedApiAuth(
    cookies: readonly BilibiliCookieRecord[],
    draft: DraftRecord,
    video: MemoryFilePayload,
    cover: MemoryFilePayload | undefined,
    title: string
  ): Promise<{ externalId?: string; status: "published"; url: string }> {
    const apiOptions = resolveBilibiliApiPublishOptions(draft, this.defaultTid);
    const apiResult = await this.apiPublish({
      cookies,
      copyright: apiOptions.copyright,
      cover,
      dtime: apiOptions.dtime,
      description: draft.text,
      dynamic: apiOptions.dynamic,
      source: apiOptions.source,
      subtitle: apiOptions.subtitle,
      tags: draft.tags,
      tid: apiOptions.tid,
      title,
      video
    });

    return {
      externalId: apiResult.bvid,
      status: "published",
      url: apiResult.url
    };
  }
}

export const bilibiliBrowserDefaults = {
  entryUrl: BILIBILI_ENTRY_URL,
  loginUrl: BILIBILI_LOGIN_URL
};
