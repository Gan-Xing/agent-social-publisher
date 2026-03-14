import process from "node:process";

import { createPublishingService } from "../packages/core/src/index.js";
import { StoredDraftPublishingService } from "../packages/connectors/src/index.js";

function readFlagValue(flagName: string): string | undefined {
  const index = process.argv.indexOf(flagName);
  if (index < 0) {
    return undefined;
  }

  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const jobId = readFlagValue("--job-id");
  if (!jobId) {
    throw new Error("--job-id is required");
  }

  const storedDraftPublishingService = new StoredDraftPublishingService({
    cwd: process.cwd(),
    env: process.env
  });
  const service = createPublishingService(process.cwd(), process.env, {
    publishExecutor: storedDraftPublishingService
  });

  const job = service.cancelJob(jobId);
  process.stdout.write(`${JSON.stringify({ job }, null, 2)}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
