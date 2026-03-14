import { readFile } from "node:fs/promises";
import path from "node:path";

import { TextImagePublishingService } from "../packages/connectors/src/index.js";
import type { DraftInput, PublishTextImageRequest } from "../packages/schemas/src/index.js";

function expectArg(flag: string, args: string[]): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) {
    return undefined;
  }

  return args[index + 1];
}

async function loadDraft(filePath: string): Promise<PublishTextImageRequest> {
  const raw = await readFile(filePath, "utf8");
  const input = JSON.parse(raw) as DraftInput;

  return {
    accountId: input.targets[0]?.accountId,
    approvalPolicy: input.approvalPolicy,
    dryRun: false,
    generatedCardMode: "fallback",
    images: input.media.filter((item) => item.kind === "image"),
    operatorNote: input.operatorNote,
    platform: "x",
    tags: input.tags,
    text: input.text,
    title: input.title
  };
}

async function main(): Promise<void> {
  const draftPath = expectArg("--draft", process.argv);
  if (!draftPath) {
    throw new Error("usage: pnpm publish:x --draft <path-to-draft.json>");
  }

  const draft = await loadDraft(path.resolve(draftPath));
  const service = new TextImagePublishingService(process.cwd(), {
    ...process.env,
    ASP_BROWSER_HEADLESS: process.env.ASP_BROWSER_HEADLESS ?? "false"
  });

  const result = await service.publish(draft);
  process.stdout.write(
    `${JSON.stringify(result.receipt ?? { job: result.job, nextAction: result.nextAction, validation: result.validation }, null, 2)}\n`
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
