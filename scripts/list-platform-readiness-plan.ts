import process from "node:process";

import { AccountInventoryService } from "../packages/core/src/index.js";

async function main(): Promise<void> {
  const service = new AccountInventoryService({
    cwd: process.cwd(),
    env: process.env
  });

  const plan = await service.listPlatformReadinessPlan();
  process.stdout.write(`${JSON.stringify({ plan }, null, 2)}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
