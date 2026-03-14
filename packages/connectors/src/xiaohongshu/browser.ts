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
  type PublishResult,
  getPlatformCapabilities
} from "../../../schemas/src/index.js";

const XIAOHONGSHU_IMAGE_ENTRY_URL = "https://creator.xiaohongshu.com/publish/publish?target=image";
const XIAOHONGSHU_VIDEO_ENTRY_URL = "https://creator.xiaohongshu.com/publish/publish?from=homepage&target=video";
const XIAOHONGSHU_LOGIN_URL = "https://creator.xiaohongshu.com/";
const XIAOHONGSHU_NOTE_MANAGER_URL = "https://creator.xiaohongshu.com/new/note-manager";
const XIAOHONGSHU_TITLE_SELECTORS = [
  'input.d-text',
  'input[placeholder*="标题"]',
  'input[placeholder*="请输入标题"]',
  'input[type="text"]'
];
const XIAOHONGSHU_EDITOR_SELECTORS = [
  '.ql-editor[contenteditable="true"]',
  'div[contenteditable="true"][data-placeholder*="描述"]',
  'div[contenteditable="true"]'
];
const XIAOHONGSHU_IMAGE_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="image"]',
  'input[type="file"]'
];
const XIAOHONGSHU_VIDEO_FILE_INPUT_SELECTORS = [
  'div[class*="upload-content"] input.upload-input',
  'input.upload-input',
  'input[type="file"][accept*="video"]',
  'input[type="file"]'
];
const XIAOHONGSHU_VIDEO_COVER_TRIGGER_SELECTORS = [
  'div:has-text("选择封面")',
  "div.noCover.uploadCover",
  'div[class*="uploadCover"]',
  'div[class*="cover"]'
];
const XIAOHONGSHU_VIDEO_COVER_MODAL_SELECTORS = [
  "div.semi-modal-content",
  'div[class*="semi-modal-content"]',
  'div[role="dialog"]'
];
const XIAOHONGSHU_VIDEO_COVER_PORTRAIT_LABELS = ["设置竖封面", "竖封面"];
const XIAOHONGSHU_VIDEO_COVER_FILE_INPUT_SELECTORS = [
  "div[class^='semi-upload upload'] input.semi-upload-hidden-input",
  "input.semi-upload-hidden-input",
  "input[accept='image/png, image/jpeg, image/*']",
  'input[type="file"][accept*="image"]',
  'input[type="file"]'
];
const XIAOHONGSHU_VIDEO_COVER_DONE_SELECTORS = [
  "div[class*='extractFooter'] button",
  "div[class*='footer'] button",
  "button"
];
const XIAOHONGSHU_VIDEO_COVER_DONE_LABELS = ["确定", "完成"];
const XIAOHONGSHU_PUBLISH_BUTTON_LABELS = ["发布", "立即发布"];
const XIAOHONGSHU_LOGIN_MARKERS = ["扫码登录", "手机号登录", "登录后继续", "登录后创作"];
const XIAOHONGSHU_IMAGE_READY_MARKERS = ["上传图片", "上传图文", "文字配图"];
const XIAOHONGSHU_VIDEO_READY_MARKERS = ["上传视频", "视频封面", "添加话题", "作品标题", "更换视频"];
const XIAOHONGSHU_VIDEO_UPLOAD_SUCCESS_MARKERS = ["上传成功", "重新上传", "更换视频", "视频封面"];
const XIAOHONGSHU_NOTE_MANAGER_READY_MARKERS = ["笔记管理", "内容管理", "审核中", "已发布", "全部笔记"];
const XIAOHONGSHU_NOTE_MANAGER_QUEUED_MARKERS = ["审核中", "处理中", "发布中"];
const XIAOHONGSHU_NOTE_MANAGER_PUBLISHED_MARKERS = ["已发布", "发布成功"];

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

function getXiaohongshuCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "xiaohongshu");
  if (!capability) {
    throw new Error("xiaohongshu capability is not defined");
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

  return media.kind === "video" ? `video-${index + 1}.mp4` : `image-${index + 1}.png`;
}

async function buildFilePayload(media: DraftMedia, index: number): Promise<MemoryFilePayload> {
  if (media.localPath) {
    return {
      buffer: await readFile(media.localPath),
      mimeType: media.mimeType ?? (media.kind === "video" ? "video/mp4" : "image/png"),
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
    mimeType: media.mimeType ?? response.headers.get("content-type") ?? (media.kind === "video" ? "video/mp4" : "image/png"),
    name: inferFileName(media, index)
  };
}

async function buildPathPayload(filePath: string, fallbackMimeType: string): Promise<MemoryFilePayload> {
  return {
    buffer: await readFile(filePath),
    mimeType: fallbackMimeType,
    name: path.basename(filePath)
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
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const buttons = page.locator("button");
    const count = await buttons.count();

    for (let index = 0; index < count; index += 1) {
      const locator = buttons.nth(index);
      const text = (await locator.textContent())?.trim() ?? "";
      if (!text) {
        continue;
      }

      if (labels.some((label) => text.includes(label))) {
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

  throw new Error(`no visible button matched labels: ${labels.join(", ")}`);
}

function buildTextPattern(labels: readonly string[]): RegExp {
  const escaped = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(escaped.join("|"));
}

async function waitForTextLocator(page: Page, labels: readonly string[], timeoutMs: number): Promise<Locator> {
  const selectors = ["button", "[role='button']", "span", "div"];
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

async function readBodyText(page: Page, maxLength = 8_000): Promise<string> {
  return ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, maxLength);
}

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!currentUrl.startsWith("https://creator.xiaohongshu.com/")) {
    return true;
  }

  const bodyText = await readBodyText(page, 4_000);
  return XIAOHONGSHU_LOGIN_MARKERS.some((marker) => bodyText.includes(marker));
}

async function assertAuthenticated(page: Page): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error(
      "xiaohongshu browser profile is not logged in; complete login once with the persistent profile and retry"
    );
  }
}

async function assertLoggedIn(page: Page, timeoutMs: number, mode: "text_image" | "video"): Promise<void> {
  await assertAuthenticated(page);

  try {
    const selectors = mode === "video" ? XIAOHONGSHU_VIDEO_FILE_INPUT_SELECTORS : XIAOHONGSHU_IMAGE_FILE_INPUT_SELECTORS;
    await waitForAttachedLocator(page, selectors, timeoutMs);
    const bodyText = await readBodyText(page, 4_000);
    const readyMarkers = mode === "video" ? XIAOHONGSHU_VIDEO_READY_MARKERS : XIAOHONGSHU_IMAGE_READY_MARKERS;
    const hasReadyMarker = readyMarkers.some((marker) => bodyText.includes(marker));
    if (!hasReadyMarker) {
      throw new Error("xiaohongshu upload surface was not detected");
    }
  } catch {
    if (await detectLoginWall(page)) {
      throw new Error(
        "xiaohongshu browser profile is not logged in; complete login once with the persistent profile and retry"
      );
    }

    throw new Error(
      "xiaohongshu publish editor was not found; the profile may be logged out or the page structure may have changed"
    );
  }
}

export function buildXiaohongshuTitle(draft: DraftRecord): string {
  const explicitTitle = draft.title?.trim();
  if (explicitTitle) {
    return explicitTitle.slice(0, 20);
  }

  const fallback = draft.text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  if (!fallback) {
    throw new Error("xiaohongshu requires a title or non-empty text");
  }

  return fallback.slice(0, 20);
}

async function fillTitle(page: Page, title: string, timeoutMs: number): Promise<void> {
  const input = await waitForVisibleLocator(page, XIAOHONGSHU_TITLE_SELECTORS, timeoutMs);
  await input.click();
  await input.fill(title);
}

async function fillEditor(page: Page, text: string, timeoutMs: number): Promise<void> {
  const editor = await waitForVisibleLocator(page, XIAOHONGSHU_EDITOR_SELECTORS, timeoutMs);
  await editor.click();

  const selectAllShortcut = process.platform === "darwin" ? "Meta+A" : "Control+A";
  await page.keyboard.press(selectAllShortcut);
  await page.keyboard.press("Delete");
  await page.keyboard.insertText(text);
}

async function appendTagsToEditor(page: Page, tags: readonly string[], timeoutMs: number): Promise<void> {
  if (tags.length === 0) {
    return;
  }

  const editor = await waitForVisibleLocator(page, XIAOHONGSHU_EDITOR_SELECTORS, timeoutMs);
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");

  for (const tag of tags) {
    const normalized = tag.trim().replace(/^#/, "");
    if (!normalized) {
      continue;
    }

    await page.keyboard.insertText(`#${normalized}`);
    await page.keyboard.press("Space");
    await page.waitForTimeout(400);
  }
}

async function attachImages(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, XIAOHONGSHU_IMAGE_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
  await page.waitForTimeout(3_000);
}

async function attachVideo(page: Page, media: DraftMedia, timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, XIAOHONGSHU_VIDEO_FILE_INPUT_SELECTORS, timeoutMs);
  const file = await buildFilePayload(media, 0);
  await fileInput.setInputFiles(file);
  await page.waitForTimeout(2_000);
}

async function waitForVideoUploadCompletion(page: Page, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const bodyText = await readBodyText(page, 10_000);
    if (bodyText.includes("上传失败")) {
      throw new Error("xiaohongshu video upload failed");
    }

    if (XIAOHONGSHU_VIDEO_UPLOAD_SUCCESS_MARKERS.some((marker) => bodyText.includes(marker))) {
      return;
    }

    const stageNodes = page.locator("div.stage");
    const stageCount = await stageNodes.count().catch(() => 0);
    for (let index = 0; index < stageCount; index += 1) {
      const text = (await stageNodes.nth(index).textContent().catch(() => ""))?.trim() ?? "";
      if (text.includes("上传成功")) {
        return;
      }
    }

    await page.waitForTimeout(500);
  }

  throw new Error("xiaohongshu video upload did not reach a ready state before timeout");
}

export function resolveXiaohongshuVideoCoverImagePath(draft: DraftRecord): string | undefined {
  return draft.media.find((item) => item.kind === "video")?.coverImagePath;
}

async function openVideoCoverModal(page: Page, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    for (const selector of XIAOHONGSHU_VIDEO_COVER_TRIGGER_SELECTORS) {
      const candidates = page.locator(selector);
      const count = await candidates.count().catch(() => 0);
      for (let index = 0; index < count; index += 1) {
        const candidate = candidates.nth(index);
        try {
          await candidate.waitFor({ state: "visible", timeout: 500 });
        } catch {
          continue;
        }

        try {
          await candidate.click({ timeout: 5_000 });
        } catch {
          try {
            await candidate.click({ force: true, timeout: 5_000 });
          } catch {
            continue;
          }
        }

        try {
          await waitForAttachedLocator(page, XIAOHONGSHU_VIDEO_COVER_FILE_INPUT_SELECTORS, 1_500);
          return;
        } catch {
          try {
            await waitForVisibleLocator(page, XIAOHONGSHU_VIDEO_COVER_MODAL_SELECTORS, 1_500);
            return;
          } catch {
            // try next trigger candidate
          }
        }
      }
    }

    await page.waitForTimeout(300);
  }

  throw new Error("xiaohongshu cover modal could not be opened");
}

async function uploadVideoCover(page: Page, coverImagePath: string, timeoutMs: number): Promise<void> {
  await openVideoCoverModal(page, timeoutMs);

  try {
    await waitForVisibleLocator(page, XIAOHONGSHU_VIDEO_COVER_MODAL_SELECTORS, Math.min(timeoutMs, 5_000));
  } catch {
    // Some variants skip an obvious modal wrapper.
  }

  try {
    const portraitTab = await waitForTextLocator(page, XIAOHONGSHU_VIDEO_COVER_PORTRAIT_LABELS, 2_000);
    await portraitTab.click({ timeout: 5_000 });
    await page.waitForTimeout(500);
  } catch {
    // Not every variant exposes a portrait-tab switch.
  }

  const fileInput = await waitForAttachedLocator(page, XIAOHONGSHU_VIDEO_COVER_FILE_INPUT_SELECTORS, timeoutMs);
  const payload = await buildPathPayload(coverImagePath, "image/png");
  await fileInput.setInputFiles(payload);
  await page.waitForTimeout(2_000);

  for (const selector of XIAOHONGSHU_VIDEO_COVER_DONE_SELECTORS) {
    const buttons = page.locator(selector);
    const count = await buttons.count().catch(() => 0);
    for (let index = 0; index < count; index += 1) {
      const locator = buttons.nth(index);
      const text = (await locator.textContent().catch(() => ""))?.trim() ?? "";
      if (!text || !XIAOHONGSHU_VIDEO_COVER_DONE_LABELS.some((label) => text.includes(label))) {
        continue;
      }

      try {
        await locator.click({ timeout: 5_000 });
        await page.waitForTimeout(1_500);
        return;
      } catch {
        try {
          await locator.click({ force: true, timeout: 5_000 });
          await page.waitForTimeout(1_500);
          return;
        } catch {
          // keep probing
        }
      }
    }
  }

  try {
    const doneControl = await waitForTextLocator(page, XIAOHONGSHU_VIDEO_COVER_DONE_LABELS, 3_000);
    await doneControl.click({ force: true, timeout: 5_000 });
    await page.waitForTimeout(1_500);
    return;
  } catch {
    // Some variants auto-apply and close the modal after upload.
  }

  try {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1_000);
  } catch {
    // best effort only
  }

  try {
    await page.waitForFunction(
      (selectors) => !selectors.some((selector) => document.querySelector(selector)),
      XIAOHONGSHU_VIDEO_COVER_MODAL_SELECTORS,
      {
        timeout: 3_000
      }
    );
    return;
  } catch {
    // If the modal is still present, keep going without failing the whole publish.
  }

  await page.waitForTimeout(1_500);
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
    const button = await waitForButtonByText(page, XIAOHONGSHU_PUBLISH_BUTTON_LABELS, 2_000);
    if (!(await isLocatorDisabled(button))) {
      return button;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("xiaohongshu publish button never became enabled");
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
  const classifyCurrentPage = async (): Promise<{ status: "published" | "queued"; url: string } | undefined> => {
    const currentUrl = page.url();
    if (currentUrl.includes("/publish/success") || currentUrl.includes("/new/note-manager")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    const bodyText = ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, 8_000);
    if (bodyText.includes("发布成功")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    if (currentUrl !== startUrl && !currentUrl.includes("/publish/publish")) {
      return {
        status: "published",
        url: currentUrl
      };
    }

    return undefined;
  };

  const immediateResult = await classifyCurrentPage();
  if (immediateResult) {
    return immediateResult;
  }

  try {
    await page.waitForURL(
      (url) => {
        const href = url.toString();
        return href.includes("/publish/success") || href.includes("/new/note-manager");
      },
      { timeout: timeoutMs }
    );

    return {
      status: "published",
      url: page.url()
    };
  } catch {
    const delayedResult = await classifyCurrentPage();
    if (delayedResult) {
      return delayedResult;
    }

    return {
      status: "queued",
      url: page.url()
    };
  }
}

function normalizeXiaohongshuUrl(candidate: string): string | undefined {
  if (!candidate) {
    return undefined;
  }

  try {
    const url = new URL(candidate, "https://creator.xiaohongshu.com");
    if (url.hostname === "creator.xiaohongshu.com") {
      if (url.pathname.startsWith("/new/note-manager")) {
        return url.toString();
      }

      if (url.pathname.startsWith("/publish/success")) {
        return url.toString();
      }
    }

    if (url.hostname === "www.xiaohongshu.com" || url.hostname.endsWith(".xiaohongshu.com")) {
      return url.toString();
    }
  } catch {
    return undefined;
  }

  return undefined;
}

type NoteManagerCandidate = {
  href?: string;
  text: string;
};

async function inspectLatestNoteManagerEntry(
  page: Page,
  title: string,
  timeoutMs: number
): Promise<{ status: "published" | "queued"; url: string } | undefined> {
  const needle = title.trim().slice(0, 12);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    await page.goto(XIAOHONGSHU_NOTE_MANAGER_URL, {
      waitUntil: "domcontentloaded"
    });
    await assertAuthenticated(page);

    const bodyText = await readBodyText(page, 20_000);
    const hasReadyMarker = XIAOHONGSHU_NOTE_MANAGER_READY_MARKERS.some((marker) => bodyText.includes(marker));
    if (!hasReadyMarker) {
      await page.waitForTimeout(1_000);
      continue;
    }

    if (bodyText.includes(needle)) {
      return {
        status: "published",
        url: page.url()
      };
    }

    const candidate = await page.evaluate((input) => {
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
      const target = input.needle;
      const nodes = Array.from(document.querySelectorAll("a, article, li, div"));

      for (const node of nodes) {
        const text = normalize(node.textContent || "");
        if (!text || !text.includes(target)) {
          continue;
        }

        const anchor = (node.closest("a[href]") as HTMLAnchorElement | null) ??
          (node.querySelector?.("a[href]") as HTMLAnchorElement | null);

        return {
          href: anchor?.getAttribute("href") || undefined,
          text
        };
      }

      return undefined;
    }, { needle }) as NoteManagerCandidate | undefined;

    if (!candidate) {
      await page.waitForTimeout(1_000);
      continue;
    }

    const normalizedUrl = normalizeXiaohongshuUrl(candidate.href ?? "") ?? page.url();
    if (XIAOHONGSHU_NOTE_MANAGER_PUBLISHED_MARKERS.some((marker) => candidate.text.includes(marker))) {
      return {
        status: "published",
        url: normalizedUrl
      };
    }

    if (XIAOHONGSHU_NOTE_MANAGER_QUEUED_MARKERS.some((marker) => candidate.text.includes(marker))) {
      return {
        status: "queued",
        url: normalizedUrl
      };
    }

    return {
      status: "published",
      url: normalizedUrl
    };
  }

  return undefined;
}

export interface XiaohongshuBrowserConnectorOptions {
  editorTimeoutMs?: number;
  enableSubmit?: boolean;
  publishTimeoutMs?: number;
  uploadTimeoutMs?: number;
}

export class XiaohongshuBrowserConnector implements BrowserAutomationConnector {
  readonly id = "xiaohongshu";

  private readonly editorTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly publishTimeoutMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: XiaohongshuBrowserConnectorOptions = {}
  ) {
    this.editorTimeoutMs =
      options.editorTimeoutMs ?? parseTimeoutEnv(process.env.ASP_XIAOHONGSHU_BROWSER_EDITOR_TIMEOUT_MS, 20_000);
    this.enableSubmit = options.enableSubmit ?? parseBooleanEnv(process.env.ASP_XIAOHONGSHU_BROWSER_ENABLE_SUBMIT, false);
    this.publishTimeoutMs =
      options.publishTimeoutMs ?? parseTimeoutEnv(process.env.ASP_XIAOHONGSHU_BROWSER_PUBLISH_TIMEOUT_MS, 30_000);
    this.uploadTimeoutMs =
      options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_XIAOHONGSHU_BROWSER_UPLOAD_TIMEOUT_MS, 45_000);
  }

  getCapabilities(): PlatformCapability {
    return getXiaohongshuCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const targets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (targets.length === 0) {
      errors.push("draft does not include a Xiaohongshu target");
    }

    if (draft.text.trim().length === 0 && !draft.title?.trim()) {
      errors.push("xiaohongshu requires non-empty text or title");
    }

    for (const target of targets) {
      if (target.mode === "text_image") {
        if (imageCount === 0) {
          errors.push("xiaohongshu text_image publishing requires at least one image");
        }

        if (imageCount > 18) {
          errors.push("xiaohongshu supports at most 18 images in text_image mode");
        }

        if (videoCount > 0) {
          errors.push("xiaohongshu text_image publishing does not accept video assets");
        }

        continue;
      }

      if (target.mode === "video") {
        if (videoCount === 0) {
          errors.push("xiaohongshu video publishing requires a single video asset");
        }

        if (videoCount > 1) {
          errors.push("xiaohongshu video publishing supports a single video asset");
        }

        if (imageCount > 0) {
          errors.push("xiaohongshu video publishing does not accept image assets; use coverImagePath on the video media");
        }

        continue;
      }

      errors.push(`xiaohongshu browser connector does not support mode: ${target.mode}`);
    }

    return {
      errors,
      ok: errors.length === 0
    };
  }

  async buildPublishPlan(draft: DraftRecord): Promise<BrowserPublishPlan> {
    const target = draft.targets.find((item) => item.platform === this.id);
    if (!target) {
      throw new Error("draft does not include a Xiaohongshu target");
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);
    const isVideoMode = target.mode === "video";

    return {
      accountKey,
      connectorId: "xiaohongshu-browser",
      entryUrl: isVideoMode ? XIAOHONGSHU_VIDEO_ENTRY_URL : XIAOHONGSHU_IMAGE_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: isVideoMode
        ? [
            "open the Xiaohongshu creator publish page for video notes",
            "verify the persistent browser profile is logged in",
            "upload the video through the native file input and wait for upload success",
            "fill title and body content into the publish editor",
            this.enableSubmit ? "submit the video note when the publish control is enabled" : "stop before submit for dry-run safety"
          ]
        : [
            "open the Xiaohongshu creator publish page for image notes",
            "verify the persistent browser profile is logged in",
            "upload note images through the native file input",
            "fill title and body content into the publish editor",
            this.enableSubmit ? "submit the note when the publish control is enabled" : "stop before submit for dry-run safety"
          ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`xiaohongshu browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const target = draft.targets.find((item) => item.platform === this.id);
    if (!target) {
      throw new Error("draft does not include a Xiaohongshu target");
    }

    const images = draft.media.filter((item) => item.kind === "image");
    const video = draft.media.find((item) => item.kind === "video");
    const title = buildXiaohongshuTitle(draft);
    const isVideoMode = target.mode === "video";
    const coverImagePath = isVideoMode ? resolveXiaohongshuVideoCoverImagePath(draft) : undefined;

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

          await assertLoggedIn(page, this.editorTimeoutMs, target.mode);
          if (isVideoMode) {
            if (!video) {
              throw new Error("xiaohongshu video publishing requires a single video asset");
            }

            await attachVideo(page, video, this.uploadTimeoutMs);
            await waitForVideoUploadCompletion(page, this.uploadTimeoutMs);
            if (coverImagePath) {
              await uploadVideoCover(page, coverImagePath, this.editorTimeoutMs);
            }
          } else {
            await attachImages(page, images, this.uploadTimeoutMs);
          }

          await fillTitle(page, title, this.editorTimeoutMs);
          await fillEditor(page, draft.text, this.editorTimeoutMs);
          await appendTagsToEditor(page, draft.tags, this.editorTimeoutMs);

          const publishButton = await waitUntilPublishButtonReady(page, this.uploadTimeoutMs);
          if (this.enableSubmit) {
            await submitPublishButton(publishButton);
            const initialResult = await waitForPublishResult(page, this.publishTimeoutMs);
            const managerResult = await inspectLatestNoteManagerEntry(page, title, 8_000);
            return managerResult ?? initialResult;
          }

          return {
            status: "skipped" as const,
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

  async reconcileQueuedResult(draft: DraftRecord): Promise<PublishResult | undefined> {
    const target = draft.targets.find((item) => item.platform === this.id);
    if (!target) {
      return undefined;
    }

    const accountKey = target.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);
    const title = buildXiaohongshuTitle(draft);

    const session = await this.browserManager.acquireSession({
      accountKey,
      platform: this.id,
      preferredProfileId: profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      writeAccess: false
    });

    try {
      const browserPage = await session.openPage(XIAOHONGSHU_NOTE_MANAGER_URL);
      try {
        return await browserPage.run(async (pageHandle) => {
          const page = pageHandle as Page;
          const reconciled = await inspectLatestNoteManagerEntry(page, title, this.publishTimeoutMs + 15_000);
          if (!reconciled) {
            return undefined;
          }

          return {
            accountId: accountKey,
            connectorId: "xiaohongshu-browser",
            platform: this.id,
            status: reconciled.status,
            url: reconciled.url
          } satisfies PublishResult;
        });
      } finally {
        await browserPage.close();
      }
    } finally {
      await session.release();
    }
  }
}

export const xiaohongshuBrowserDefaults = {
  entryUrl: XIAOHONGSHU_IMAGE_ENTRY_URL,
  loginUrl: XIAOHONGSHU_LOGIN_URL
};
