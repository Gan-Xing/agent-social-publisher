import assert from "node:assert/strict";
import test from "node:test";

import { buildProjectUpdateCardRequest, composeProjectUpdateText } from "./project-update.js";

test("composeProjectUpdateText formats summary bullets and hashtags", () => {
  const text = composeProjectUpdateText({
    approvalPolicy: "manual",
    bullets: ["MCP login flow", "One-shot X publish tool"],
    dryRun: true,
    hashtags: ["ai", "#codex"],
    summary: "We wrapped the lower-level tools into one higher-level publish operation.",
    tags: [],
    title: "Agent Social Publisher"
  });

  assert.match(text, /^Agent Social Publisher\nWe wrapped the lower-level tools/);
  assert.match(text, /- MCP login flow/);
  assert.match(text, /#ai #codex/);
});

test("buildProjectUpdateCardRequest reuses title summary and bullets", () => {
  const request = buildProjectUpdateCardRequest({
    approvalPolicy: "manual",
    bullets: ["Shared browser runtime", "Generated social card"],
    dryRun: true,
    hashtags: [],
    summary: "The first high-level MCP tool is live.",
    tags: [],
    title: "Agent Social Publisher"
  });

  assert.equal(request.title, "Agent Social Publisher");
  assert.equal(request.card?.subtitle, "The first high-level MCP tool is live.");
  assert.deepEqual(request.card?.bullets, ["Shared browser runtime", "Generated social card"]);
});
