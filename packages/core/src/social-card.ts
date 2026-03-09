import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright-core";

import type {
  DraftMedia,
  RenderTextImageCardRequest,
  RenderTextImageCardResult,
  ResolvedSocialCardSpec,
  SocialCardInput
} from "../../schemas/src/index.js";
import { resolveBrowserRuntimeConfig } from "./browser-runtime.js";
import { createOutboxFilePath } from "./runtime-paths.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function splitMeaningfulLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitBulletCandidates(text: string): string[] {
  return splitMeaningfulLines(text)
    .filter((line) => line.startsWith("-") || line.startsWith("*"))
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
}

function splitSentenceCandidates(text: string): string[] {
  return text
    .split(/[。！？.!?]\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 8);
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function resolveCardViewport(layout: SocialCardInput["layout"]): { height: number; width: number } {
  switch (layout) {
    case "portrait":
      return {
        height: 1440,
        width: 1080
      };
    case "landscape":
    default:
      return {
        height: 900,
        width: 1600
      };
  }
}

export function buildResolvedSocialCardSpec(
  request: RenderTextImageCardRequest,
  cwd = process.cwd()
): ResolvedSocialCardSpec {
  const card = request.card ?? {};
  const textLines = splitMeaningfulLines(request.text);
  const bulletLines = card.bullets?.length ? card.bullets : splitBulletCandidates(request.text);
  const sentenceCandidates = splitSentenceCandidates(request.text);

  const title =
    request.title ??
    card.title ??
    (textLines[0] ? truncate(textLines[0], 72) : "Build update");

  const bullets =
    bulletLines.length > 0
      ? bulletLines.slice(0, 4).map((line) => truncate(line, 90))
      : sentenceCandidates.slice(0, 3).map((line) => truncate(line, 90));

  const subtitle =
    card.subtitle ??
    (textLines.length > 1 && bullets.length === 0 ? truncate(textLines[1], 140) : undefined);

  const layout = card.layout ?? "landscape";
  const theme = card.theme ?? "default";
  const viewport = resolveCardViewport(layout);

  return {
    bullets: bullets.length > 0 ? bullets : ["Execution engine update in progress"],
    eyebrow: card.eyebrow ?? "Build Log",
    footer: card.footer ?? new Date().toISOString().slice(0, 10),
    height: viewport.height,
    layout,
    outputPath: path.resolve(card.outputPath ?? request.outputPath ?? createOutboxFilePath("social-card", "png", cwd)),
    subtitle,
    theme,
    title
    ,
    width: viewport.width
  };
}

function buildHtml(spec: ResolvedSocialCardSpec): string {
  const bullets = spec.bullets
    .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
    .join("");

  const isPortrait = spec.layout === "portrait";
  const isSoftPost = spec.theme === "soft_post";
  const fontStack = isSoftPost
    ? '"PingFang SC", "Noto Sans SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif'
    : '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const bodyBackground = isSoftPost
    ? "linear-gradient(180deg, #fff7f2 0%, #fffaf7 38%, #f6eee8 100%)"
    : "radial-gradient(circle at top left, rgba(255,255,255,0.65), transparent 32%), radial-gradient(circle at bottom right, rgba(207,90,47,0.18), transparent 30%), linear-gradient(135deg, #f5efe2, #dbe7f4)";
  const framePadding = isPortrait ? "42px" : "56px";
  const shellPadding = isPortrait ? "44px" : "56px";
  const titleFontSize = isPortrait ? "78px" : "72px";
  const titleMaxWidth = isPortrait ? "860px" : "1040px";
  const subtitleFontSize = isPortrait ? "34px" : "29px";
  const listGap = isPortrait ? "16px" : "18px";
  const listItemFontSize = isPortrait ? "32px" : "34px";
  const listItemPadding = isPortrait ? "18px 20px" : "20px 24px";
  const footerFontSize = isPortrait ? "22px" : "24px";
  const shellRadius = isSoftPost ? "42px" : "34px";
  const shellBackground = isSoftPost ? "rgba(255, 252, 248, 0.94)" : "rgba(255, 255, 255, 0.88)";
  const shellBorder = isSoftPost ? "1px solid rgba(172, 94, 55, 0.10)" : "1px solid rgba(17, 17, 17, 0.08)";
  const bulletBackground = isSoftPost ? "rgba(255, 240, 230, 0.78)" : "rgba(17, 17, 17, 0.04)";
  const markText = isSoftPost ? "daily tool log" : "agent-social-publisher";
  const eyebrowStyles = isSoftPost
    ? "display: inline-flex; align-items: center; gap: 10px; padding: 10px 18px; border-radius: 999px; background: rgba(255, 232, 218, 0.92); color: #b45528; font-size: 22px; font-weight: 700; letter-spacing: 0.04em;"
    : "color: var(--accent); font-size: 22px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        color-scheme: light;
        --ink: #111111;
        --muted: #505050;
        --accent: #cf5a2f;
        --stroke: rgba(17, 17, 17, 0.08);
      }

      * { box-sizing: border-box; }
      body {
        margin: 0;
        width: ${spec.width}px;
        height: ${spec.height}px;
        font-family: ${fontStack};
        background: ${bodyBackground};
        color: var(--ink);
      }

      .frame {
        width: 100%;
        height: 100%;
        padding: ${framePadding};
      }

      .shell {
        width: 100%;
        height: 100%;
        border-radius: ${shellRadius};
        background: ${shellBackground};
        border: ${shellBorder};
        box-shadow: ${isSoftPost ? "0 22px 70px rgba(108, 74, 56, 0.10)" : "0 20px 80px rgba(17, 17, 17, 0.08)"};
        padding: ${shellPadding};
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .eyebrow {
        ${eyebrowStyles}
      }

      h1 {
        margin: 18px 0 0;
        max-width: ${titleMaxWidth};
        font-size: ${titleFontSize};
        line-height: 1.05;
        letter-spacing: -0.04em;
      }

      .subtitle {
        margin-top: 18px;
        max-width: ${isPortrait ? "860px" : "1080px"};
        color: var(--muted);
        font-size: ${subtitleFontSize};
        line-height: 1.35;
      }

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
        display: grid;
        gap: ${listGap};
        max-width: ${isPortrait ? "920px" : "1180px"};
      }

      li {
        font-size: ${listItemFontSize};
        line-height: 1.3;
        padding: ${listItemPadding};
        border-radius: ${isSoftPost ? "24px" : "20px"};
        background: ${bulletBackground};
      }

      .footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: var(--muted);
        font-size: ${footerFontSize};
      }

      .mark {
        font-weight: 700;
        color: var(--ink);
      }
    </style>
  </head>
  <body>
    <main class="frame">
      <section class="shell">
        <div>
          ${spec.eyebrow ? `<div class="eyebrow">${escapeHtml(spec.eyebrow)}</div>` : ""}
          <h1>${escapeHtml(spec.title)}</h1>
          ${spec.subtitle ? `<div class="subtitle">${escapeHtml(spec.subtitle)}</div>` : ""}
        </div>
        <ul>${bullets}</ul>
        <div class="footer">
          <span class="mark">${escapeHtml(markText)}</span>
          <span>${escapeHtml(spec.footer ?? new Date().toISOString().slice(0, 10))}</span>
        </div>
      </section>
    </main>
  </body>
</html>`;
}

export class SocialCardService {
  constructor(private readonly cwd = process.cwd()) {}

  buildSpec(request: RenderTextImageCardRequest): ResolvedSocialCardSpec {
    return buildResolvedSocialCardSpec(request, this.cwd);
  }

  async render(request: RenderTextImageCardRequest): Promise<RenderTextImageCardResult> {
    const spec = this.buildSpec(request);
    await mkdir(path.dirname(spec.outputPath), { recursive: true });

    const runtimeConfig = resolveBrowserRuntimeConfig(
      { ...process.env, ASP_BROWSER_HEADLESS: "true" },
      this.cwd
    );

    const browser = await chromium.launch({
      executablePath: runtimeConfig.browserExecutablePath,
      headless: true
    });

    try {
      const page = await browser.newPage({ viewport: { width: spec.width, height: spec.height } });
      await page.setContent(buildHtml(spec), { waitUntil: "domcontentloaded" });
      await page.screenshot({
        path: spec.outputPath,
        type: "png"
      });
    } finally {
      await browser.close();
    }

    const asset: DraftMedia = {
      alt: `${spec.title} social card`,
      kind: "image",
      localPath: spec.outputPath,
      mimeType: "image/png"
    };

    return {
      asset,
      spec
    };
  }
}
