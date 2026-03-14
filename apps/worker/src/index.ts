import process from "node:process";

import { createPublishingService } from "../../../packages/core/src/index.js";
import { StoredDraftPublishingService } from "../../../packages/connectors/src/index.js";

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`invalid positive integer: ${value}`);
  }

  return parsed;
}

async function main(): Promise<void> {
  const limit = parsePositiveInteger(process.env.ASP_WORKER_LIMIT, 10);
  const storedDraftPublishingService = new StoredDraftPublishingService({
    cwd: process.cwd(),
    env: process.env
  });
  const service = createPublishingService(process.cwd(), process.env, {
    publishExecutor: storedDraftPublishingService
  });

  const result = await service.runDueJobs(limit);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
