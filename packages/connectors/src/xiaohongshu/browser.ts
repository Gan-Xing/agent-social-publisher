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

const XIAOHONGSHU_ENTRY_URL = "https://creator.xiaohongshu.com/publish/publish?target=image";
const XIAOHONGSHU_LOGIN_URL = "https://creator.xiaohongshu.com/";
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
const XIAOHONGSHU_FILE_INPUT_SELECTORS = [
  'input[type="file"][accept*="image"]',
  'input[type="file"]'
];
const XIAOHONGSHU_PUBLISH_BUTTON_LABELS = ["发布", "立即发布"];
const XIAOHONGSHU_LOGIN_MARKERS = ["扫码登录", "手机号登录", "登录后继续", "登录后创作"];
const XIAOHONGSHU_READY_MARKERS = ["上传图片", "上传图文", "文字配图"];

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

async function detectLoginWall(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  if (!currentUrl.startsWith("https://creator.xiaohongshu.com/")) {
    return true;
  }

  const bodyText = ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, 4_000);
  return XIAOHONGSHU_LOGIN_MARKERS.some((marker) => bodyText.includes(marker));
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  if (await detectLoginWall(page)) {
    throw new Error(
      "xiaohongshu browser profile is not logged in; complete login once with the persistent profile and retry"
    );
  }

  try {
    await waitForAttachedLocator(page, XIAOHONGSHU_FILE_INPUT_SELECTORS, timeoutMs);
    const bodyText = ((await page.locator("body").textContent().catch(() => "")) ?? "").slice(0, 4_000);
    const hasReadyMarker = XIAOHONGSHU_READY_MARKERS.some((marker) => bodyText.includes(marker));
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

async function attachImages(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  const fileInput = await waitForAttachedLocator(page, XIAOHONGSHU_FILE_INPUT_SELECTORS, timeoutMs);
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
      if (target.mode !== "text_image") {
        errors.push("xiaohongshu browser connector currently supports text_image mode only");
        continue;
      }

      if (imageCount === 0) {
        errors.push("xiaohongshu text_image publishing requires at least one image");
      }

      if (imageCount > 18) {
        errors.push("xiaohongshu supports at most 18 images in text_image mode");
      }

      if (videoCount > 0) {
        errors.push("xiaohongshu text_image publishing does not accept video assets");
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
      throw new Error("draft does not include a Xiaohongshu target");
    }

    const accountKey = target.accountId ?? "default";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "xiaohongshu-browser",
      entryUrl: XIAOHONGSHU_ENTRY_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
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
    const title = buildXiaohongshuTitle(draft);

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
}

export const xiaohongshuBrowserDefaults = {
  entryUrl: XIAOHONGSHU_ENTRY_URL,
  loginUrl: XIAOHONGSHU_LOGIN_URL
};
