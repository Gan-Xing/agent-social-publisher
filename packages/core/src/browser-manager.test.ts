import test from "node:test";
import assert from "node:assert/strict";

import { BrowserManager, buildBrowserProfileId } from "./index.js";

test("buildBrowserProfileId normalizes platform and account names", () => {
  assert.equal(buildBrowserProfileId("X", "Main Account"), "x-main-account");
  assert.equal(buildBrowserProfileId("x", "main", "Custom Profile"), "custom-profile");
});

test("BrowserManager prevents concurrent write access to the same profile", async () => {
  const manager = new BrowserManager({
    connectTimeoutMs: 1000,
    engine: "chromium",
    headless: true,
    launchArgs: [],
    profileRoot: "/tmp/agent-social-publisher-test-profiles",
    runtimeMode: "extension_bridge"
  });

  const firstSession = await manager.acquireSession({
    accountKey: "main",
    platform: "x",
    writeAccess: true
  });

  await assert.rejects(
    () =>
      manager.acquireSession({
        accountKey: "main",
        platform: "x",
        writeAccess: true
      }),
    /profile is busy for write access/
  );

  await firstSession.release();
});
