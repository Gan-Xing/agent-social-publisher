import { mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import type { Browser, BrowserContext, BrowserType, Page } from "playwright-core";

import {
  type BrowserLeaseRequest,
  type BrowserPageLease,
  type BrowserProfile,
  type BrowserRuntimeConfig,
  type BrowserSessionLease,
  type BrowserSessionSnapshot
} from "../../schemas/src/index.js";

type ProfileLeaseState = {
  readers: number;
  writerSessionId?: string;
};

type ContextEntry = {
  contextPromise?: Promise<BrowserContext>;
  profile: BrowserProfile;
  refCount: number;
  runtimeMode: BrowserSessionLease["runtimeMode"];
};

type ActivePage = {
  page: Page;
  pageId: string;
};

type ActiveSession = {
  openedPages: Map<string, ActivePage>;
  profile: BrowserProfile;
  runtimeMode: BrowserSessionLease["runtimeMode"];
  sessionId: string;
  writeAccess: boolean;
};

type PlaywrightModule = typeof import("playwright-core");

type LaunchPersistentContextOptions = Parameters<BrowserType<Browser>["launchPersistentContext"]>[1];

let playwrightImport: Promise<PlaywrightModule> | undefined;

function sanitizeSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "default";
}

export function buildBrowserProfileId(platform: string, accountKey: string, preferredProfileId?: string): string {
  if (preferredProfileId) {
    return sanitizeSegment(preferredProfileId);
  }

  return sanitizeSegment(`${platform}-${accountKey}`);
}

async function loadPlaywright(): Promise<PlaywrightModule> {
  if (!playwrightImport) {
    playwrightImport = import("playwright-core");
  }

  return playwrightImport;
}

export class BrowserManager {
  private readonly activeSessions = new Map<string, ActiveSession>();

  private readonly contextEntries = new Map<string, ContextEntry>();

  private readonly profileLeases = new Map<string, ProfileLeaseState>();

  constructor(private readonly runtimeConfig: BrowserRuntimeConfig) {}

  getRuntimeConfig(): BrowserRuntimeConfig {
    return this.runtimeConfig;
  }

  listActiveSessions(): BrowserSessionSnapshot[] {
    return Array.from(this.activeSessions.values()).map((session) => ({
      openedPageCount: session.openedPages.size,
      profile: session.profile,
      runtimeMode: session.runtimeMode,
      sessionId: session.sessionId,
      writeAccess: session.writeAccess
    }));
  }

  async acquireSession(request: BrowserLeaseRequest): Promise<BrowserSessionLease> {
    const runtimeMode = request.runtimeMode ?? this.runtimeConfig.runtimeMode;
    const profile = await this.resolveProfile(request);
    const profileKey = profile.directoryPath;
    const currentLease = this.profileLeases.get(profileKey) ?? { readers: 0 };

    if (request.writeAccess) {
      if (currentLease.writerSessionId || currentLease.readers > 0) {
        throw new Error(`profile is busy for write access: ${profile.profileId}`);
      }
    } else if (currentLease.writerSessionId) {
      throw new Error(`profile is currently locked for writes: ${profile.profileId}`);
    }

    const sessionId = `browser_session_${randomUUID()}`;

    this.profileLeases.set(profileKey, {
      readers: request.writeAccess ? currentLease.readers : currentLease.readers + 1,
      writerSessionId: request.writeAccess ? sessionId : currentLease.writerSessionId
    });

    this.activeSessions.set(sessionId, {
      openedPages: new Map<string, ActivePage>(),
      profile,
      runtimeMode,
      sessionId,
      writeAccess: request.writeAccess
    });

    const contextEntry = this.getOrCreateContextEntry(profile, runtimeMode);
    contextEntry.refCount += 1;

    return {
      openPage: async (url: string) => {
        const activeSession = this.activeSessions.get(sessionId);
        if (!activeSession) {
          throw new Error(`session is no longer active: ${sessionId}`);
        }

        if (runtimeMode === "extension_bridge") {
          throw new Error("extension_bridge sessions do not open managed Playwright pages");
        }

        const context = await this.ensureContext(contextEntry);
        const existingBlankPage = context.pages().find((page) => page.url() === "about:blank");
        const page = existingBlankPage ?? (await context.newPage());
        await page.goto(url, { waitUntil: "domcontentloaded" });

        const pageId = `browser_page_${randomUUID()}`;
        activeSession.openedPages.set(pageId, {
          page,
          pageId
        });

        let closed = false;

        return {
          close: async () => {
            if (closed) {
              return;
            }
            closed = true;
            activeSession.openedPages.delete(pageId);
            if (!page.isClosed()) {
              await page.close();
            }
          },
          currentUrl: async () => page.url(),
          goto: async (nextUrl: string) => {
            await page.goto(nextUrl, { waitUntil: "domcontentloaded" });
          },
          pageId,
          run: async <T>(handler: (pageHandle: unknown) => Promise<T>) => handler(page),
          sessionId,
          title: async () => page.title(),
          url
        } satisfies BrowserPageLease;
      },
      profile,
      release: async () => {
        const activeSession = this.activeSessions.get(sessionId);
        if (!activeSession) {
          return;
        }

        for (const activePage of activeSession.openedPages.values()) {
          if (!activePage.page.isClosed()) {
            await activePage.page.close();
          }
        }

        activeSession.openedPages.clear();
        this.activeSessions.delete(sessionId);
        await this.releaseProfileLease(profileKey, activeSession);
        await this.releaseContext(profileKey);
      },
      runtimeConfig: this.runtimeConfig,
      runtimeMode,
      sessionId
    };
  }

  private getOrCreateContextEntry(
    profile: BrowserProfile,
    runtimeMode: BrowserSessionLease["runtimeMode"]
  ): ContextEntry {
    const existing = this.contextEntries.get(profile.directoryPath);
    if (existing) {
      return existing;
    }

    const entry: ContextEntry = {
      profile,
      refCount: 0,
      runtimeMode
    };

    this.contextEntries.set(profile.directoryPath, entry);
    return entry;
  }

  private async ensureContext(entry: ContextEntry): Promise<BrowserContext> {
    if (entry.runtimeMode === "extension_bridge") {
      throw new Error("extension_bridge runtime does not manage Playwright contexts");
    }

    if (!entry.contextPromise) {
      entry.contextPromise = this.launchPersistentContext(entry.profile);
    }

    return entry.contextPromise;
  }

  private async launchPersistentContext(profile: BrowserProfile): Promise<BrowserContext> {
    const playwright = await loadPlaywright();
    const browserType = this.selectBrowserType(playwright);

    const options: LaunchPersistentContextOptions = {
      args: this.runtimeConfig.launchArgs,
      channel: this.runtimeConfig.browserExecutablePath ? undefined : this.runtimeConfig.browserChannel,
      executablePath: this.runtimeConfig.browserExecutablePath,
      headless: this.runtimeConfig.headless,
      proxy: this.runtimeConfig.proxyProfile
        ? {
            server: this.runtimeConfig.proxyProfile
          }
        : undefined,
      viewport: null
    };

    return browserType.launchPersistentContext(profile.directoryPath, options);
  }

  private selectBrowserType(playwright: PlaywrightModule): BrowserType<Browser> {
    switch (this.runtimeConfig.engine) {
      case "chromium":
        return playwright.chromium;
      case "firefox":
        return playwright.firefox;
      case "webkit":
        return playwright.webkit;
    }
  }

  private async releaseContext(profileKey: string): Promise<void> {
    const entry = this.contextEntries.get(profileKey);
    if (!entry) {
      return;
    }

    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount > 0) {
      this.contextEntries.set(profileKey, entry);
      return;
    }

    this.contextEntries.delete(profileKey);

    if (!entry.contextPromise) {
      return;
    }

    const context = await entry.contextPromise;
    await context.close();
  }

  private async releaseProfileLease(profileKey: string, activeSession: ActiveSession): Promise<void> {
    const lease = this.profileLeases.get(profileKey);
    if (!lease) {
      return;
    }

    if (activeSession.writeAccess && lease.writerSessionId === activeSession.sessionId) {
      lease.writerSessionId = undefined;
    }

    if (!activeSession.writeAccess) {
      lease.readers = Math.max(0, lease.readers - 1);
    }

    if (!lease.writerSessionId && lease.readers === 0) {
      this.profileLeases.delete(profileKey);
      return;
    }

    this.profileLeases.set(profileKey, lease);
  }

  private async resolveProfile(request: BrowserLeaseRequest): Promise<BrowserProfile> {
    const normalizedAccountKey = sanitizeSegment(request.accountKey);
    const profileId = buildBrowserProfileId(
      request.platform,
      normalizedAccountKey,
      request.preferredProfileId
    );
    const directoryPath = path.join(this.runtimeConfig.profileRoot, request.platform, profileId);

    await mkdir(directoryPath, { recursive: true });

    return {
      accountKey: normalizedAccountKey,
      directoryPath,
      platform: request.platform,
      profileId
    };
  }
}
