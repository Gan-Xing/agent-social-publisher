import { readFile } from "node:fs/promises";
import path from "node:path";

import { SocialCardService } from "../packages/core/src/index.js";
import type { SocialCardInput } from "../packages/schemas/src/index.js";

type CardSpecFile = SocialCardInput & {
  bullets: string[];
  outputPath: string;
  title: string;
};

function expectArg(flag: string, args: string[]): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) {
    return undefined;
  }

  return args[index + 1];
}

async function loadSpec(specPath: string): Promise<CardSpecFile> {
  const raw = await readFile(specPath, "utf8");
  const parsed = JSON.parse(raw) as Partial<CardSpecFile>;

  if (!parsed.outputPath || !parsed.title || !Array.isArray(parsed.bullets)) {
    throw new Error("card spec must include outputPath, title, and bullets");
  }

  return {
    eyebrow: parsed.eyebrow,
    footer: parsed.footer,
    outputPath: parsed.outputPath as string,
    subtitle: parsed.subtitle,
    title: parsed.title as string,
    bullets: parsed.bullets as string[]
  };
}

async function main(): Promise<void> {
  const specPath = expectArg("--spec", process.argv);
  if (!specPath) {
    throw new Error("usage: pnpm render:card --spec <path-to-card-spec.json>");
  }

  const spec = await loadSpec(path.resolve(specPath));
  const service = new SocialCardService(process.cwd());
  const result = await service.render({
    card: spec,
    outputPath: spec.outputPath,
    text: spec.title,
    title: spec.title
  });

  process.stdout.write(`${result.asset.localPath}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
