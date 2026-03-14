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
  type PublishResult,
  type PublishReceipt,
  getPlatformCapabilities
} from "../../../schemas/src/index.js";

const X_HOME_URL = "https://x.com/home";
const X_LOGIN_URL_PATTERNS = ["/i/flow/login", "/login"];
const X_COMPOSER_SELECTORS = [
  'div[data-testid="tweetTextarea_0"] div[data-contents="true"]',
  'div[data-testid="tweetTextarea_0"] [contenteditable="true"]',
  'div[role="textbox"][contenteditable="true"]'
];
const X_FILE_INPUT_SELECTORS = [
  'input[data-testid="fileInput"]',
  'input[type="file"]'
];
const X_POST_BUTTON_SELECTORS = [
  'button[data-testid="tweetButtonInline"]',
  'button[data-testid="tweetButton"]'
];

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

function getXCapability(): PlatformCapability {
  const capability = getPlatformCapabilities().find((item) => item.platform === "x");
  if (!capability) {
    throw new Error("x capability is not defined");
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

  const extension = media.kind === "video" ? ".mp4" : ".png";
  return `${media.kind}-${index + 1}${extension}`;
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
    mimeType: media.mimeType ?? response.headers.get("content-type") ?? "application/octet-stream",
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

async function waitForPostButton(page: Page, timeoutMs: number): Promise<Locator> {
  try {
    return await waitForVisibleLocator(page, X_POST_BUTTON_SELECTORS, timeoutMs);
  } catch {
    return waitForButtonByText(page, ["Post", "发帖", "發佈", "发布"], timeoutMs);
  }
}

async function assertLoggedIn(page: Page, timeoutMs: number): Promise<void> {
  const currentUrl = page.url();
  if (X_LOGIN_URL_PATTERNS.some((pattern) => currentUrl.includes(pattern))) {
    throw new Error("x browser profile is not logged in; complete login once with the persistent profile and retry");
  }

  try {
    await waitForVisibleLocator(page, X_COMPOSER_SELECTORS, timeoutMs);
  } catch {
    if (X_LOGIN_URL_PATTERNS.some((pattern) => page.url().includes(pattern))) {
      throw new Error("x browser profile is not logged in; complete login once with the persistent profile and retry");
    }

    throw new Error("x composer was not found; the profile may be logged out or the page structure may have changed");
  }
}

async function clearAndTypeIntoComposer(page: Page, text: string, timeoutMs: number): Promise<void> {
  const composer = await waitForVisibleLocator(page, X_COMPOSER_SELECTORS, timeoutMs);
  await composer.click();

  const selectAllShortcut = process.platform === "darwin" ? "Meta+A" : "Control+A";
  await page.keyboard.press(selectAllShortcut);
  await page.keyboard.press("Delete");
  await page.keyboard.insertText(text);
}

async function attachMedia(page: Page, media: DraftMedia[], timeoutMs: number): Promise<void> {
  if (media.length === 0) {
    return;
  }

  const fileInput = await waitForVisibleLocator(page, X_FILE_INPUT_SELECTORS, timeoutMs);
  const files = await Promise.all(media.map((item, index) => buildFilePayload(item, index)));
  await fileInput.setInputFiles(files);
}

async function waitUntilPostButtonReady(page: Page, button: Locator, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (!(await button.isDisabled())) {
      return;
    }

    await page.waitForTimeout(500);
  }

  throw new Error("x post button never became enabled");
}

async function submitPostButton(button: Locator): Promise<void> {
  try {
    await button.click({ timeout: 10_000 });
    return;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("intercepts pointer events")) {
      throw error;
    }
  }

  await button.click({
    force: true,
    timeout: 10_000
  });
}

async function waitForComposerReset(page: Page, postedText: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const snippet = buildPostSearchSnippet(postedText);

  while (Date.now() < deadline) {
    const composer = page.locator(X_COMPOSER_SELECTORS.join(", ")).first();
    if (await composer.count()) {
      const text = ((await composer.textContent()) ?? "").trim();
      if (text.length === 0 || !text.includes(snippet)) {
        return;
      }
    }

    await page.waitForTimeout(500);
  }

  throw new Error("x composer did not reset after submit");
}

async function waitForSubmitConfirmation(page: Page, postedText: string): Promise<void> {
  try {
    await waitForComposerReset(page, postedText, 20_000);
  } catch {
    // X sometimes keeps the compose surface populated even after a successful post.
    // Timeline verification is the source of truth, so do not fail early here.
  }
}

function normalizeTextForSearch(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function buildPostSearchSnippet(text: string): string {
  const firstMeaningfulLine = text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  return normalizeTextForSearch(firstMeaningfulLine ?? text).slice(0, 80);
}

function findNestedString(value: unknown, predicate: (key: string, candidate: string) => boolean): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = findNestedString(item, predicate);
      if (nested) {
        return nested;
      }
    }
    return undefined;
  }

  if (!value || typeof value !== "object") {
    return undefined;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (typeof nestedValue === "string" && predicate(key, nestedValue)) {
      return nestedValue;
    }

    const nested = findNestedString(nestedValue, predicate);
    if (nested) {
      return nested;
    }
  }

  return undefined;
}

export function extractPublishedStatusUrlFromPayload(payload: unknown): string | undefined {
  const directUrl = findNestedString(
    payload,
    (_key, value) => /^https:\/\/x\.com\/.+\/status\/\d+/.test(value) || /^https:\/\/x\.com\/i\/status\/\d+/.test(value)
  );
  if (directUrl) {
    return directUrl;
  }

  const directRestId = findNestedString(
    payload,
    (key, value) => (key === "rest_id" || key === "id_str") && /^\d{10,}$/.test(value)
  );
  if (directRestId) {
    const screenName = findNestedString(
      payload,
      (key, value) => key === "screen_name" && /^[A-Za-z0-9_]{1,15}$/.test(value)
    );
    if (screenName) {
      return `https://x.com/${screenName}/status/${directRestId}`;
    }

    return `https://x.com/i/status/${directRestId}`;
  }

  return undefined;
}

function extractStatusIdFromUrl(value: string): string | undefined {
  const match = /^https:\/\/x\.com\/(?:i\/)?[^/]*status\/(\d+)/.exec(value) ?? /^https:\/\/x\.com\/i\/status\/(\d+)/.exec(value);
  return match?.[1];
}

function extractScreenNameFromProfileUrl(profileUrl: string): string | undefined {
  try {
    const url = new URL(profileUrl);
    const [firstSegment] = url.pathname.split("/").filter(Boolean);
    if (!firstSegment || firstSegment === "home" || firstSegment === "i") {
      return undefined;
    }

    return /^[A-Za-z0-9_]{1,15}$/.test(firstSegment) ? firstSegment : undefined;
  } catch {
    return undefined;
  }
}

function isProfileTimelineUrl(url: string): boolean {
  return /^https:\/\/x\.com\/[A-Za-z0-9_]+\/?$/.test(url);
}

export function normalizePublishedStatusUrl(statusUrl: string, profileUrl?: string): string {
  if (/^https:\/\/x\.com\/(?!i\/)[A-Za-z0-9_]+\/status\/\d+/.test(statusUrl)) {
    return statusUrl;
  }

  const statusId = extractStatusIdFromUrl(statusUrl);
  const screenName = profileUrl ? extractScreenNameFromProfileUrl(profileUrl) : undefined;
  if (statusId && screenName) {
    return `https://x.com/${screenName}/status/${statusId}`;
  }

  return statusUrl;
}

async function waitForCreatedStatusUrl(page: Page, timeoutMs: number): Promise<string | undefined> {
  try {
    const response = await page.waitForResponse(
      (candidate) => {
        const url = candidate.url();
        return (
          candidate.status() === 200 &&
          (url.includes("CreateTweet") || url.includes("CreateNoteTweet") || url.includes("graphql"))
        );
      },
      { timeout: timeoutMs }
    );

    const payload = await response.json().catch(() => undefined);
    return extractPublishedStatusUrlFromPayload(payload);
  } catch {
    return undefined;
  }
}

async function resolveProfileHref(page: Page, timeoutMs: number): Promise<string> {
  const locator = page.locator('a[data-testid="AppTabBar_Profile_Link"]').first();
  await locator.waitFor({ state: "visible", timeout: timeoutMs });
  const href = await locator.getAttribute("href");
  if (!href) {
    throw new Error("x profile link was not available after publish");
  }

  return href.startsWith("http") ? href : `https://x.com${href}`;
}

async function waitForPublishedStatusUrl(page: Page, text: string, timeoutMs: number): Promise<string> {
  const snippet = buildPostSearchSnippet(text);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const remainingWaitMs = Math.max(0, Math.min(5_000, deadline - Date.now()));
    if (remainingWaitMs > 0) {
      await page
        .locator("article")
        .first()
        .waitFor({ state: "visible", timeout: remainingWaitMs })
        .catch(() => undefined);
    }

    const articles = page.locator("article");
    const count = await articles.count();

    for (let index = 0; index < Math.min(count, 10); index += 1) {
      const article = articles.nth(index);
      const articleText = normalizeTextForSearch((await article.textContent()) ?? "");
      if (!articleText.includes(snippet)) {
        continue;
      }

      const links = article.locator('a[href*="/status/"]');
      const linkCount = await links.count();
      for (let linkIndex = 0; linkIndex < linkCount; linkIndex += 1) {
        const href = await links.nth(linkIndex).getAttribute("href");
        if (href?.includes("/status/")) {
          return href.startsWith("http") ? href : `https://x.com${href}`;
        }
      }
    }

    const remainingBeforeReloadMs = deadline - Date.now();
    if (remainingBeforeReloadMs <= 0) {
      break;
    }

    await page.waitForTimeout(Math.min(3_000, remainingBeforeReloadMs));
    await page.reload({ waitUntil: "domcontentloaded" });
  }

  throw new Error("x publish could not be verified on the profile timeline");
}

export interface XBrowserConnectorOptions {
  composerTimeoutMs?: number;
  enableSubmit?: boolean;
  fallbackTimelineVerify?: boolean;
  postSubmitVisibleDelayMs?: number;
  uploadTimeoutMs?: number;
}

export class XBrowserConnector implements BrowserAutomationConnector {
  readonly id = "x";

  private readonly composerTimeoutMs: number;

  private readonly enableSubmit: boolean;

  private readonly fallbackTimelineVerify: boolean;

  private readonly postSubmitVisibleDelayMs: number;

  private readonly uploadTimeoutMs: number;

  constructor(
    private readonly browserManager = new BrowserManager(resolveBrowserRuntimeConfig()),
    private readonly runtimeConfig: BrowserRuntimeConfig = browserManager.getRuntimeConfig(),
    options: XBrowserConnectorOptions = {}
  ) {
    this.composerTimeoutMs = options.composerTimeoutMs ?? parseTimeoutEnv(process.env.ASP_X_BROWSER_COMPOSER_TIMEOUT_MS, 20_000);
    this.enableSubmit = options.enableSubmit ?? parseBooleanEnv(process.env.ASP_X_BROWSER_ENABLE_SUBMIT, false);
    this.fallbackTimelineVerify =
      options.fallbackTimelineVerify ?? parseBooleanEnv(process.env.ASP_X_BROWSER_FALLBACK_TIMELINE_VERIFY, false);
    this.postSubmitVisibleDelayMs =
      options.postSubmitVisibleDelayMs ?? parseTimeoutEnv(process.env.ASP_X_BROWSER_POST_SUBMIT_VISIBLE_DELAY_MS, 4_000);
    this.uploadTimeoutMs = options.uploadTimeoutMs ?? parseTimeoutEnv(process.env.ASP_X_BROWSER_UPLOAD_TIMEOUT_MS, 30_000);
  }

  getCapabilities(): PlatformCapability {
    return getXCapability();
  }

  async validate(draft: DraftRecord): Promise<ConnectorValidationResult> {
    const xTargets = draft.targets.filter((target) => target.platform === this.id);
    const imageCount = draft.media.filter((item) => item.kind === "image").length;
    const videoCount = draft.media.filter((item) => item.kind === "video").length;
    const errors: string[] = [];

    if (xTargets.length === 0) {
      errors.push("draft does not include an X target");
    }

    if (draft.text.trim().length === 0) {
      errors.push("x requires non-empty post text");
    }

    if (draft.text.length > 4_000) {
      errors.push("x connector currently supports up to 4000 characters");
    }

    for (const target of xTargets) {
      if (target.mode === "text_image") {
        if (imageCount === 0) {
          errors.push("x text_image publishing requires at least one image");
        }

        if (imageCount > 4) {
          errors.push("x supports at most 4 images in text_image mode");
        }
      }

      if (target.mode === "video") {
        if (videoCount === 0) {
          errors.push("x video publishing requires at least one video");
        }

        if (videoCount > 1) {
          errors.push("x browser connector currently supports a single video asset");
        }
      }
    }

    return {
      errors,
      ok: errors.length === 0
    };
  }

  async buildPublishPlan(draft: DraftRecord): Promise<BrowserPublishPlan> {
    const xTarget = draft.targets.find((target) => target.platform === this.id);
    if (!xTarget) {
      throw new Error("draft does not include an X target");
    }

    const accountKey = xTarget.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);

    return {
      accountKey,
      connectorId: "x-browser",
      entryUrl: X_HOME_URL,
      platform: this.id,
      profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      steps: [
        "open compose surface on x.com/home",
        "verify the persistent browser profile is logged in",
        "fill post text into the composer",
        "attach media through the native file input",
        this.enableSubmit ? "submit the post when the publish control is enabled" : "stop before submit for dry-run safety"
      ]
    };
  }

  async publish(draft: DraftRecord): Promise<PublishReceipt> {
    const validation = await this.validate(draft);
    if (!validation.ok) {
      throw new Error(`x browser validation failed: ${validation.errors.join("; ")}`);
    }

    const plan = await this.buildPublishPlan(draft);
    const xTarget = draft.targets.find((target) => target.platform === this.id);
    if (!xTarget) {
      throw new Error("draft does not include an X target");
    }
    const targetMedia =
      xTarget.mode === "video"
        ? draft.media.filter((item) => item.kind === "video")
        : draft.media.filter((item) => item.kind === "image");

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
        const timelineVerifyTimeoutMs = this.uploadTimeoutMs + 70_000;
        let publishResult = await browserPage.run(async (pageHandle) => {
          const page = pageHandle as Page;

          await assertLoggedIn(page, this.composerTimeoutMs);
          await clearAndTypeIntoComposer(page, draft.text, this.composerTimeoutMs);
          await attachMedia(page, targetMedia, this.uploadTimeoutMs);

          const postButton = await waitForPostButton(page, this.composerTimeoutMs);
          await waitUntilPostButtonReady(page, postButton, this.uploadTimeoutMs);

          if (this.enableSubmit) {
            const profileUrl = await resolveProfileHref(page, this.composerTimeoutMs);
            const createdStatusUrlPromise = waitForCreatedStatusUrl(page, this.uploadTimeoutMs + 20_000);
            await submitPostButton(postButton);
            const createdStatusUrl = await createdStatusUrlPromise;
            await waitForSubmitConfirmation(page, draft.text);
            await page.waitForTimeout(this.postSubmitVisibleDelayMs);
            if (createdStatusUrl) {
              return {
                currentUrl: normalizePublishedStatusUrl(createdStatusUrl, profileUrl),
                profileUrl,
                status: "published" as const
              };
            }
            return {
              currentUrl: page.url(),
              profileUrl,
              status: "queued" as const
            };
          }

          return {
            currentUrl: page.url(),
            profileUrl: undefined,
            status: "skipped" as const
          };
        });

        if (
          this.enableSubmit &&
          this.fallbackTimelineVerify &&
          publishResult.status === "queued" &&
          publishResult.profileUrl
        ) {
          const timelinePage = await session.openPage(publishResult.profileUrl);
          try {
            try {
              const statusUrl = await timelinePage.run(async (pageHandle) => {
                const page = pageHandle as Page;
                await page.waitForTimeout(3_000);
                return waitForPublishedStatusUrl(page, draft.text, timelineVerifyTimeoutMs);
              });

              publishResult = {
                currentUrl: normalizePublishedStatusUrl(statusUrl, publishResult.profileUrl),
                profileUrl: publishResult.profileUrl,
                status: "published" as const
              };
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              if (message !== "x publish could not be verified on the profile timeline") {
                throw error;
              }

              publishResult = {
                currentUrl: publishResult.profileUrl,
                profileUrl: publishResult.profileUrl,
                status: "queued" as const
              };
            }
          } finally {
            await timelinePage.close();
          }
        }

        return {
          auditId: createId("audit"),
          jobId: createId("job"),
          results: [
            {
              platform: this.id,
              status: publishResult.status,
              url: publishResult.currentUrl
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

  async reconcileQueuedResult(draft: DraftRecord, result: PublishResult): Promise<PublishResult | undefined> {
    if (result.status !== "queued") {
      return undefined;
    }

    const xTarget = draft.targets.find((target) => target.platform === this.id);
    if (!xTarget) {
      throw new Error("draft does not include an X target");
    }

    const accountKey = xTarget.accountId ?? "main";
    const profileId = buildBrowserProfileId(this.id, accountKey);
    const initialUrl = result.url && result.url.startsWith("https://x.com/") ? result.url : X_HOME_URL;
    const reconcileTimeoutMs = this.uploadTimeoutMs + 30_000;
    const session = await this.browserManager.acquireSession({
      accountKey,
      platform: this.id,
      preferredProfileId: profileId,
      runtimeMode: this.runtimeConfig.runtimeMode,
      writeAccess: false
    });

    try {
      const browserPage = await session.openPage(initialUrl);
      try {
        const published = await browserPage.run(async (pageHandle) => {
          const page = pageHandle as Page;
          const profileUrl = result.url && isProfileTimelineUrl(result.url)
            ? result.url
            : await resolveProfileHref(page, this.composerTimeoutMs);

          if (page.url() !== profileUrl) {
            await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
          }

          await page.waitForTimeout(3_000);
          const statusUrl = await waitForPublishedStatusUrl(page, draft.text, reconcileTimeoutMs);
          return {
            profileUrl,
            statusUrl
          };
        });

        return {
          ...result,
          externalId: extractStatusIdFromUrl(published.statusUrl) ?? result.externalId,
          status: "published",
          url: normalizePublishedStatusUrl(published.statusUrl, published.profileUrl)
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === "x publish could not be verified on the profile timeline") {
          return undefined;
        }

        throw error;
      } finally {
        await browserPage.close();
      }
    } finally {
      await session.release();
    }
  }
}
