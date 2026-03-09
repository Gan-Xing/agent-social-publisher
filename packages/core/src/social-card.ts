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

  return {
    bullets: bullets.length > 0 ? bullets : ["Execution engine update in progress"],
    eyebrow: card.eyebrow ?? "Build Log",
    footer: card.footer ?? new Date().toISOString().slice(0, 10),
    outputPath: path.resolve(card.outputPath ?? request.outputPath ?? createOutboxFilePath("social-card", "png", cwd)),
    subtitle,
    title
  };
}

function buildHtml(spec: ResolvedSocialCardSpec): string {
  const bullets = spec.bullets
    .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        color-scheme: light;
        --bg-a: #f5efe2;
        --bg-b: #dbe7f4;
        --ink: #111111;
        --muted: #505050;
        --accent: #cf5a2f;
        --card: rgba(255, 255, 255, 0.88);
        --stroke: rgba(17, 17, 17, 0.08);
      }

      * { box-sizing: border-box; }
      body {
        margin: 0;
        width: 1600px;
        height: 900px;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
        background:
          radial-gradient(circle at top left, rgba(255,255,255,0.65), transparent 32%),
          radial-gradient(circle at bottom right, rgba(207,90,47,0.18), transparent 30%),
          linear-gradient(135deg, var(--bg-a), var(--bg-b));
        color: var(--ink);
      }

      .frame {
        width: 100%;
        height: 100%;
        padding: 56px;
      }

      .shell {
        width: 100%;
        height: 100%;
        border-radius: 34px;
        background: var(--card);
        border: 1px solid var(--stroke);
        box-shadow: 0 20px 80px rgba(17, 17, 17, 0.08);
        padding: 56px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      .eyebrow {
        color: var(--accent);
        font-size: 22px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      h1 {
        margin: 18px 0 0;
        max-width: 1040px;
        font-size: 72px;
        line-height: 1.05;
        letter-spacing: -0.04em;
      }

      .subtitle {
        margin-top: 18px;
        max-width: 1080px;
        color: var(--muted);
        font-size: 29px;
        line-height: 1.35;
      }

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
        display: grid;
        gap: 18px;
        max-width: 1180px;
      }

      li {
        font-size: 34px;
        line-height: 1.3;
        padding: 20px 24px;
        border-radius: 20px;
        background: rgba(17, 17, 17, 0.04);
      }

      .footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: var(--muted);
        font-size: 24px;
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
          <span class="mark">agent-social-publisher</span>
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
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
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
