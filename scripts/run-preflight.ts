import process from "node:process";

import { PreflightService } from "../packages/core/src/index.js";

async function main(): Promise<void> {
  const service = new PreflightService({
    cwd: process.cwd(),
    env: process.env
  });

  const report = await service.run();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
